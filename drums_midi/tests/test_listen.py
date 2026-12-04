import numpy as np
import soundfile as sf

from drums_midi.audio import decode
from drums_midi.listen import compare_mix, render, write_compare

SR = 44100
EMPTY = {"kick": [], "snare": [], "toms": [], "hihat": [], "cymbal": []}


def test_render_starts_each_hit_on_its_sample():
    hits = dict(EMPTY, kick=[0.5])
    out = render(hits, dict(EMPTY, kick=[127]), SR, SR)

    start = int(0.5 * SR)
    assert np.all(out[:start] == 0)
    assert np.abs(out[start:start + 100]).max() > 0


def test_compare_left_is_the_original_right_the_midi_at_the_same_loudness():
    rng = np.random.default_rng(0)
    original = (0.2 * rng.standard_normal(2 * SR)).astype(np.float32)
    hits = dict(EMPTY, snare=[0.25, 0.75, 1.25, 1.75])
    mix = compare_mix(original, hits, dict(EMPTY, snare=[100] * 4), SR)

    assert mix.shape == (2 * SR, 2)
    assert np.array_equal(mix[:, 0], original)
    right = mix[:, 1][np.abs(mix[:, 1]) > 1e-4]
    assert abs(np.sqrt(np.mean(right ** 2)) - np.sqrt(np.mean(original ** 2))) < 1e-3


def test_compare_file_is_written(tmp_path):
    original = np.zeros(SR, dtype=np.float32)
    path = tmp_path / "song - compare L original R MIDI.mp3"
    write_compare(path, original, dict(EMPTY, kick=[0.1]), dict(EMPTY, kick=[110]), SR)

    back = decode(path)
    assert abs(len(back) - SR) < 0.05 * SR
    assert np.abs(back[:, 0]).max() < 0.01 < np.abs(back[:, 1]).max()


def test_decode_reads_what_soundfile_wrote(tmp_path):
    tone = (0.5 * np.sin(2 * np.pi * 440 * np.arange(SR) / SR)).astype(np.float32)
    sf.write(tmp_path / "t.wav", tone, SR)

    back = decode(tmp_path / "t.wav")
    assert back.shape == (SR, 1)
    assert np.allclose(back[:, 0], tone, atol=1e-4)
