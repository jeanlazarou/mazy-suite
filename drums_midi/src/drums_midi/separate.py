import subprocess
import sys
from pathlib import Path

MODEL = "htdemucs"


def separate_drums(audio_path, device, work_dir):
    """Split the song into its drums and the rest with demucs, writing into work_dir.

    Returns the paths of drums.wav and no_drums.wav. --shifts 0 turns off
    demucs's one random time shift, so a song always gives the same stems
    (and the same MIDI).
    """
    audio_path = Path(audio_path)
    print(f"  separating the drums with demucs ({MODEL}, device={device})...")
    subprocess.run(
        [sys.executable, "-m", "demucs", "--two-stems", "drums", "--shifts", "0", "-n", MODEL,
         "-d", device, "-o", str(work_dir), str(audio_path)],
        check=True,
    )

    folder = Path(work_dir) / MODEL / audio_path.stem
    drums, rest = folder / "drums.wav", folder / "no_drums.wav"
    if not drums.exists():
        raise RuntimeError(f"demucs finished but {drums} was not created")
    return drums, rest
