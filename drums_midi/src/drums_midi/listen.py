"""The --compare file: the song's own drums in the left ear, the MIDI played by a
tiny synthesized kit in the right, so a missed or wrong hit stands out."""

import numpy as np

from .audio import write_mp3


def _kit(sr):
    rng = np.random.default_rng(0)

    def env(n, tau):
        return np.exp(-np.arange(n) / (tau * sr))

    def norm(x, gain):
        return gain * x / np.abs(x).max()

    def noise(n, brightness):
        x = rng.standard_normal(n)
        for _ in range(brightness):
            x = np.diff(x, prepend=0)
        return x

    def sweep(n, f_start, f_end, tau):
        t = np.arange(n) / sr
        return np.sin(2 * np.pi * np.cumsum(f_end + (f_start - f_end) * np.exp(-t / tau)) / sr)

    n = {k: int(s * sr) for k, s in (("kick", .4), ("snare", .25), ("toms", .45), ("hihat", .08), ("cymbal", 1.5))}
    return {
        "kick": norm(sweep(n["kick"], 160, 45, .03) * env(n["kick"], .12) + .3 * noise(n["kick"], 0) * env(n["kick"], .003), 1.0),
        "snare": norm(.5 * sweep(n["snare"], 200, 180, .02) * env(n["snare"], .05)
                      + .5 * norm(noise(n["snare"], 1), 1) * env(n["snare"], .07), .8),
        "toms": norm(sweep(n["toms"], 150, 105, .05) * env(n["toms"], .15), .7),
        "hihat": norm(noise(n["hihat"], 2) * env(n["hihat"], .018), .35),
        "cymbal": norm(noise(n["cymbal"], 2) * env(n["cymbal"], .45), .3),
    }


def render(hits, velocities, length, sr):
    """The hits played by the kit, as a mono signal of `length` samples."""
    kit = _kit(sr)
    out = np.zeros(length + 2 * sr)
    for cls, times in hits.items():
        sound = kit[cls]
        for t, v in zip(times, velocities[cls]):
            i = max(0, int(round(t * sr)))
            out[i:i + len(sound)] += sound * (v / 127) ** 1.6
    return out[:length]


def compare_mix(drums_mono, hits, velocities, sr):
    """Stereo: left the original drums, right the MIDI at the same loudness."""
    synth = render(hits, velocities, len(drums_mono), sr)

    def rms(x):
        x = x[np.abs(x) > 1e-4]
        return float(np.sqrt(np.mean(x ** 2))) if len(x) else 0.0

    if rms(synth) > 0 and rms(drums_mono) > 0:
        synth *= rms(drums_mono) / rms(synth)
    return np.stack([drums_mono, synth], axis=1)


def write_compare(path, drums_mono, hits, velocities, sr):
    write_mp3(path, compare_mix(drums_mono, hits, velocities, sr), sr)
