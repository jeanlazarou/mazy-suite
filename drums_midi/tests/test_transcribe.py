import numpy as np

from drums_midi.transcribe import CLASSES, load_model, velocities

SR = 44100


def test_model_loads_tensors_only_with_every_weight():
    # strict=True inside: the pinned ADTOF weights must match the model exactly
    model = load_model()
    assert sum(p.numel() for p in model.parameters()) > 0


def test_velocity_follows_loudness():
    y = np.zeros(3 * SR, dtype=np.float32)
    times = [0.5, 1.0, 1.5, 2.0]
    amps = [0.1, 0.3, 0.6, 1.0]
    t = np.arange(int(0.05 * SR)) / SR
    for at, amp in zip(times, amps):
        i = int(at * SR)
        y[i:i + len(t)] += amp * np.sin(2 * np.pi * 60 * t) * np.exp(-t / 0.02)
    hits = {c: np.array([]) for c in CLASSES}
    hits["kick"] = np.array(times)

    v = velocities(y, SR, hits)

    assert list(v["kick"]) == sorted(v["kick"]) and len(set(v["kick"])) == 4
    assert 40 <= v["kick"][-1] - v["kick"][0] <= 60  # 20 dB apart, 2.5 steps per dB
    assert len(v["snare"]) == 0
