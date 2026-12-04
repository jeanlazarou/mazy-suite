import mido

TPB = 480  # ticks per beat
DRUM_CHANNEL = 9  # MIDI channel 10, the General MIDI drum channel


def write_drum_midi(path, notes, tempo_events, meter_events, name):
    """A type 1 MIDI file: track 1 holds the tempo map and time signatures,
    track 2 the drums. notes: (tick, note number, velocity)."""
    mid = mido.MidiFile(type=1, ticks_per_beat=TPB)

    conductor = mido.MidiTrack()
    conductor.append(mido.MetaMessage("track_name", name=name, time=0))
    events = [(t, 0, mido.MetaMessage("set_tempo", tempo=int(round(us)))) for t, us in tempo_events]
    events += [(t, 1, mido.MetaMessage("time_signature", numerator=n, denominator=4)) for t, n in meter_events]
    _append_timed(conductor, events)
    mid.tracks.append(conductor)

    drums = mido.MidiTrack()
    drums.append(mido.MetaMessage("track_name", name="Drums", time=0))
    events = []
    for tick, note, velocity in notes:
        events.append((tick, 1, mido.Message("note_on", channel=DRUM_CHANNEL, note=note, velocity=int(velocity))))
        events.append((tick + TPB // 8, 0, mido.Message("note_off", channel=DRUM_CHANNEL, note=note, velocity=0)))
    _append_timed(drums, events)
    mid.tracks.append(drums)

    mid.save(path)


def _append_timed(track, events):
    """events: (absolute tick, order at equal ticks, message) -> delta times."""
    last = 0
    for tick, _, message in sorted(events, key=lambda e: (e[0], e[1])):
        track.append(message.copy(time=tick - last))
        last = tick
