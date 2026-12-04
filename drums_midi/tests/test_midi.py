import mido
import numpy as np

from drums_midi.grid import make_grid
from drums_midi.midi import DRUM_CHANNEL, TPB, write_drum_midi

P = 60 / 92


def read_notes(path):
    """(seconds, note, velocity, channel) of every note, through the file's tempo map."""
    mid = mido.MidiFile(path)
    tempos, tick = [], 0
    for msg in mid.tracks[0]:
        tick += msg.time
        if msg.type == "set_tempo":
            tempos.append((tick, msg.tempo))

    def seconds(t):
        s = 0.0
        for i, (t0, us) in enumerate(tempos):
            t1 = tempos[i + 1][0] if i + 1 < len(tempos) else float("inf")
            if t <= t0:
                break
            s += (min(t, t1) - t0) * us / 1e6 / mid.ticks_per_beat
        return s

    notes, tick = [], 0
    for msg in mid.tracks[1]:
        tick += msg.time
        if msg.type == "note_on" and msg.velocity > 0:
            notes.append((seconds(tick), msg.note, msg.velocity, msg.channel))
    return notes


def test_notes_play_at_their_times_through_the_tempo_map(tmp_path):
    # a song with a jump of 0.64 beat after 200 beats and a 5-beat bar at beat 64
    a = 0.04 + P * np.arange(200)
    b = a[-1] + 0.64 * P + P * np.arange(150)
    beats = np.concatenate([a, b])
    downbeats = np.concatenate([beats[0:65:4], beats[69::4]])
    g = make_grid(beats, downbeats, end_time=b[-1] + 1)

    rng = np.random.default_rng(1)
    times = np.sort(rng.uniform(0.0, b[-1], 500))
    notes = [(int(t), 38, 100) for t in g.ticks(times, TPB)]
    path = tmp_path / "song - drums.mid"
    write_drum_midi(path, notes, g.tempo_events(TPB), g.meter_events(TPB), "song drums")

    back = read_notes(path)
    assert len(back) == 500
    assert np.max(np.abs(np.array([s for s, *_ in back]) - times)) < 0.0015
    assert {c for *_, c in back} == {DRUM_CHANNEL}

    mid = mido.MidiFile(path)
    signatures = [m for m in mid.tracks[0] if m.type == "time_signature"]
    assert [(m.numerator, m.denominator) for m in signatures] == [(4, 4), (5, 4), (4, 4)]


def test_note_on_and_off_pairs(tmp_path):
    path = tmp_path / "x.mid"
    write_drum_midi(path, [(0, 36, 90), (0, 42, 70), (240, 38, 110)], [(0, 600000)], [(0, 4)], "x")

    msgs = [m for m in mido.MidiFile(path).tracks[1] if m.type in ("note_on", "note_off")]
    assert sum(m.type == "note_on" for m in msgs) == 3
    assert sum(m.type == "note_off" for m in msgs) == 3
