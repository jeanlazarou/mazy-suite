from pathlib import Path

import numpy as np
import pytest
import soundfile as sf

import drums_midi.beats
import drums_midi.separate
import drums_midi.transcribe
from drums_midi.cli import COMPARE_SUFFIX, build_parser, collect_songs, describe, process
from drums_midi.grid import Grid, Jump

SR = 44100


def test_folder_gives_its_songs_but_not_our_own_audio(tmp_path):
    names = ["b.wav", "a.mp3", "notes.txt", f"a{COMPARE_SUFFIX}", "a - drums.mid",
             "a - drums.wav", "a - no drums.wav"]
    for name in names:
        (tmp_path / name).write_bytes(b"")

    assert [p.name for p in collect_songs([tmp_path])] == ["a.mp3", "b.wav"]


@pytest.fixture
def fake_models(monkeypatch):
    """The pipeline with stand-ins for demucs, ADTOF and Beat This!"""
    calls = {}

    def separate(song, device, work):
        calls["work"] = Path(work)
        folder = Path(work) / "htdemucs" / Path(song).stem
        folder.mkdir(parents=True)
        noise = 0.1 * np.random.default_rng(0).standard_normal((4 * SR, 2)).astype(np.float32)
        sf.write(folder / "drums.wav", noise, SR)
        sf.write(folder / "no_drums.wav", noise, SR)
        return folder / "drums.wav", folder / "no_drums.wav"

    beats = 0.05 + 0.5 * np.arange(8)
    hits = {"kick": beats[::2], "snare": beats[1::2], "toms": np.array([]),
            "hihat": beats + 0.25, "cymbal": np.array([0.05])}
    monkeypatch.setattr(drums_midi.separate, "separate_drums", separate)
    monkeypatch.setattr(drums_midi.transcribe, "detect_hits", lambda wav, device: hits)
    monkeypatch.setattr(drums_midi.beats, "track_beats", lambda mix, sr, device: (beats, beats[::4]))
    return calls


@pytest.fixture
def song(tmp_path):
    folder = tmp_path / "album"
    folder.mkdir()
    path = folder / "song.wav"
    sf.write(path, np.zeros(4 * SR, dtype=np.float32), SR)
    return path


def test_by_default_only_the_midi_is_left(fake_models, song):
    process(song, None, compare=False, device="cpu")

    assert sorted(p.name for p in song.parent.iterdir()) == ["song - drums.mid", "song.wav"]
    assert not fake_models["work"].exists()


def test_keep_stems_keeps_what_demucs_separated(fake_models, song, tmp_path):
    out = tmp_path / "out"
    process(song, out, compare=False, device="cpu", keep_stems=True)

    assert sorted(p.name for p in out.iterdir()) == ["song - drums.mid", "song - drums.wav",
                                                     "song - no drums.wav"]
    assert not fake_models["work"].exists()


def test_demucs_runs_without_its_random_shift(monkeypatch, tmp_path):
    seen = {}

    def run(cmd, check):
        seen["cmd"] = cmd
        folder = tmp_path / "htdemucs" / "song"
        folder.mkdir(parents=True)
        (folder / "drums.wav").write_bytes(b"")

    monkeypatch.setattr(drums_midi.separate.subprocess, "run", run)
    drums, rest = drums_midi.separate.separate_drums(Path("/music/song.mp3"), "cpu", tmp_path)

    cmd = seen["cmd"]
    assert cmd[cmd.index("--shifts") + 1] == "0"
    assert cmd[cmd.index("-o") + 1] == str(tmp_path)
    assert (drums.name, rest.name) == ("drums.wav", "no_drums.wav")


def test_missing_input_stops_with_a_message(tmp_path):
    with pytest.raises(SystemExit, match="no such file"):
        collect_songs([tmp_path / "nope.mp3"])


def test_defaults():
    args = build_parser().parse_args(["song.mp3"])
    assert args.output_dir is None and not args.compare and not args.keep_stems
    assert args.device == "auto"


def test_describe_names_tempo_jumps_and_odd_bars():
    beats = np.arange(0, 100) * 0.5
    grid = Grid(beats, [0, 4, 8, 13, 17], 4, [(92.0, 180), (92.0, 150)],
                [Jump(at=185.92, length_beats=0.64, written_as=1)], [], 0.0)
    hits = {"kick": [1, 2], "snare": [3], "toms": [], "hihat": [4, 5, 6], "cymbal": []}

    lines = describe(grid, hits)

    assert lines[0] == "92.0 BPM, 4/4, 6 hits: kick 2, snare 1, toms 0, hi-hat 3, cymbals 0"
    assert lines[1] == "the beat jumps at 3:05.9: 0.64 beats to the next one, written as 1 beat at a faster tempo"
    assert lines[2] == "a bar of 5 beats at 0:04.0"


def test_describe_lists_other_tempos_only_when_they_differ():
    beats = np.arange(0, 100) * 0.5
    hits = {c: [] for c in ("kick", "snare", "toms", "hihat", "cymbal")}

    close = Grid(beats, [0, 4], 4, [(120.2, 80), (120.0, 20)], [], [], 0.0)
    apart = Grid(beats, [0, 4], 4, [(120.2, 80), (96.0, 20)], [], [], 0.0)

    assert describe(close, hits)[0].startswith("120.2 BPM, 4/4")
    assert describe(apart, hits)[0].startswith("120.2 BPM (also 96.0), 4/4")
