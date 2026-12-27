"""Reading and writing the tags of one MP3 file.

Written files keep the ID3 version they had (2.3 or 2.4), the tags this module
does not know, and their audio, byte for byte.
"""

import os
import re
import shutil
from pathlib import Path
from typing import Dict, List, NamedTuple, Optional, Tuple, Union

from mutagen.id3 import APIC, ID3, TALB, TDRC, TIT2, TPE1, TRCK, TXXX, TYER, ID3NoHeaderError

from .exceptions import PlaylistManagerError

Value = Union[str, bytes]

FIELDS = ("title", "album", "authors", "year", "track", "cover")

# Which master the audio was made from; written by finish_album
MASTER = "master"

_FRAMES = {"title": TIT2, "album": TALB, "authors": TPE1, "track": TRCK}
_COVER_TYPES = (0, 3)  # "other" and "front cover"


class Change(NamedTuple):
    field: str
    old: Optional[Value]
    new: Value


def wanted_tags(
    track: dict, album: str, number: int, cover: Optional[bytes] = None
) -> Dict[str, Value]:
    """The tags a playlist entry asks for; what it does not say is left out."""
    wanted: Dict[str, Value] = {"album": album, "track": str(number)}
    if track.get("title"):
        wanted["title"] = track["title"]
    if track.get("authors"):
        wanted["authors"] = ", ".join(track["authors"])
    year = re.search(r"\b\d{4}\b", str(track.get("creationDate") or ""))
    if year:
        wanted["year"] = year.group()
    if cover:
        wanted["cover"] = cover
    return wanted


def read_tags(path: Path) -> Dict[str, Value]:
    """The tags a file has, among those this module knows."""
    try:
        tags = ID3(path)
    except ID3NoHeaderError:
        return {}

    found: Dict[str, Value] = {}
    for field, frame in _FRAMES.items():
        if frame.__name__ in tags and str(tags[frame.__name__]).strip():
            found[field] = str(tags[frame.__name__])
    if "TDRC" in tags and str(tags["TDRC"]).strip():
        found["year"] = str(tags["TDRC"])[:4]

    if "TXXX:MASTER" in tags:
        found[MASTER] = str(tags["TXXX:MASTER"])

    pictures = tags.getall("APIC")
    if pictures:
        front = [picture for picture in pictures if picture.type == 3]
        found["cover"] = (front or pictures)[0].data
    return found


def _same(field: str, old: Value, new: Value) -> bool:
    if field == "track":
        return str(old).split("/")[0].strip().lstrip("0") == new
    if field == "title":
        # A trailing * or + only marks a variant of the song
        return re.sub(r"[*+\s]+$", "", str(old)) == re.sub(r"[*+\s]+$", "", str(new))
    return old == new


def compare_tags(
    found: Dict[str, Value], wanted: Dict[str, Value], replace: bool = False
) -> Tuple[List[Change], List[Change]]:
    """What to write, and what differs but is kept.

    The track number always follows the playlist. Another tag that is there but
    different is kept, unless `replace` is set.
    """
    to_write, kept = [], []
    for field in FIELDS:
        if field not in wanted:
            continue
        change = Change(field, found.get(field), wanted[field])
        if change.old is None:
            to_write.append(change)
        elif not _same(field, change.old, change.new):
            (to_write if replace or field == "track" else kept).append(change)
    return to_write, kept


def _picture_type(data: bytes) -> str:
    if data.startswith(b"\xff\xd8"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG"):
        return "image/png"
    raise PlaylistManagerError("The cover is neither a JPEG nor a PNG image")


def _save(path: Path, values: Dict[str, Value]) -> None:
    try:
        version = ID3(path).version[1] if ID3(path).version[0] == 2 else 0
        # Not translated, so that a 2.3 file loses none of its own tags
        tags = ID3(path, translate=version not in (3, 4))
    except ID3NoHeaderError:
        version, tags = 0, ID3()
    if version not in (3, 4):
        tags.update_to_v23()
        version = 3

    for field, value in values.items():
        if field == "cover":
            assert isinstance(value, bytes)
            others = [p for p in tags.getall("APIC") if p.type not in _COVER_TYPES]
            tags.setall("APIC", others)
            tags.add(APIC(encoding=0, mime=_picture_type(value), type=3, desc="Cover", data=value))
        elif field == MASTER:
            tags.setall("TXXX:MASTER", [TXXX(encoding=0, desc="MASTER", text=value)])
            tags.delall("TLEN")  # the length of the audio it replaces
        elif field == "year":
            tags.delall("TYER")
            tags.delall("TDRC")
            tags.add((TYER if version == 3 else TDRC)(encoding=3, text=value))
        else:
            tags.setall(_FRAMES[field].__name__, [_FRAMES[field](encoding=3, text=value)])

    tags.save(path, v2_version=version, v23_sep=None)


def tag_length(start: bytes) -> int:
    """Length of the ID3v2 tag a file begins with, given its first 10 bytes."""
    if len(start) < 10 or start[:3] != b"ID3":
        return 0
    size = 0
    for byte in start[6:10]:
        size = size << 7 | byte & 0x7F
    return size + (20 if start[5] & 0x10 else 10)


def audio_range(path: Path) -> Tuple[int, int]:
    """Where the audio starts and ends in a file, without the tags around it."""
    with open(path, "rb") as stream:
        start = tag_length(stream.read(10))
        end = stream.seek(0, os.SEEK_END)
        if end - start >= 128:
            stream.seek(end - 128)
            if stream.read(3) == b"TAG":
                end -= 128
    return start, end


def _same_audio(one: Path, other: Path) -> bool:
    (start1, end1), (start2, end2) = audio_range(one), audio_range(other)
    if end1 - start1 != end2 - start2:
        return False
    with open(one, "rb") as stream1, open(other, "rb") as stream2:
        stream1.seek(start1)
        stream2.seek(start2)
        left = end1 - start1
        while left > 0:
            size = min(left, 1 << 20)
            if stream1.read(size) != stream2.read(size):
                return False
            left -= size
    return True


def write_tags(path: Path, values: Dict[str, Value]) -> None:
    """Write some tags in a file; the others stay.

    The work is done on a copy beside the file, which takes its place only once
    its audio is found identical.
    """
    path = Path(path)
    copy = path.with_name(f".{path.name}.tagging")
    try:
        shutil.copy2(path, copy)
        _save(copy, values)
        if not _same_audio(path, copy):
            raise PlaylistManagerError(f"The audio of {path.name} would have changed")
        os.utime(copy)
        os.replace(copy, path)
    finally:
        copy.unlink(missing_ok=True)
