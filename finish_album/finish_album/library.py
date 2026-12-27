"""The album's files on this computer.

The data and music folders are found as song_finder finds them: an argument, an
environment variable, ~/.config/mazy/song_finder.json, else the suite's own
data/ folder and ~/Music/projects.
"""

from __future__ import annotations

import difflib
import json
import os
import re
import unicodedata
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Set

from .errors import FinishError

CONFIG_DIR = Path.home() / ".config" / "mazy"
MUSIC_PREFIX = "/music/files/"


@dataclass(frozen=True)
class Folders:
    data: Path
    music: Path


@dataclass(frozen=True)
class Song:
    number: int
    title: str
    url: str
    path: Path
    entry: dict

    @property
    def lyrics_name(self) -> str:
        return f"{plain_title(self.title)}.srt"


@dataclass
class Album:
    name: str
    title: str
    file: Path
    text: str
    songs: List[Song]
    cover: Optional[Path]
    large_cover: Optional[Path]


def plain_title(title: str) -> str:
    """The title without the * or + that marks a variant, as the player does it."""
    return re.sub(r"[+*]", "", title, count=1)


def read_config(name: str) -> dict:
    file = CONFIG_DIR / name
    try:
        content = json.loads(file.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}
    except (OSError, ValueError) as error:
        raise FinishError(f"cannot read {file}: {error}") from error
    if not isinstance(content, dict):
        raise FinishError(f"{file} must contain a JSON object")
    return content


def find_folders(data: Optional[str] = None, music: Optional[str] = None) -> Folders:
    stored = read_config("song_finder.json")
    suite = Path(__file__).resolve().parents[2]

    def pick(argument: Optional[str], variable: str, key: str, default: Path) -> Path:
        chosen = argument or os.environ.get(variable) or stored.get(key) or default
        return Path(chosen).expanduser()

    folders = Folders(
        pick(data, "MAZY_DATA_DIR", "data_dir", suite / "data"),
        pick(music, "MAZY_MUSIC_DIR", "music_dir", Path.home() / "Music" / "projects"),
    )
    if not (folders.data / "albums.json").is_file():
        raise FinishError(f"no albums.json in {folders.data}")
    if not folders.music.is_dir():
        raise FinishError(f"no music folder {folders.music}")
    return folders


def read_text(file: Path) -> str:
    """The text exactly as typed: line endings are not translated."""
    try:
        with open(file, encoding="utf-8", newline="") as stream:
            return stream.read()
    except FileNotFoundError:
        raise FinishError(f"no file {file}") from None
    except (OSError, UnicodeDecodeError) as error:
        raise FinishError(f"cannot read {file}: {error}") from error


def read_json(file: Path):
    try:
        return json.loads(read_text(file))
    except ValueError as error:
        raise FinishError(f"{file} is not valid JSON: {error}") from error


def written_name(path: Path) -> Optional[str]:
    """The file's name as it is on disk, None when there is no such file.

    A Mac finds "song.mp3" when asked for "Song.mp3"; the site does not.
    """
    if not path.is_file():
        return None
    names = {unicodedata.normalize("NFC", name): name for name in os.listdir(path.parent)}
    wanted = unicodedata.normalize("NFC", path.name)
    if wanted in names:
        return path.name
    for name in names:
        if name.casefold() == wanted.casefold():
            return name
    return path.name


def _build_songs(name: str, playlist: list, folders: Folders) -> List[Song]:
    songs = []
    for number, entry in enumerate(playlist, 1):
        missing = [key for key in ("title", "url", "authors") if not entry.get(key)]
        if missing:
            label = entry.get("title") or entry.get("url") or "no title"
            raise FinishError(f"{name}.json: song {number} ({label}) has no {', '.join(missing)}")
        url = entry["url"]
        if not url.startswith(MUSIC_PREFIX) or ".." in url.split("/"):
            raise FinishError(f"{name}.json: the url of {entry['title']} is not in {MUSIC_PREFIX}")
        path = folders.music / url[len(MUSIC_PREFIX) :]
        songs.append(Song(number, entry["title"], url, path, entry))
    return songs


def load_album(name: str, folders: Folders) -> Album:
    entries = read_json(folders.data / "albums.json")
    listed = {entry["name"]: entry for entry in entries}
    if name not in listed:
        near = difflib.get_close_matches(name.lower().replace(" ", "-"), listed, 3, 0.5)
        hint = f"; did you mean {' or '.join(near)}?" if near else ""
        raise FinishError(f"no album {name} in albums.json{hint}")

    file = folders.data / f"{name}.json"
    content = read_json(file)
    if not isinstance(content, dict) or not content.get("title"):
        raise FinishError(f"{file.name} has no title")

    extension = listed[name].get("image") or "jpg"
    cover = folders.data / f"{name}.{extension}"
    large = folders.data / f"{name}-500.{extension}"
    return Album(
        name=name,
        title=content["title"],
        file=file,
        text=read_text(file),
        songs=_build_songs(name, content.get("playlist") or [], folders),
        cover=cover if cover.is_file() else None,
        large_cover=large if large.is_file() else None,
    )


def unused_files(album: Album, folders: Folders) -> List[Path]:
    """The MP3s of the album's folders that no album of the library plays."""
    used: Set[str] = {_key(song.path) for song in album.songs}
    for entry in read_json(folders.data / "albums.json"):
        try:
            other = read_json(folders.data / f"{entry['name']}.json")
        except FinishError:
            continue
        for item in other.get("playlist") or []:
            url = item.get("url") or ""
            if url.startswith(MUSIC_PREFIX):
                used.add(_key(folders.music / url[len(MUSIC_PREFIX) :]))
    found = {
        file
        for folder in {song.path.parent for song in album.songs}
        for file in folder.glob("*.mp3")
        if not file.name.startswith(".")
    }
    return sorted(file for file in found if _key(file) not in used)


def _key(path: Path) -> str:
    return unicodedata.normalize("NFC", str(path)).casefold()


def described_order(album: Album, folders: Folders) -> Optional[List[str]]:
    """The songs as the description orders them, when that is not the album's order."""
    file = folders.data / f"{album.name}.md"
    if not file.is_file():
        return None

    def key(title: str) -> str:
        return re.sub(r"[*+\s]+$", "", title.replace("\\", "")).strip()

    described = [key(title) for title in re.findall(r"\$T:(.*)", read_text(file))]
    ordered: Dict[str, None] = dict.fromkeys(key(song.title) for song in album.songs)
    common = [title for title in described if title in ordered]
    return common if common != [title for title in ordered if title in common] else None
