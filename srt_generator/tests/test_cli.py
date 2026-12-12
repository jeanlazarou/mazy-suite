import numpy as np
import pytest

from srt_generator import align, cli

RATE = 16000


def stem():
    """10 s of digital silence with singing from 2 s to 4 s."""
    audio = np.zeros(10 * RATE, dtype=np.float32)
    t = np.arange(2 * RATE) / RATE
    audio[2 * RATE : 4 * RATE] = 0.5 * np.sin(2 * np.pi * 220 * t)
    return audio


def run(tmp_path, monkeypatch, drafts, *flags, heard=(),
        lines=("first line", "second line")):
    """Run the CLI with a fake aligner returning drafts[model], and a fake
    transcriber hearing `heard`; returns (srt text, models transcribed)."""
    audio = tmp_path / "song.wav"
    audio.write_bytes(b"")
    lyrics = tmp_path / "song.txt"
    lyrics.write_text("".join(f"{line}\n" for line in lines), encoding="utf-8")
    output = tmp_path / "song.srt"
    transcribed = []

    def transcribe(audio, model, device, language):
        transcribed.append(model)
        words = [
            (start + k * (end - start) / len(text.split()), end, f" {word}")
            for start, end, text in heard
            for k, word in enumerate(text.split())
        ]
        return list(heard), words

    monkeypatch.setattr(align, "load_audio", lambda path: stem())
    monkeypatch.setattr(
        align,
        "align_lyrics",
        lambda audio, lines, model, device, language: [
            (start, end, line) for (start, end), line in zip(drafts[model], lines)
        ],
    )
    monkeypatch.setattr(align, "transcribe", transcribe)

    cli.main([str(audio), str(lyrics), "-o", str(output), "--no-trim", *flags])

    return output.read_text(encoding="utf-8"), transcribed


ON_VOICE = [(2.0, 2.8), (3.0, 3.8)]
IN_SILENCE = [(6.0, 7.0), (8.0, 9.0)]
HEARD_ON_VOICE = [(2.0, 2.8, "first line"), (3.0, 3.8, "second line")]


def test_second_model_draft_is_kept_when_fewer_regions_sit_in_silence(
    tmp_path, monkeypatch
):
    srt, _ = run(
        tmp_path, monkeypatch,
        {"large-v2": IN_SILENCE, "trained.pt": ON_VOICE},
        "--second-model", "trained.pt",
    )

    assert "00:00:02,000 --> 00:00:02,800" in srt


def test_first_model_draft_is_kept_when_it_is_better(tmp_path, monkeypatch):
    srt, _ = run(
        tmp_path, monkeypatch,
        {"large-v2": ON_VOICE, "trained.pt": IN_SILENCE},
        "--second-model", "trained.pt",
    )

    assert "00:00:02,000 --> 00:00:02,800" in srt


def test_a_tie_keeps_the_first_model_draft(tmp_path, monkeypatch):
    first = [(2.0, 2.5), (6.0, 7.0)]
    second = [(3.0, 3.5), (8.0, 9.0)]

    srt, _ = run(
        tmp_path, monkeypatch,
        {"large-v2": first, "trained.pt": second},
        "--second-model", "trained.pt",
    )

    assert "00:00:02,000 --> 00:00:02,500" in srt


def test_the_second_model_gives_the_lines_it_places_better(
    tmp_path, monkeypatch, capsys
):
    # one region in silence each, so the first model's draft is kept: its
    # line one is on the singing, and the second model's line three is
    srt, _ = run(
        tmp_path, monkeypatch,
        {"large-v2": [(2.0, 2.4), (2.6, 3.0), (8.0, 8.4)],
         "trained.pt": [(0.2, 0.6), (2.6, 3.0), (3.2, 3.6)]},
        "--second-model", "trained.pt",
        lines=("line one", "line two", "line three"),
    )

    assert "00:00:02,000 --> 00:00:02,400" in srt
    assert "00:00:03,200 --> 00:00:03,600" in srt
    assert "took 1 line from the trained.pt one" in capsys.readouterr().out


def test_without_second_model_only_one_model_runs(tmp_path, monkeypatch):
    srt, transcribed = run(tmp_path, monkeypatch, {"large-v2": IN_SILENCE})

    assert "00:00:06,000 --> 00:00:07,000" in srt
    assert transcribed == ["large-v2"]


def test_second_model_needs_a_lyrics_file(tmp_path):
    audio = tmp_path / "song.wav"
    audio.write_bytes(b"")

    with pytest.raises(SystemExit, match="needs a lyrics file"):
        cli.main([str(audio), "--second-model", "trained.pt"])


def test_anchoring_moves_a_draft_onto_what_the_transcript_heard(
    tmp_path, monkeypatch
):
    srt, _ = run(
        tmp_path, monkeypatch, {"large-v2": IN_SILENCE}, heard=HEARD_ON_VOICE
    )

    assert "00:00:02,000 -->" in srt


def test_anchoring_merges_in_the_lines_the_other_draft_places_better(
    tmp_path, monkeypatch, capsys
):
    # one region in silence each, so the first pass is kept: its line one is
    # on the singing, and the re-warp's line three is
    srt, _ = run(
        tmp_path, monkeypatch,
        {"large-v2": [(2.0, 2.4), (2.6, 3.0), (8.0, 8.4)]},
        heard=[(0.2, 0.6, "line one"), (2.6, 3.0, "line two"),
               (3.2, 3.6, "line three")],
        lines=("line one", "line two", "line three"),
    )

    assert "00:00:02,000 --> 00:00:02,400" in srt
    assert "00:00:03,200 --> 00:00:03,600" in srt
    assert "took 1 line from the anchored ones" in capsys.readouterr().out


def test_quick_skips_the_transcription(tmp_path, monkeypatch):
    srt, transcribed = run(
        tmp_path, monkeypatch, {"large-v2": IN_SILENCE}, "--quick",
        heard=HEARD_ON_VOICE,
    )

    assert transcribed == []
    assert "00:00:06,000 --> 00:00:07,000" in srt


def test_each_model_is_anchored_with_its_own_transcript(tmp_path, monkeypatch):
    _, transcribed = run(
        tmp_path, monkeypatch,
        {"large-v2": ON_VOICE, "trained.pt": IN_SILENCE},
        "--second-model", "trained.pt",
    )

    assert transcribed == ["large-v2", "trained.pt"]


def test_the_warning_suggests_large_v3_as_the_second_model(
    tmp_path, monkeypatch, capsys
):
    run(tmp_path, monkeypatch, {"large-v2": IN_SILENCE})

    assert "--second-model large-v3" in capsys.readouterr().out


def test_with_large_v3_as_the_model_the_warning_suggests_large_v2(
    tmp_path, monkeypatch, capsys
):
    run(tmp_path, monkeypatch, {"large-v3": IN_SILENCE}, "--model", "large-v3")

    assert "--second-model large-v2" in capsys.readouterr().out
