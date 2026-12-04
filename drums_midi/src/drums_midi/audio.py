"""Reading and writing audio. Songs are decoded by ffmpeg, as demucs does, so
times in the song and in its stems agree."""

import subprocess

import numpy as np
import soundfile as sf

SR = 44100


def decode(path, sr=SR):
    """The whole song as float32 samples x channels, channels as in the file."""
    channels = int(subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=channels",
         "-of", "csv=p=0", str(path)],
        check=True, capture_output=True, text=True,
    ).stdout.strip())
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-map", "0:a:0", "-f", "f32le",
         "-ac", str(channels), "-ar", str(sr), "-"],
        check=True,
        capture_output=True,
    ).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, channels)


def read_mono(path):
    audio, sr = sf.read(path, dtype="float32", always_2d=True)
    return audio.mean(axis=1), sr


def write_mp3(path, audio, sr=SR):
    """audio: samples x channels. Turned down only if it would clip."""
    audio = np.ascontiguousarray(audio, dtype=np.float32)
    peak = float(np.abs(audio).max()) if audio.size else 0.0
    if peak > 0.98:
        audio = audio * np.float32(0.98 / peak)
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(sr), "-ac", str(audio.shape[1]),
         "-i", "-", "-codec:a", "libmp3lame", "-q:a", "2", str(path)],
        input=audio.tobytes(),
        check=True,
    )
