"""Making the album's MP3s from its mastered WAV files.

The MP3 carries a tag with the fingerprint of the master it was made from. That
is how the next runs know that it need not be made again, and that it is meant to
replace the version on the site.
"""

from __future__ import annotations

import hashlib
import os
import shutil
import subprocess
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional

import mutagen
from mp3_playlist_manager.tags import MASTER, Value, audio_range, read_tags, write_tags

from .errors import FinishError
from .library import Album

EXTENSIONS = {".wav", ".aif", ".aiff"}

# LAME's V2, about 190 kbit/s: what the library's MP3s are made with
QUALITY = "2"
AT_ONCE = 4


def _length(file: Path) -> float:
    try:
        audio = mutagen.File(file)
    except mutagen.MutagenError as error:
        raise FinishError(f"cannot read {file}: {error}") from error
    if audio is None or not audio.info.length:
        raise FinishError(f"{file} has no sound that can be read")
    return audio.info.length


@dataclass(frozen=True)
class Master:
    file: Path
    fingerprint: str

    def is_in(self, mp3: Path) -> bool:
        """Whether the MP3 was made from this master."""
        return mp3.is_file() and read_tags(mp3).get(MASTER) == self.fingerprint

    def gap(self, mp3: Path) -> float:
        """How many seconds longer than the MP3 the master is."""
        return _length(self.file) - _length(mp3) if mp3.is_file() else 0


def was_mastered(mp3: Path, on_site: Optional[datetime]) -> bool:
    """Whether the MP3 was made from a master, after the site got its version."""
    if MASTER not in read_tags(mp3):
        return False
    return on_site is None or mp3.stat().st_mtime > on_site.timestamp()


def audio_files(folder: Path) -> List[Path]:
    if not folder.is_dir():
        raise FinishError(f"no folder {folder}")
    return sorted(
        file
        for file in folder.iterdir()
        if file.suffix.lower() in EXTENSIONS and not file.name.startswith(".")
    )


def _plain(name: str) -> str:
    return unicodedata.normalize("NFC", name).casefold()


def find_masters(album: Album, folder: Path) -> Dict[Path, Master]:
    """The master of each song: the file whose name contains the MP3's name.

    When it contains several ("Bride" and "Bride 2"), the longest one is meant.
    """
    files = audio_files(folder)
    if not files:
        raise FinishError(f"no WAV file in {folder}")

    found: Dict[Path, List[Path]] = {}
    for file in files:
        fits = [song.path for song in album.songs if _plain(song.path.stem) in _plain(file.stem)]
        if fits:
            found.setdefault(max(fits, key=lambda path: len(path.stem)), []).append(file)

    for path, several in found.items():
        if len(several) > 1:
            names = ", ".join(file.name for file in several)
            raise FinishError(f"{path.name} has several masters, keep one in the folder: {names}")
    if not found:
        raise FinishError(f"no file of {folder} has the name of one of the album's MP3s")
    return {path: Master(file, _fingerprint(file)) for path, (file,) in found.items()}


def _fingerprint(file: Path) -> str:
    digest = hashlib.sha256()
    with open(file, "rb") as stream:
        while piece := stream.read(1 << 20):
            digest.update(piece)
    return digest.hexdigest()


def _encode(master: Path, target: Path) -> None:
    command = ["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(master)]
    command += ["-map", "0:a:0", "-map_metadata", "-1", "-c:a", "libmp3lame", "-q:a", QUALITY]
    command += ["-id3v2_version", "0", "-write_id3v1", "0", "-f", "mp3", str(target)]
    result = subprocess.run(command, capture_output=True, text=True)
    if result.returncode:
        reason = (result.stderr.strip().splitlines() or ["no reason given"])[-1]
        raise FinishError(f"ffmpeg could not convert {master.name}: {reason}")
    if abs(_length(target) - _length(master)) > 0.1:
        raise FinishError(f"the MP3 made from {master.name} has not its length")


def _make(mp3: Path, master: Master, values: Dict[str, Value], target: Path) -> None:
    """Makes the new MP3 beside the old one, with the tags of the old one."""
    sound = target.with_name(f"{target.name}.sound")
    try:
        _encode(master.file, sound)
        tag, known = b"", {}
        if mp3.is_file():
            with open(mp3, "rb") as stream:
                tag = stream.read(audio_range(mp3)[0])
            if not tag:  # at most an ID3v1 tag, at the end of the file
                known = read_tags(mp3)
        with open(target, "wb") as output, open(sound, "rb") as audio:
            output.write(tag)
            shutil.copyfileobj(audio, output)
        write_tags(target, {**known, **values, MASTER: master.fingerprint})
    finally:
        sound.unlink(missing_ok=True)


def make_mp3s(masters: Dict[Path, Master], values: Dict[Path, Dict[str, Value]]) -> None:
    """Makes all the MP3s, then puts them in place, so that a failure changes nothing."""
    if not shutil.which("ffmpeg"):
        raise FinishError("ffmpeg is needed to make MP3s from the masters, and is not installed")

    made = {mp3: mp3.with_name(f".{mp3.name}.mastering") for mp3 in masters}
    try:
        for mp3 in masters:
            mp3.parent.mkdir(parents=True, exist_ok=True)
        with ThreadPoolExecutor(AT_ONCE) as pool:
            jobs = [
                pool.submit(_make, mp3, master, values.get(mp3, {}), made[mp3])
                for mp3, master in masters.items()
            ]
            try:
                for job in jobs:
                    job.result()
            except BaseException:
                pool.shutdown(wait=True, cancel_futures=True)
                raise
        for mp3, target in made.items():
            os.replace(target, mp3)
    finally:
        for target in made.values():
            target.unlink(missing_ok=True)
