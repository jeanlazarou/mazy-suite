import argparse
import shutil
import sys
import tempfile
from pathlib import Path

from . import __version__

AUDIO_EXTS = {".mp3", ".wav", ".flac", ".m4a", ".aif", ".aiff", ".ogg"}
MIDI_SUFFIX = " - drums.mid"
COMPARE_SUFFIX = " - compare L original R MIDI.mp3"
DRUMS_WAV_SUFFIX = " - drums.wav"
REST_WAV_SUFFIX = " - no drums.wav"
OUR_AUDIO = (COMPARE_SUFFIX, DRUMS_WAV_SUFFIX, REST_WAV_SUFFIX)  # never taken for songs
LABELS = {"kick": "kick", "snare": "snare", "toms": "toms", "hihat": "hi-hat", "cymbal": "cymbals"}


def build_parser():
    parser = argparse.ArgumentParser(
        prog="drums_midi",
        description=(
            "Turn a song into a MIDI file of its drum part. The file carries a "
            "tempo map and time signatures that follow the song, so its bars "
            "line up with the audio once the DAW imports them."
        ),
    )
    parser.add_argument("inputs", nargs="+", type=Path, metavar="song",
                        help="audio files (mp3, wav, flac, ...) or folders of them")
    parser.add_argument("-o", "--output-dir", type=Path,
                        help="where to write the files (default: next to each song)")
    parser.add_argument("--compare", action="store_true",
                        help=f"also write '<song>{COMPARE_SUFFIX}': the song's own drums in the "
                             "left ear, the MIDI played by a simple kit in the right")
    parser.add_argument("--keep-stems", action="store_true",
                        help=f"also keep what demucs separated: '<song>{DRUMS_WAV_SUFFIX}' and "
                             f"'<song>{REST_WAV_SUFFIX}' (by default they are deleted)")
    parser.add_argument("--device", default="auto", choices=["auto", "cpu", "cuda"],
                        help="compute device; auto means cuda when available, else cpu "
                             "(htdemucs exceeds the MPS limits on Apple Silicon)")
    parser.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    return parser


def collect_songs(inputs):
    songs = []
    for path in inputs:
        if path.is_dir():
            songs += sorted(f for f in path.iterdir()
                            if f.is_file() and f.suffix.lower() in AUDIO_EXTS
                            and not f.name.endswith(OUR_AUDIO))
        elif path.is_file():
            songs.append(path)
        else:
            raise SystemExit(f"drums_midi: no such file or folder: {path}")
    return songs


def clock(seconds):
    return f"{int(seconds // 60)}:{seconds % 60:04.1f}"


def describe(grid, hits):
    """What the terminal says about one song."""
    if grid.fallback:
        tempo = "no steady beat found, written at 120 BPM"
    else:
        main = round(grid.main_bpm, 1)
        others = sorted({round(bpm, 1) for bpm, _ in grid.runs if abs(bpm - main) >= 0.5})
        tempo = f"{main:.1f} BPM" + (f" (also {', '.join(f'{b:.1f}' for b in others)})" if others else "")
    total = sum(len(t) for t in hits.values())
    counts = ", ".join(f"{LABELS[c]} {len(t)}" for c, t in hits.items())
    lines = [f"{tempo}, {grid.beats_per_bar}/4, {total} hits: {counts}"]
    for j in grid.jumps:
        unit = "beat" if j.written_as == 1 else "beats"
        pace = "faster" if j.length_beats < j.written_as else "slower"
        lines.append(f"the beat jumps at {clock(j.at)}: {j.length_beats:.2f} beats to the next one, "
                     f"written as {j.written_as} {unit} at a {pace} tempo")
    for t, n in grid.odd_bars():
        lines.append(f"a bar of {n} beat{'' if n == 1 else 's'} at {clock(t)}")
    return lines


def process(song, output_dir, compare, device, keep_stems=False):
    out_dir = output_dir or song.parent
    out_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="drums_midi-") as work:
        _process(song, out_dir, compare, device, keep_stems, work)


def _process(song, out_dir, compare, device, keep_stems, work):
    import numpy as np

    from .audio import SR, decode, read_mono
    from .beats import track_beats
    from .grid import make_grid
    from .listen import write_compare
    from .midi import TPB, write_drum_midi
    from .separate import separate_drums
    from .transcribe import CLASSES, GM_NOTES, detect_hits, velocities

    drums_wav, rest_wav = separate_drums(song, device, work)
    drums, sr = read_mono(drums_wav)

    print("  finding the drum hits (ADTOF)...")
    hits = detect_hits(drums_wav, device)
    vel = velocities(drums, sr, hits)

    print("  following the beat (Beat This!)...")
    beats, downbeats = track_beats(decode(song, SR), SR, device)
    grid = make_grid(beats, downbeats, len(drums) / sr,
                     anchors=np.concatenate([hits["kick"], hits["snare"]]))

    notes = [(int(tick), GM_NOTES[c], int(v))
             for c in CLASSES for tick, v in zip(grid.ticks(hits[c], TPB), vel[c])]
    midi_path = out_dir / f"{song.stem}{MIDI_SUFFIX}"
    write_drum_midi(midi_path, notes, grid.tempo_events(TPB), grid.meter_events(TPB), f"{song.stem} drums")
    for line in describe(grid, hits):
        print(f"  {line}")
    print(f"  -> {midi_path}")

    if compare:
        compare_path = out_dir / f"{song.stem}{COMPARE_SUFFIX}"
        write_compare(compare_path, drums, hits, vel, sr)
        print(f"  -> {compare_path}")

    if keep_stems:
        for stem, suffix in ((drums_wav, DRUMS_WAV_SUFFIX), (rest_wav, REST_WAV_SUFFIX)):
            kept = out_dir / f"{song.stem}{suffix}"
            shutil.move(stem, kept)
            print(f"  -> {kept}")


def main(argv=None):
    args = build_parser().parse_args(argv)
    if shutil.which("ffmpeg") is None:
        raise SystemExit("drums_midi: ffmpeg is needed (brew install ffmpeg)")
    songs = collect_songs(args.inputs)
    if not songs:
        raise SystemExit("drums_midi: no audio files found")

    device = args.device
    if device == "auto":
        import torch

        device = "cuda" if torch.cuda.is_available() else "cpu"

    failed = []
    for song in songs:
        print(f"\n{song.name}")
        try:
            process(song, args.output_dir, args.compare, device, args.keep_stems)
        except Exception as error:  # one bad song must not stop a folder
            if len(songs) == 1:
                raise
            print(f"  failed: {error}", file=sys.stderr)
            failed.append(song.name)
    if failed:
        print(f"\n{len(failed)} of {len(songs)} songs failed: {', '.join(failed)}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
