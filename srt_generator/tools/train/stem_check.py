#
# Check that corrected regions and the singing in the stem agree, before an
# album becomes training data.
#
# audit_corpus.py catches a region on digital silence. This catches the
# quieter mismatches that only matter once the files are used to teach a
# model: a region with almost no voice under it, and voice that no region
# covers — a missing line, wordless singing, or a region that ends before
# the singing does. Each is printed with its time and loudness, so it can
# be checked by ear in player_editor. It also says when every region would
# sit better on the voice moved by the same amount: an SRT timed early, or
# a stem exported with a different start.
#
# Usage:
#   uv run python tools/train/stem_check.py <album folder>...
#

import argparse
import re
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from compare_srt import parse_srt  # noqa: E402

from srt_generator.align import load_audio  # noqa: E402
from srt_generator.trim import FRAME, silent_frames, voiced_frames  # noqa: E402

THRESHOLD_DB = -40.0  # the generator's default voice gate
LOW_COVER = 0.2  # a region with less voice than this is reported
NEAR = 0.3  # voice this close to a region belongs to it
MIN_UNCOVERED = 0.5  # shorter stretches of voice are ignored
MAX_SHIFT = 10.0  # how far a whole-song offset is searched, either way
MIN_SHIFT = 0.5  # smaller offsets are within editing precision
MIN_GAIN = 0.1  # and the move must put this much more region time on voice


def runs(mask):
    """(start, end) frame ranges where the mask is true."""
    edges = np.diff(np.concatenate(([0], mask.astype(np.int8), [0])))
    return list(zip(np.flatnonzero(edges == 1), np.flatnonzero(edges == -1)))


def clock(seconds):
    return f"{int(seconds // 60)}:{seconds % 60:05.2f}"


def best_shift(regions, voiced):
    """(seconds, share now, share moved): the move of every region that
    puts the largest share of region time on voice."""
    total = max(1, regions.sum())
    n = len(regions)
    best = (0, 0.0)

    for k in range(-int(MAX_SHIFT / FRAME), int(MAX_SHIFT / FRAME) + 1):
        if k >= 0:
            hits = (regions[: n - k] & voiced[k:]).sum()
        else:
            hits = (regions[-k:] & voiced[: n + k]).sum()
        if hits > best[1] or (hits == best[1] and abs(k) < abs(best[0])):
            best = (k, hits)

    return best[0] * FRAME, (regions & voiced).sum() / total, best[1] / total


def check_song(fixed, wav):
    """Notes about one song, and its totals."""
    segments = parse_srt(fixed)
    audio = load_audio(wav)
    voiced = voiced_frames(audio, THRESHOLD_DB)
    silent = silent_frames(audio)

    n = len(audio) // 320
    rms = np.sqrt((audio[: n * 320].reshape(n, 320) ** 2).mean(axis=1))
    level = 20 * np.log10(np.maximum(rms, 1e-12) / np.abs(audio).max())
    frames = min(len(voiced), len(level))

    def loudest(lo, hi):
        return level[lo:min(hi, frames)].max() if hi > lo else -240

    notes = []
    covered = np.zeros(len(voiced), dtype=bool)

    for i, (start, end, text) in enumerate(segments):
        lo, hi = int(start / FRAME), int(end / FRAME) + 1
        covered[lo:hi] = True
        cover = voiced[lo:hi].mean() if hi > lo else 0.0

        if hi <= lo or silent[lo:hi].all():
            notes.append(f"entry {i + 1} {clock(start)} {text!r}: no audio at all")
        elif cover < LOW_COVER:
            notes.append(
                f"entry {i + 1} {clock(start)} {text!r}: almost no voice "
                f"(loudest {loudest(lo, hi):.0f} dB)"
            )

    shift, now, moved = best_shift(covered, voiced)
    if abs(shift) >= MIN_SHIFT and moved - now > MIN_GAIN:
        notes.insert(
            0,
            f"every region moved {shift:+.2f} s would sit on voice "
            f"{moved:.0%} of its time instead of {now:.0%}",
        )

    near = int(NEAR / FRAME)
    grown = covered.copy()
    for lo, hi in runs(covered):
        grown[max(0, lo - near) : hi + near] = True

    uncovered = 0.0
    for lo, hi in runs(voiced & ~grown):
        span = (hi - lo) * FRAME
        if span < MIN_UNCOVERED:
            continue
        uncovered += span
        start, end = lo * FRAME, hi * FRAME
        before = [s for s in segments if s[1] <= start]
        after = [s for s in segments if s[0] >= end]
        where = (
            f"after {before[-1][2]!r} (ends {clock(before[-1][1])})"
            if before else "before the first line"
        )
        if after:
            where += f", before {after[0][2]!r} ({clock(after[0][0])})"
        notes.append(
            f"voice without a line {clock(start)}-{clock(end)} "
            f"({span:.1f} s, loudest {loudest(lo, hi):.0f} dB) {where}"
        )

    digits = sum(bool(re.search(r"\d", text)) for _, _, text in segments)
    if digits:
        notes.append(f"{digits} line{'s' if digits > 1 else ''} with digits")

    totals = (len(audio) / 16000, voiced.sum() * FRAME, len(segments), uncovered)

    return notes, totals


def main(argv=None):
    parser = argparse.ArgumentParser(prog="stem_check")
    parser.add_argument("folders", type=Path, nargs="+")
    parser.add_argument("--fixed-suffix", default=" - fixed.srt")
    args = parser.parse_args(argv)

    audio_s = voiced_s = regions = songs = 0

    for folder in args.folders:
        print(f"== {folder.name}")

        for fixed in sorted(folder.glob(f"*{args.fixed_suffix}")):
            name = fixed.name[: -len(args.fixed_suffix)]
            wav = fixed.with_name(f"{name}.wav")

            if not wav.exists():
                print(f"  {name}: no audio beside it")
                continue

            notes, (duration, voiced, count, uncovered) = check_song(fixed, wav)
            audio_s += duration
            voiced_s += voiced
            regions += count
            songs += 1

            if notes:
                print(f"  {name} ({uncovered:.1f} s of voice without a line)")
                for note in notes:
                    print(f"    {note}")

    print(
        f"\n{songs} songs, {regions} regions, {audio_s / 60:.1f} min of audio, "
        f"{voiced_s / 60:.1f} min of voice"
    )


if __name__ == "__main__":
    main()
