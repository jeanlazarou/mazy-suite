"""Putting an album's songs in the order of a file exported by sequence-builder.

Only the order is taken from that file. The songs are moved in the album file as
they were typed, because writing the JSON again would change its layout.
"""

from __future__ import annotations

import json
from typing import List, Tuple

from .errors import FinishError

_decoder = json.JSONDecoder()


def _skip(text: str, position: int, characters: str = " \t\r\n") -> int:
    while position < len(text) and text[position] in characters:
        position += 1
    return position


def _song_spans(text: str) -> List[Tuple[int, int]]:
    """Where each song of the playlist starts and ends in the text."""
    position = _skip(text, _skip(text, 0) + 1)
    while text[position] != "}":
        key, position = _decoder.raw_decode(text, position)
        position = _skip(text, _skip(text, position) + 1)
        if key == "playlist":
            spans = []
            position = _skip(text, position + 1)
            while text[position] != "]":
                _, end = _decoder.raw_decode(text, position)
                spans.append((position, end))
                position = _skip(text, end, " \t\r\n,")
            return spans
        _, position = _decoder.raw_decode(text, position)
        position = _skip(text, position, " \t\r\n,")
    return []


def reorder(text: str, sequence: dict) -> str:
    """The album file's text with its songs in the order of `sequence`."""
    album = json.loads(text)
    songs = album["playlist"]
    urls = [song["url"] for song in songs]
    wanted = [song.get("url") for song in sequence.get("playlist") or []]

    unknown = [url for url in wanted if url not in urls]
    missing = [song["title"] for song in songs if song["url"] not in wanted]
    if unknown or missing or len(wanted) != len(urls) or len(set(urls)) != len(urls):
        problems = []
        if unknown:
            problems.append(f"it has songs the album has not: {', '.join(map(str, unknown))}")
        if missing:
            problems.append(f"it lacks {', '.join(missing)}")
        reason = "; ".join(problems) or "a song is there twice"
        raise FinishError(f"the exported order does not fit the album: {reason}")

    if wanted == urls:
        return text

    spans = _song_spans(text)
    pieces, last = [], 0
    for (start, end), url in zip(spans, wanted):
        moved_start, moved_end = spans[urls.index(url)]
        pieces += [text[last:start], text[moved_start:moved_end]]
        last = end
    result = "".join(pieces) + text[last:]

    expected = {**album, "playlist": [songs[urls.index(url)] for url in wanted]}
    if json.loads(result) != expected:
        raise FinishError("the album file could not be reordered; it was left as it is")
    return result
