"""Beats and downbeats of the full mix with Beat This!"""

from pathlib import Path

import numpy as np
import torch

CHECKPOINT = "final0"

_trackers = {}


def checkpoint_path():
    """The checkpoint as a local file, in the cache Beat This! itself uses. Given a
    local path, Beat This! loads it tensors only; given a name, it would unpickle
    the download freely."""
    from beat_this.inference import CHECKPOINT_URL

    path = Path(torch.hub.get_dir()) / "checkpoints" / f"beat_this-{CHECKPOINT}.ckpt"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        torch.hub.download_url_to_file(f"{CHECKPOINT_URL}/{CHECKPOINT}.ckpt", str(path))
    return str(path)


def track_beats(mix, sr, device="cpu"):
    """mix: samples x channels. Returns (beat times, downbeat times) in seconds."""
    if device not in _trackers:
        from beat_this.inference import Audio2Beats

        _trackers[device] = Audio2Beats(checkpoint_path=checkpoint_path(), device=device, dbn=False)
    beats, downbeats = _trackers[device](mix, sr)
    return np.asarray(beats, dtype=float), np.asarray(downbeats, dtype=float)
