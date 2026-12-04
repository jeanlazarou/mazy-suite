#
# Cut corrected songs into whisper training windows.
#
# Whisper reads 30 seconds of audio at a time and is trained on that audio
# paired with the text sung in it and the times each segment starts and
# ends. A vocal stem and its corrected SRT are exactly that, once cut into
# windows of at most 30 s. Cuts are only made in the gaps between lines,
# so no line is split across two windows.
#
# Usage:
#   uv run python tools/train/prepare.py <album folder>... -o tmp/train/train.npz
#
# Each album folder holds <name>.wav beside <name> - fixed.srt, the layout
# compare_srt.py and audit_corpus.py already use.
#

import argparse
import json
import re
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from compare_srt import parse_srt  # noqa: E402

from srt_generator.align import load_audio  # noqa: E402

SAMPLE_RATE = 16000
WINDOW = 30.0
LEAD = 1.0  # audio kept before the first line of a window
TAIL = 1.0  # and after the last
QUANTUM = 0.02  # whisper's timestamp resolution

ONES = (
    "zero one two three four five six seven eight nine ten eleven twelve "
    "thirteen fourteen fifteen sixteen seventeen eighteen nineteen"
).split()
TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split()

# zero-width characters an SRT can carry invisibly, dropped from the text
INVISIBLE = dict.fromkeys(map(ord, "​‌‍⁠﻿"))

# words and numbers sung differently from how they are written
SUNG = {
    "182": "hundred eighty-two",  # Mind Your Short Life
    "DoL": "Doll",  # Denial of Love
    "1968": "nineteen sixty-eight",  # The Old School
    "1987": "nineteen eighty-seven",  # The Old School
    "2022": "twenty twenty-two",  # The Old School
    "Y2K": "Y two K",  # The Old School
    "5AM": "five AM",  # Agreed 4U
    "3rd": "third",  # Desk 5
}


def number_words(n):
    """English words for 0 to 999 999."""
    if n < 20:
        return ONES[n]
    if n < 100:
        return TENS[n // 10] + ("" if n % 10 == 0 else "-" + ONES[n % 10])
    if n < 1000:
        rest = "" if n % 100 == 0 else " " + number_words(n % 100)
        return ONES[n // 100] + " hundred" + rest
    rest = "" if n % 1000 == 0 else " " + number_words(n % 1000)
    return number_words(n // 1000) + " thousand" + rest


def spell_digits(text):
    """Write numbers, and the words in SUNG, as they are sung: '1,987' and
    "'65" become words, '$5' becomes 'five dollar'.

    The aligner matches tokens against audio, and a digit is never what
    was performed; how-it-works records digit lines failing 2.3 times as
    often. Only the training text is changed, never the user's files.
    """
    def words(match):
        return number_words(int(match.group(1).replace(",", "")))

    text = re.sub(r"\b\w+\b", lambda m: SUNG.get(m.group(0), m.group(0)), text)
    text = re.sub(
        r"\b(\d{1,2}):(\d\d)\b",
        lambda m: f"{words(m)} {number_words(int(m.group(2)))}",
        text,
    )
    text = re.sub(r"'(\d\d)\b", words, text)
    text = re.sub(r"\$(\d+)\b", lambda m: f"{words(m)} dollar", text)
    text = re.sub(r"\b(\d+)/(\d+)\b", r"\1 \2", text)

    return re.sub(r"\b(\d{1,3}(?:,\d{3})+|\d+)\b", words, text)


def windows(segments, duration):
    """Group consecutive lines into windows of at most 30 s.

    Yields (start, end, [(line start, line end, text), ...]) with line
    times relative to the window. A window starts up to LEAD before its
    first line and ends up to TAIL after its last, but never reaches into
    the neighbouring lines. A line longer than a window cannot be taught
    in one piece and is skipped, and no window spans it.
    """
    i = 0

    while i < len(segments):
        start, end, _ = segments[i]

        if end - start > WINDOW - LEAD - TAIL:
            i += 1
            continue

        previous_end = segments[i - 1][1] if i else 0.0
        window_start = max(previous_end, start - LEAD, 0.0)
        j = i

        while j + 1 < len(segments):
            next_start, next_end, _ = segments[j + 1]

            if next_end - next_start > WINDOW - LEAD - TAIL:
                break
            if next_end + QUANTUM > window_start + WINDOW:
                break
            j += 1

        following = segments[j + 1][0] if j + 1 < len(segments) else duration
        window_end = min(
            segments[j][1] + TAIL, following, window_start + WINDOW, duration
        )

        lines = [
            (s - window_start, e - window_start, text)
            for s, e, text in segments[i : j + 1]
        ]
        yield window_start, window_end, lines

        i = j + 1


def main(argv=None):
    parser = argparse.ArgumentParser(prog="prepare")
    parser.add_argument("folders", type=Path, nargs="+")
    parser.add_argument("-o", "--output", type=Path, required=True)
    parser.add_argument("--fixed-suffix", default=" - fixed.srt")
    args = parser.parse_args(argv)

    audio_arrays = []
    index = []
    skipped = []

    for folder in args.folders:
        for fixed in sorted(folder.glob(f"*{args.fixed_suffix}")):
            name = fixed.name[: -len(args.fixed_suffix)]
            wav = fixed.with_name(f"{name}.wav")

            if not wav.exists():
                print(f"? {folder.name}/{name}: no audio beside it")
                continue

            audio = load_audio(wav)
            duration = len(audio) / SAMPLE_RATE
            segments = [
                (s, e, spell_digits(" ".join(text.translate(INVISIBLE).split())))
                for s, e, text in parse_srt(fixed)
            ]

            skipped += [
                f"{folder.name}/{name}: {text!r} ({e - s:.1f} s)"
                for s, e, text in segments
                if e - s > WINDOW - LEAD - TAIL
            ]

            for start, end, lines in windows(segments, duration):
                clip = audio[round(start * SAMPLE_RATE) : round(end * SAMPLE_RATE)]
                audio_arrays.append(clip.astype(np.float32))
                index.append(
                    {
                        "album": folder.name,
                        "song": name,
                        "start": round(start, 3),
                        "lines": [
                            [round(s, 3), round(e, 3), text] for s, e, text in lines
                        ],
                    }
                )

    args.output.parent.mkdir(parents=True, exist_ok=True)
    np.savez(
        args.output,
        index=np.array(json.dumps(index)),
        **{f"a{i:05d}": a for i, a in enumerate(audio_arrays)},
    )

    lines = sum(len(w["lines"]) for w in index)
    seconds = sum(len(a) for a in audio_arrays) / SAMPLE_RATE
    songs = len({(w["album"], w["song"]) for w in index})
    print(
        f"{len(index)} windows, {lines} lines, {songs} songs, "
        f"{seconds / 60:.1f} min of audio -> {args.output}"
    )

    for note in skipped:
        print(f"  skipped, longer than a window: {note}")


if __name__ == "__main__":
    main()
