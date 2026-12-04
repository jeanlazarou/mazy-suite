#
# Draft every corrected song in some album folders with one model, for a
# fair comparison between models.
#
# The lyrics given to the aligner have their numbers spelled out, as in
# training (see prepare.spell_digits), so a comparison between models is
# not blurred by the digit hazard. The user's files are never changed:
# everything is written under the output folder, one sub-folder per album,
# beside a copy of each corrected SRT, so compare_srt.py --corpus can
# measure it directly:
#
#   uv run python tools/train/evaluate.py large-v3 "tmp/95%" -o tmp/eval/run
#   uv run python tools/train/evaluate.py tmp/models/singer-v1.pt "tmp/95%" -o tmp/eval/run
#   uv run python tools/compare_srt.py --corpus "tmp/eval/run/95%" \
#       --draft-suffix " - singer-v1.srt"
#

import argparse
import shutil
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from prepare import spell_digits  # noqa: E402


def main(argv=None):
    parser = argparse.ArgumentParser(prog="evaluate")
    parser.add_argument("model", help="whisper model name or checkpoint file")
    parser.add_argument("folders", type=Path, nargs="+")
    parser.add_argument("-o", "--output", type=Path, required=True)
    parser.add_argument("--fixed-suffix", default=" - fixed.srt")
    parser.add_argument(
        "--anchor", action="store_true",
        help=(
            "draft as srt_generator does by default, with anchoring; the "
            "drafts are tagged '<model>+anchor'. Without it they are drafted "
            "with --quick and tagged '<model>'"
        ),
    )
    args = parser.parse_args(argv)

    tag = Path(args.model).stem if Path(args.model).is_file() else args.model
    model = str(Path(args.model).resolve()) if Path(args.model).is_file() else args.model
    extra = [] if args.anchor else ["--quick"]
    if args.anchor:
        tag += "+anchor"

    for folder in args.folders:
        out = args.output / folder.name
        out.mkdir(parents=True, exist_ok=True)

        for fixed in sorted(folder.glob(f"*{args.fixed_suffix}")):
            name = fixed.name[: -len(args.fixed_suffix)]
            draft = out / f"{name} - {tag}.srt"

            if draft.exists():
                print(f"= {folder.name}/{name}: already drafted")
                continue

            shutil.copyfile(fixed, out / fixed.name)
            lyrics = out / f"{name}.txt"
            source = (folder / f"{name}.txt").read_text(encoding="utf-8")
            lyrics.write_text(
                "\n".join(spell_digits(line) for line in source.splitlines()) + "\n",
                encoding="utf-8",
            )

            started = time.time()
            run = subprocess.run(
                ["uv", "run", "srt_generator", str(folder / f"{name}.wav"),
                 str(lyrics), "--model", model, "-o", str(draft), *extra],
                capture_output=True, text=True,
            )
            (out / f"{name} - {tag}.log").write_text(run.stdout + run.stderr)
            status = "ok" if run.returncode == 0 else f"FAILED ({run.returncode})"
            print(f"{status} {folder.name}/{name} ({time.time() - started:.0f} s)",
                  flush=True)


if __name__ == "__main__":
    main()
