#
# Score the drafts evaluate.py wrote: today's model, a trained one, and the
# better of the two per song, chosen the way --second-model chooses (fewer
# regions in silence), against the corrected SRTs. --base and --trained
# name the drafts by their evaluate.py tags, e.g. "large-v3+anchor".
#
#   uv run python tools/train/score.py tmp/Survive -r tmp/eval/check \
#       --trained singer-v2
#
# The album folders are the sources given to evaluate.py; their stems are
# needed to count regions in silence. The drafts are read from the run
# folder, one sub-folder per album, as evaluate.py writes them.
#

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from compare_srt import parse_srt  # noqa: E402

from srt_generator.align import load_audio  # noqa: E402
from srt_generator.anchor import better_draft, count_in_silence  # noqa: E402
from srt_generator.trim import voiced_frames  # noqa: E402

RIGHT = 0.25  # compare_srt's "already right"
REPLACED = 5.0  # and its "re-placed"
CLEAN = 3  # a song this good today must stay at most
HURT = 5  # this bad, the second success criterion of the plan


def score(draft, fixed):
    moves = [abs(b[0] - a[0]) for a, b in zip(draft, fixed)]
    return sum(m <= RIGHT for m in moves), sum(m > REPLACED for m in moves)


def main(argv=None):
    parser = argparse.ArgumentParser(prog="score")
    parser.add_argument("folders", type=Path, nargs="+")
    parser.add_argument("-r", "--run", type=Path, required=True)
    parser.add_argument("--base", default="large-v3")
    parser.add_argument("--trained", required=True)
    parser.add_argument("--fixed-suffix", default=" - fixed.srt")
    args = parser.parse_args(argv)

    columns = [args.base, args.trained, "better of two"]
    totals = {}
    changed = []
    hurt = {column: [] for column in columns[1:]}

    for folder in args.folders:
        run = args.run / folder.name
        totals[folder.name] = {c: [0, 0] for c in columns}

        for fixed_path in sorted(run.glob(f"*{args.fixed_suffix}")):
            name = fixed_path.name[: -len(args.fixed_suffix)]
            fixed = parse_srt(fixed_path)
            base = parse_srt(run / f"{name} - {args.base}.srt")
            trained = parse_srt(run / f"{name} - {args.trained}.srt")
            voiced = voiced_frames(load_audio(folder / f"{name}.wav"), -40.0)
            chosen, kept = better_draft(base, trained, voiced)

            scores = {
                args.base: score(base, fixed),
                args.trained: score(trained, fixed),
                "better of two": score(chosen, fixed),
            }

            for column, (right, replaced) in scores.items():
                totals[folder.name][column][0] += right
                totals[folder.name][column][1] += replaced

            today = scores[args.base][1]
            for column in columns[1:]:
                if today <= CLEAN and scores[column][1] > HURT:
                    hurt[column].append(f"{name}: {today} -> {scores[column][1]}")

            if len({s[1] for s in scores.values()}) > 1:
                changed.append(
                    f"  {folder.name:14} {name:28}"
                    + "".join(f"{scores[c][1]:>15}" for c in columns)
                    + f"   kept {'trained' if kept == 'anchored' else 'today'}'s"
                    f" (in silence: {count_in_silence(base, voiced)} vs "
                    f"{count_in_silence(trained, voiced)})"
                )

    header = f"  {'':14}" + "".join(f"{c:>15}" for c in columns)
    for label, index in (("re-placed (> 5 s)", 1), ("already right (<= 0.25 s)", 0)):
        print(label)
        print(header)
        for album, row in totals.items():
            print(f"  {album:14}" + "".join(f"{row[c][index]:>15}" for c in columns))
        if len(totals) > 1:
            print(f"  {'all':14}" + "".join(
                f"{sum(r[c][index] for r in totals.values()):>15}" for c in columns
            ))
        print()

    for column, songs in hurt.items():
        print(f"{column}: songs at most {CLEAN} today that go above {HURT}: "
              + (", ".join(songs) if songs else "none"))

    print("\nsongs where the counts differ, re-placed per draft:")
    print(f"  {'':14} {'':28}" + "".join(f"{c:>15}" for c in columns))
    print("\n".join(changed) if changed else "  none")


if __name__ == "__main__":
    main()
