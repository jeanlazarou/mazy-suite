"""Checks an SRT file by the rules of player_editor/src/srt_parser.js."""

from __future__ import annotations

import re
from typing import List, Optional


def _number(text: str) -> Optional[int]:
    found = re.match(r"\s*([+-]?(?!0[xX])\d+)", text)
    return int(found.group(1)) if found else None


def _time(text: str) -> Optional[float]:
    parts = text.split(":")
    if len(parts) < 3:
        return None
    hours, minutes = _number(parts[0]), _number(parts[1])
    seconds = re.match(r"\s*(\d+(\.\d*)?|\.\d+)", parts[2].replace(",", ".", 1))
    if hours is None or minutes is None or seconds is None:
        return None
    return hours * 3600 + minutes * 60 + float(seconds.group(1))


def check_lyrics(text: str) -> List[str]:
    """What is wrong in a lyrics file, nothing when it is fine."""
    lines = text.split("\n")
    if lines[0] != "1":
        if lines[0].strip("\ufeff\r ") == "1":
            return ["Windows line endings or a hidden mark at the start: it reads as empty"]
        return ["its first line is not 1: it reads as empty"]

    problems = []
    position, expected, previous = 0, 1, None
    while position + 1 < len(lines):
        identifier, timing = _number(lines[position]), lines[position + 1]
        position += 2
        while position < len(lines) and lines[position] != "":
            position += 1
        position += 1

        ends = timing.split("-->")
        start = _time(ends[0])
        end = _time(ends[1]) if len(ends) > 1 else None
        if identifier is None or start is None or end is None:
            problems.append(f"line {expected} of the lyrics has no valid number or timing")
            break
        if identifier != expected:
            problems.append(f"number {expected} expected, {identifier} found")
        if previous and start >= end:
            problems.append(f"number {identifier} ends before it starts")
        if previous and (start <= previous[0] or end <= previous[1]):
            problems.append(f"number {identifier} comes before the previous one")
        previous = (start, end)
        expected += 1
    return problems
