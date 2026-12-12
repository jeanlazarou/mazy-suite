import argparse
import sys
from pathlib import Path

from . import __version__
from .srt_writer import postprocess, write_srt


def build_parser():
    parser = argparse.ArgumentParser(
        prog="srt_generator",
        description=(
            "Generate a draft SRT file with lyric timings from a song, "
            "to be finished in player_editor. Preferred mode: provide the "
            "lyrics as a text file (one line per SRT entry, fully expanded "
            "in singing order) so timings come from forced alignment."
        ),
    )

    parser.add_argument("audio", type=Path, help="audio file (mp3, wav, flac, ...)")
    parser.add_argument(
        "lyrics",
        type=Path,
        nargs="?",
        help="lyrics text file; omit to fall back to free transcription",
    )
    parser.add_argument(
        "-o",
        "--output",
        type=Path,
        help="output SRT path (default: audio file name with .srt extension)",
    )
    parser.add_argument(
        "--mix",
        action="store_true",
        help="audio is a full mix: run demucs first to isolate the vocals",
    )
    parser.add_argument(
        "--model",
        default="large-v2",
        help=(
            "whisper model to use, by name or as a fine-tuned checkpoint "
            "file from tools/train (default: large-v2, which places more "
            "lines right than large-v3 once anchored)"
        ),
    )
    parser.add_argument(
        "--language",
        default="en",
        help="lyrics language code (default: en)",
    )
    parser.add_argument(
        "--device",
        default="auto",
        choices=["auto", "cpu", "mps", "cuda"],
        help=(
            "compute device; auto means cpu on Apple Silicon (htdemucs "
            "exceeds MPS conv limits and whisper is unreliable there)"
        ),
    )
    parser.add_argument(
        "--min-duration",
        type=float,
        default=0.2,
        help="minimum segment duration in seconds (default: 0.2)",
    )
    parser.add_argument(
        "--max-duration",
        type=float,
        default=5.0,
        metavar="SECONDS",
        help=(
            "longest a region may last in seconds (default: 5, about a "
            "sung line); an aligner that stretches a line to the next one "
            "is cut back to the last singing within the cap, or to the cap "
            "itself when nothing else bounds it. 0 disables the cap"
        ),
    )
    parser.add_argument(
        "--no-trim",
        action="store_true",
        help="keep raw aligner edges instead of snapping them to silence",
    )
    parser.add_argument(
        "--trim-db",
        type=float,
        default=-40.0,
        help=(
            "silence threshold in dB relative to the loudest point "
            "(default: -40); raise towards -30 if regions still trail "
            "into noise, lower towards -50 if quiet endings get cut"
        ),
    )
    parser.add_argument(
        "--max-gap",
        type=float,
        default=None,
        metavar="SECONDS",
        help=(
            "experimental: close a region at its first internal silence "
            "longer than this many seconds (e.g. 1.0); off by default "
            "because a wrong cut drops real singing from the region, "
            "which is harder to fix in player_editor than a too-long one"
        ),
    )
    parser.add_argument(
        "--quick",
        action="store_true",
        help=(
            "skip the second pass that transcribes the audio freely and "
            "re-warps the alignment onto the lines whose first word it "
            "heard. About "
            "half the time, but a draft that lost its place across an "
            "instrumental break stays lost"
        ),
    )
    parser.add_argument(
        "--second-model",
        metavar="MODEL",
        help=(
            "also align with this model (a name such as large-v3, or a "
            "checkpoint file from tools/train) and merge the two drafts: "
            "the one with fewer regions in silence is kept, a tie keeping "
            "the --model draft, and the other gives it each block of lines "
            "it places better. Roughly doubles the run. Needs a lyrics file"
        ),
    )
    parser.add_argument(
        "--debug",
        action="store_true",
        help=(
            "also write a self-contained HTML timeline next to the SRT, "
            "showing the voiced audio and what every stage produced on one "
            "time axis — for seeing where an alignment went wrong"
        ),
    )
    parser.add_argument(
        "--version", action="version", version=f"%(prog)s {__version__}"
    )

    return parser


def pick_devices(arg):
    """Return (demucs_device, whisper_device).

    auto resolves to cpu on Apple Silicon: htdemucs has a conv layer that
    exceeds the MPS backend's 65536 output-channel limit, and the
    PYTORCH_ENABLE_MPS_FALLBACK escape hatch does not intercept that
    (it only covers unimplemented ops, not size limits). cuda is picked
    up automatically when available.
    """
    if arg != "auto":
        return arg, arg

    try:
        import torch

        if torch.cuda.is_available():
            return "cuda", "cuda"
    except ImportError:
        pass

    return "cpu", "cpu"


def main(argv=None):
    args = build_parser().parse_args(argv)

    if not args.audio.exists():
        sys.exit(f"Audio file not found: {args.audio}")
    if args.lyrics is not None and not args.lyrics.exists():
        sys.exit(f"Lyrics file not found: {args.lyrics}")
    if args.second_model is not None and args.lyrics is None:
        sys.exit("--second-model needs a lyrics file")

    max_duration = args.max_duration if args.max_duration > 0 else None

    if max_duration is not None and max_duration < args.min_duration:
        sys.exit(
            f"--max-duration ({max_duration}) is below --min-duration "
            f"({args.min_duration})"
        )

    output = args.output or args.audio.with_suffix(".srt")
    demucs_device, whisper_device = pick_devices(args.device)

    audio = args.audio
    if args.mix:
        from .separate import separate_vocals

        audio = separate_vocals(audio, demucs_device)

    from .align import load_audio, load_lyrics, transcribe

    audio_data = load_audio(audio)
    lines = load_lyrics(args.lyrics) if args.lyrics is not None else None

    draft = make_draft(
        audio_data, lines, args.model, whisper_device, args, max_duration
    )

    if args.second_model is not None:
        second = make_draft(
            audio_data, lines, args.second_model, whisper_device, args,
            max_duration,
        )
        draft = merge_models(draft, second, audio_data, args, max_duration)

    segments, stages, failed, transcript, matched = draft

    if not segments:
        sys.exit("No segments produced; nothing to write")

    write_srt(segments, output)
    print(f"Wrote {len(segments)} entries to {output}")

    notes = report_warnings(segments, audio_data, args)

    if args.debug:
        if transcript is None and args.lyrics is not None:
            # the transcript is independent evidence of where the singing
            # is; worth the extra pass when the point is to investigate
            print("Transcribing for the debug timeline...")
            transcript = transcribe(
                audio_data, args.model, whisper_device, args.language
            )

        write_debug(
            output, audio_data, args, stages, notes, transcript, failed,
            matched, lines,
        )


def make_draft(audio_data, lines, model_name, device, args, max_duration):
    """One finished draft from one model.

    Aligned to the lyrics (or transcribed when there are none), anchored
    unless --quick, trimmed and made legal; when anchored, the first pass and
    the re-warp are merged block by block. Returns (segments, stages, failed,
    transcript, matched), the transcript as (segments, words) when one was
    made for anchoring.
    """
    from .align import (
        LyricsCountMismatch,
        align_lyrics,
        failed_indexes,
        transcribe,
    )

    stages = []
    failed = set()
    transcript = None
    matched = []
    other = None

    if lines is not None:
        try:
            segments = align_lyrics(
                audio_data, lines, model_name, device, args.language
            )
        except LyricsCountMismatch as error:
            sys.exit(str(error))

        failed = failed_indexes(segments)
        stages.append(("aligned", list(segments)))

        if not args.quick:
            from .anchor import anchor_segments, better_draft, control_points
            from .trim import voiced_frames

            print("Transcribing again to cross-check the alignment...")
            transcript = transcribe(
                audio_data, model_name, device, args.language
            )
            words = transcript[1]

            rewarped, used = anchor_segments(segments, lines, words)
            matched = control_points(lines, words)
            stages.append(("anchored", list(rewarped)))

            # anchoring helps some songs and harms others: the draft with
            # fewer regions in silence is kept, and the other one can still
            # give it the blocks of lines it places better
            voiced = voiced_frames(audio_data, args.trim_db)
            first = segments
            segments, kept = better_draft(first, rewarped, voiced)
            other = rewarped if kept == "original" else first
    else:
        print("Transcribing (no lyrics file given, expect rough words)...")
        segments, _ = transcribe(audio_data, model_name, device, args.language)

    def trim(draft):
        if args.no_trim:
            return draft

        from .trim import trim_segments

        return trim_segments(
            audio_data,
            draft,
            threshold_db=args.trim_db,
            min_duration=args.min_duration,
            max_gap=args.max_gap,
            max_duration=max_duration,
        )

    def tidy(draft):
        return postprocess(
            draft,
            min_duration=args.min_duration,
            max_duration=max_duration,
        )

    segments = trim(segments)
    if not args.no_trim:
        stages.append(("trimmed", list(segments)))
    segments = tidy(segments)

    if other is not None:
        from .anchor import merge_drafts

        segments, taken = merge_drafts(
            segments, tidy(trim(other)), voiced, args.min_duration
        )
        segments = tidy(segments)
        unkept = "original" if kept == "anchored" else "anchored"
        print(
            f"Heard the first word of {used}/{len(lines)} lines; kept the "
            f"{kept} timings and took {taken} line{'' if taken == 1 else 's'} "
            f"from the {unkept} ones"
        )

    stages.append(("final", list(segments)))

    return segments, stages, failed, transcript, matched


def merge_models(first, second, audio_data, args, max_duration):
    """The --model and --second-model drafts, merged as anchoring merges its
    own two: the one with fewer regions in silence is kept, a tie keeping the
    --model draft, and the other gives it each block of lines it places
    better.

    In the debug timeline both models' drafts get a lane, and "final" is the
    merge.
    """
    from .anchor import count_in_silence, merge_drafts
    from .trim import voiced_frames

    voiced = voiced_frames(audio_data, args.trim_db)
    silent = [count_in_silence(draft[0], voiced) for draft in (first, second)]
    names = [Path(name).name for name in (args.model, args.second_model)]

    if silent[1] < silent[0]:
        kept, other = second, first
        unkept, name = names
    else:
        kept, other = first, second
        name, unkept = names

    segments, taken = merge_drafts(
        kept[0], other[0], voiced, args.min_duration
    )
    segments = postprocess(
        segments, min_duration=args.min_duration, max_duration=max_duration
    )
    print(
        f"Kept the {name} draft ({min(silent)} of {len(kept[0])} regions in "
        f"silence against {max(silent)}) and took {taken} "
        f"line{'' if taken == 1 else 's'} from the {unkept} one"
    )

    stages = [(name if label == "final" else label, lane)
              for label, lane in kept[1]]
    stages += [(unkept, list(other[0])), ("final", list(segments))]

    return (segments, stages) + kept[2:]


def report_warnings(segments, audio_data, args):
    """Point at the parts of the draft that look wrong.

    The aligner cannot flag its own failures — it returns a complete,
    legal, confidently-wrong answer — but the damage leaves fingerprints
    in the finished file. Saying where to look is the difference between
    a five-minute edit and hunting through a whole song.
    """
    from .diagnose import warnings
    from .trim import FRAME, silent_frames, voiced_frames

    notes = warnings(
        segments,
        voiced_frames(audio_data, args.trim_db),
        frame=FRAME,
        min_duration=args.min_duration,
        silent=silent_frames(audio_data),
    )

    if notes:
        print("\nThis draft has signs of a lost alignment:")
        for note in notes:
            print(f"  - {note}")
        if args.lyrics is None:
            hint = "Aligning to a lyrics file is far more reliable"
        elif args.quick:
            hint = "Re-running without --quick repairs some of these"
        elif args.second_model is None:
            other = "large-v2" if args.model == "large-v3" else "large-v3"
            hint = f"Re-running with --second-model {other} repairs some of these"
        else:
            hint = "These regions need placing by hand in player_editor"

        print(f"  {hint}; see docs/how-it-works.md")

    return notes


def write_debug(output, audio_data, args, stages, notes, transcript, failed,
                matched=(), lines=None):
    """Write the HTML timeline, and the transcript, beside the SRT."""
    from whisper.audio import SAMPLE_RATE

    from . import debug_view
    from .anchor import heard_words, match_words
    from .trim import FRAME, voiced_frames

    path = output.with_suffix(".debug.html")
    heard, words, pairs = None, (), ()

    if transcript:
        heard, words = transcript[0], heard_words(transcript[1])
        text = output.with_suffix(".transcript.txt")
        text.write_text(
            "".join(
                f"{start:8.2f}  {end:8.2f}  {said.strip()}\n"
                for start, end, said in heard
            ),
            encoding="utf-8",
        )
        print(f"Wrote what the model heard to {text}")

        if lines:
            pairs = match_words(lines, words)

    debug_view.write(
        path,
        output.stem,
        len(audio_data) / SAMPLE_RATE,
        voiced_frames(audio_data, args.trim_db),
        FRAME,
        stages,
        notes,
        heard,
        failed,
        matched,
        lines,
        pairs,
        words,
    )

    print(f"Wrote the stage timeline to {path}")


if __name__ == "__main__":
    main()
