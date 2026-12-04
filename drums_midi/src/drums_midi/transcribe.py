"""Drum hits from the drums stem: ADTOF finds them in 5 classes, and each hit
gets a velocity from how loud the stem is in that drum's frequency band."""

import librosa
import numpy as np
import torch

FPS = 100  # ADTOF frames per second
CLASSES = ("kick", "snare", "toms", "hihat", "cymbal")  # ADTOF's output order
GM_NOTES = {"kick": 36, "snare": 38, "toms": 47, "hihat": 42, "cymbal": 49}
BANDS_HZ = {"kick": (30, 120), "snare": (180, 1000), "toms": (80, 350),
            "hihat": (7000, 14000), "cymbal": (4000, 12000)}

_model = None


def load_model():
    global _model
    if _model is None:
        from adtof_pytorch import get_default_weights_path
        from adtof_pytorch.model import calculate_n_bins, create_frame_rnn_model

        model = create_frame_rnn_model(calculate_n_bins())
        # the package's own loader unpickles anything; weights_only takes tensors only
        state = torch.load(get_default_weights_path(), map_location="cpu", weights_only=True)
        model.load_state_dict(state.get("model_weights", state), strict=True)
        model.eval()
        _model = model
    return _model


def detect_hits(drums_wav, device="cpu"):
    """Hit times in seconds, per class."""
    from adtof_pytorch.model import load_audio_for_model
    from adtof_pytorch.post_processing import FRAME_RNN_THRESHOLDS, PeakPicker

    model = load_model().to(device)
    with np.errstate(all="ignore"):  # spurious float32 matmul warnings in its filterbank
        x = load_audio_for_model(str(drums_wav))
    with torch.no_grad():
        activations = model(x.to(device))[0].cpu().numpy()
    peaks = PeakPicker(thresholds=FRAME_RNN_THRESHOLDS, fps=FPS).pick(
        activations[None], labels=list(range(len(CLASSES))))[0]
    return {c: np.asarray(peaks[i], dtype=float) for i, c in enumerate(CLASSES)}


def velocities(drums_mono, sr, hits):
    """MIDI velocity per hit: 2.5 steps per dB below the class's loud hits
    (its 95th percentile plays at 120), never under 25."""
    hop = sr // FPS
    spec = np.abs(librosa.stft(drums_mono, n_fft=2048, hop_length=hop))
    freqs = librosa.fft_frequencies(sr=sr, n_fft=2048)
    out = {}
    for cls, times in hits.items():
        if len(times) == 0:
            out[cls] = np.array([], dtype=int)
            continue
        lo, hi = BANDS_HZ[cls]
        db = 20 * np.log10(spec[(freqs >= lo) & (freqs < hi)].sum(axis=0) + 1e-9)
        frames = np.clip(np.round(np.asarray(times) * sr / hop).astype(int), 0, len(db) - 1)
        level = np.array([db[max(0, f - 1):f + 4].max() for f in frames])
        out[cls] = np.clip(np.round(120 + 2.5 * (level - np.percentile(level, 95))), 25, 127).astype(int)
    return out
