"""Comparing the album's files with the site, which is only read.

The site refuses requests that come too fast (429), so they are made one at a
time, with pauses, and longer ones when it complains.
"""

from __future__ import annotations

import http.client
import re
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import datetime
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Optional
from urllib.parse import quote, urlsplit

from mp3_playlist_manager.tags import audio_range, tag_length

from .errors import FinishError

PAUSE = 0.3
WAITS = (2, 5, 10, 20, 30)
PIECE = 64 * 1024

_TEXT = {".json", ".md", ".srt", ".html"}

SAME = "same"
MISSING = "missing"  # not on the site
CHANGED = "changed"  # a file that differs; for a song, only by its tags
OTHER_AUDIO = "other audio"
MASTERED = "mastered"  # the library's is the mastered version, made since


@dataclass(frozen=True)
class Answer:
    body: bytes
    size: int
    modified: Optional[str]


@dataclass(frozen=True)
class Comparison:
    state: str
    modified: Optional[str] = None  # the site's date, as it writes it

    @property
    def date(self) -> Optional[datetime]:
        try:
            return parsedate_to_datetime(self.modified).astimezone() if self.modified else None
        except (TypeError, ValueError):
            return None


class Site:
    def __init__(self, data_url: str):
        self.data_url = data_url.rstrip("/")
        parts = urlsplit(self.data_url)
        if parts.scheme not in ("http", "https") or not parts.netloc:
            raise FinishError(
                f"{data_url} is not a site address, like http://example.com/music/data"
            )
        self.root = f"{parts.scheme}://{parts.netloc}"

    def data_path(self, name: str) -> str:
        """The path on the site of a file of the data folder."""
        return f"{urlsplit(self.data_url).path}/{name}"

    def get(self, path: str, start: int = 0, length: Optional[int] = None) -> Optional[Answer]:
        """A file of the site, or a part of it; None when it is not there."""
        request = urllib.request.Request(self.root + quote(path))
        request.add_header("Cache-Control", "no-cache")
        if length is not None:
            request.add_header("Range", f"bytes={start}-{start + length - 1}")

        reason = ""
        for wait in (*WAITS, None):
            time.sleep(PAUSE)
            try:
                with urllib.request.urlopen(request, timeout=30) as response:
                    return self._read(response, start, length)
            except urllib.error.HTTPError as error:
                error.close()
                if error.code == 404:
                    return None
                reason = f"{error.code} {error.reason}"
                if error.code != 429 and error.code < 500:
                    break
            except (OSError, http.client.HTTPException) as error:
                reason = str(getattr(error, "reason", "") or error) or type(error).__name__
            if wait is not None:
                time.sleep(wait)
        raise FinishError(f"the site does not give {path}: {reason}")

    @staticmethod
    def _read(response, start: int, length: Optional[int]) -> Answer:
        modified = response.headers.get("Last-Modified")
        if length is None:
            body = response.read()
            return Answer(body, len(body), modified)
        if response.status == 206:
            total = re.search(r"/(\d+)\s*$", response.headers.get("Content-Range", ""))
            if not total:
                raise http.client.HTTPException("a partial answer without the file's size")
            return Answer(response.read(), int(total.group(1)), modified)
        # A server that ignores the range sends the whole file
        response.read(start)
        return Answer(response.read(length), int(response.headers["Content-Length"]), modified)

    def compare_file(self, file: Path, path: str) -> Comparison:
        answer = self.get(path)
        if answer is None:
            return Comparison(MISSING)
        here, there = file.read_bytes(), answer.body
        if file.suffix.lower() in _TEXT:
            here, there = here.replace(b"\r\n", b"\n"), there.replace(b"\r\n", b"\n")
        return Comparison(SAME if here == there else CHANGED, answer.modified)

    def compare_song(self, file: Path, path: str) -> Comparison:
        """Compares the tags whole; the audio by its length and three pieces of it."""
        start, end = audio_range(file)
        size = file.stat().st_size

        answer = self.get(path, 0, start + PIECE)
        if answer is None:
            return Comparison(MISSING)
        there = tag_length(answer.body[:10])
        audio = end - start
        if answer.size - there != size - start:
            return Comparison(OTHER_AUDIO, answer.modified)

        with open(file, "rb") as stream:
            tag = stream.read(start)
            for offset in sorted({0, max(0, (audio - PIECE) // 2), max(0, audio - PIECE)}):
                length = min(PIECE, audio - offset)
                if length <= 0:
                    continue
                stream.seek(start + offset)
                here = stream.read(length)
                known = answer.body[there + offset : there + offset + length]
                if len(known) < length:
                    piece = self.get(path, there + offset, length)
                    if piece is None or piece.size != answer.size:
                        raise FinishError(f"{path} changed on the site during the check")
                    known = piece.body
                if known != here:
                    return Comparison(OTHER_AUDIO, answer.modified)

        same = answer.size == size and answer.body[:there] == tag
        return Comparison(SAME if same else CHANGED, answer.modified)
