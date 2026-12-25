"""What the models hear in a song: how loud each of its four stems is over
time, and where its beats and bars fall."""

import threading
from pathlib import Path

import numpy as np

STEMS = ("vocals", "drums", "bass", "other")
MODEL = "htdemucs"
HOP_S = 0.05  # one loudness value every 50 ms
FLOOR_DB = -100.0
BEAT_CHECKPOINT = "final0"


def loudness_curve(samples, sr, hop_s=HOP_S):
    """samples: channels x samples. The level of each hop in dBFS, to 0.1 dB."""
    power = np.mean(np.square(samples, dtype=np.float64), axis=0)
    edges = np.round(np.arange(0, len(power) / sr + hop_s, hop_s) * sr).astype(int)
    edges = np.unique(np.minimum(edges, len(power)))
    if len(edges) < 2:
        return []
    means = np.add.reduceat(power, edges[:-1]) / np.diff(edges)
    db = 10 * np.log10(np.maximum(means, 10 ** (FLOOR_DB / 10)))
    return [round(float(v), 1) for v in db]


def pick_device(wanted="auto"):
    import torch

    if wanted != "auto":
        return wanted
    if torch.cuda.is_available():
        return "cuda"
    return "mps" if torch.backends.mps.is_available() else "cpu"


class Analyser:
    """Holds the models, loaded on the first song and kept for the next ones.
    Not for two songs at once: the server takes them in turn."""

    def __init__(self, device="auto"):
        self.device = pick_device(device)
        self._separator = None
        self._beat_tracker = None
        self._loading = threading.Lock()

    def __call__(self, samples, sr, report):
        """samples: samples x channels, float32. report(stage, 0..1) is called
        along the way; whatever it raises stops the analysis."""
        import torch
        from demucs.audio import convert_audio

        report("loading", 0.0)
        separator = self._load_separator()
        rate = separator.samplerate
        mix = convert_audio(torch.from_numpy(samples.T.copy()), sr, rate, separator.audio_channels)

        stems = self._separate(separator, mix, lambda done: report("separating", done))
        report("beats", 0.0)
        beats, downbeats = self._track_beats(mix.numpy().T, rate)
        report("beats", 1.0)
        return {
            "duration": round(len(samples) / sr, 3),
            "hop": HOP_S,
            "stems": {name: loudness_curve(stems[name], rate) for name in STEMS},
            "beats": [round(float(t), 3) for t in beats],
            "downbeats": [round(float(t), 3) for t in downbeats],
        }

    def _load_separator(self):
        with self._loading:
            if self._separator is None:
                from demucs.pretrained import get_model

                self._separator = get_model(MODEL)
                self._separator.eval()
            return self._separator

    def _separate(self, separator, mix, progress):
        """Each stem as channels x samples. No random shift (shifts=0), so a
        song always gives the same answer."""
        import torch
        from demucs.apply import apply_model

        # The model expects a level near 1, as demucs's own command sets it.
        mono = mix.mean(0)
        mean, spread = mono.mean(), mono.std()
        if float(spread) < 1e-6:
            return {name: np.zeros(mix.shape, dtype=np.float32) for name in separator.sources}

        length = mix.shape[-1]

        def on_chunk(info):
            if info.get("state") == "end":
                progress(min(1.0, info["segment_offset"] / length))

        def run(device):
            with torch.no_grad():
                return apply_model(separator, ((mix - mean) / spread)[None], device=device,
                                   shifts=0, split=True, overlap=0.25, callback=on_chunk)[0]

        try:
            out = run(self.device)
        except (RuntimeError, NotImplementedError) as error:
            if self.device == "cpu":
                raise
            print(f"  {self.device} failed ({str(error)[:120]}), going on with the CPU")
            self.device = "cpu"
            self._beat_tracker = None
            out = run("cpu")
        out = (out * spread + mean).cpu().numpy()
        return dict(zip(separator.sources, out))

    def _track_beats(self, mix, sr):
        """mix: samples x channels. Beat This!, as drums_midi uses it."""
        if len(mix) < sr:
            return [], []
        if self._beat_tracker is None:
            from beat_this.inference import Audio2Beats

            self._beat_tracker = Audio2Beats(checkpoint_path=_beat_checkpoint(), device=self.device, dbn=False)
        return self._beat_tracker(mix, sr)


def _beat_checkpoint():
    """The checkpoint as a local file, in the cache Beat This! itself uses. Given a
    local path, Beat This! loads it tensors only; given a name, it would unpickle
    the download freely."""
    import torch
    from beat_this.inference import CHECKPOINT_URL

    path = Path(torch.hub.get_dir()) / "checkpoints" / f"beat_this-{BEAT_CHECKPOINT}.ckpt"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        torch.hub.download_url_to_file(f"{CHECKPOINT_URL}/{BEAT_CHECKPOINT}.ckpt", str(path))
    return str(path)
