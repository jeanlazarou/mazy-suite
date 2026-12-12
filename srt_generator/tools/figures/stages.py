#
# Record every stage of one default run on one song, as JSON, for
# anchoring_example.py to draw.
#
# The steps are those of cli.make_draft, taken one by one so that the stages
# a run throws away are kept too: the re-warped draft when the first pass
# wins, the transcript and its words, the control points, both silence
# counts, and both finished drafts before the merge. The settings are the
# CLI's defaults. The corrected SRT is read for the colours.
#
#   uv run python tools/figures/stages.py "tmp/95%" "What Remains" \
#       -o tmp/figures/what-remains.json
#
# The folder holds <name>.wav, <name>.txt and <name> - fixed.srt.
#

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from compare_srt import parse_srt  # noqa: E402

from srt_generator.align import (  # noqa: E402
    align_lyrics,
    load_audio,
    load_lyrics,
    transcribe,
)
from srt_generator.anchor import (  # noqa: E402
    better_draft,
    control_points,
    count_in_silence,
    merge_drafts,
    rewarp,
)
from srt_generator.cli import build_parser, pick_devices  # noqa: E402
from srt_generator.srt_writer import postprocess  # noqa: E402
from srt_generator.trim import FRAME, trim_segments, voiced_frames  # noqa: E402


def main(argv=None):
    parser = argparse.ArgumentParser(prog="stages")
    parser.add_argument("folder", type=Path)
    parser.add_argument("name")
    parser.add_argument("-o", "--output", type=Path, required=True)
    parser.add_argument("--model", default=None, help="default: the CLI's")
    args = parser.parse_args(argv)

    wav = args.folder / f"{args.name}.wav"
    lyrics = args.folder / f"{args.name}.txt"
    defaults = build_parser().parse_args([str(wav), str(lyrics)])
    model = args.model or defaults.model
    _, device = pick_devices(defaults.device)

    audio = load_audio(wav)
    lines = load_lyrics(lyrics)
    aligned = align_lyrics(audio, lines, model, device, defaults.language)
    heard, words = transcribe(audio, model, device, defaults.language)
    points = control_points(lines, words)
    rewarped = rewarp(aligned, points)
    voiced = voiced_frames(audio, defaults.trim_db)
    kept, label = better_draft(aligned, rewarped, voiced)

    def finish(draft):
        trimmed = trim_segments(
            audio,
            draft,
            threshold_db=defaults.trim_db,
            min_duration=defaults.min_duration,
            max_duration=defaults.max_duration,
        )
        return tidy(trimmed)

    def tidy(draft):
        return postprocess(
            draft,
            min_duration=defaults.min_duration,
            max_duration=defaults.max_duration,
        )

    kept_final = finish(kept)
    other_final = finish(aligned if label == "anchored" else rewarped)
    merged, taken = merge_drafts(
        kept_final, other_final, voiced, defaults.min_duration
    )
    final = tidy(merged)

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(dict(
        song=args.name,
        model=model,
        lines=lines,
        aligned=aligned,
        heard=heard,
        words=words,
        points=points,
        rewarped=rewarped,
        kept=label,
        kept_final=kept_final,
        other_final=other_final,
        taken=taken,
        final=final,
        silent_aligned=count_in_silence(aligned, voiced),
        silent_rewarped=count_in_silence(rewarped, voiced),
        fixed=parse_srt(args.folder / f"{args.name} - fixed.srt"),
        frame=FRAME,
        voiced=voiced.tolist(),
    )))
    print(f"kept the {label} draft, {len(points)} control points, "
          f"took {taken} lines from the other")


if __name__ == "__main__":
    main()
