import numpy as np
import pytest

from drums_midi.grid import make_grid

P = 60 / 92  # a beat at 92 BPM
TPB = 480


def steady(n, start=0.04, period=P):
    return start + period * np.arange(n)


def test_steady_song_is_one_run_at_its_tempo():
    true = steady(400)
    detected = np.round(true / 0.02) * 0.02  # Beat This! works on 20 ms frames
    g = make_grid(detected, detected[::4], end_time=true[-1] + 1)

    assert g.main_bpm == pytest.approx(92, abs=0.02)
    assert len(g.runs) == 1 and not g.jumps and not g.slips
    assert g.beats[0] == 0
    # the head before the first beat (0.04 s) joins the first beat
    assert np.allclose(g.beats[1:400], true[1:400], atol=0.002)
    assert len(g.tempo_events(TPB)) == 2  # the lead-in, then 92 BPM
    assert g.meter_events(TPB) == [(0, 4)]


def test_off_beat_slip_is_ignored():
    true = steady(300)
    detected = np.concatenate([true[:100], true[100:110] + P / 2, true[111:]])
    g = make_grid(detected, true[::4], end_time=true[-1] + 1)

    assert len(g.slips) == 1 and not g.jumps
    assert np.allclose(g.beats[1:300], true[1:300], atol=1e-3)


def test_extra_half_beats_are_dropped():
    true = steady(300)
    detected = np.sort(np.concatenate([true, true[150:160] + P / 2]))
    g = make_grid(detected, true[::4], end_time=true[-1] + 1)

    assert not g.slips and not g.jumps
    assert np.allclose(g.beats[1:300], true[1:300], atol=1e-3)


def test_lasting_jump_starts_a_new_run():
    a = steady(200)
    b = a[-1] + 0.64 * P + P * np.arange(150)
    beats = np.concatenate([a, b])
    g = make_grid(beats, beats[::4], end_time=b[-1] + 1)

    assert len(g.jumps) == 1
    assert g.jumps[0].length_beats == pytest.approx(0.64, abs=0.01)
    assert g.jumps[0].written_as == 1
    assert g.jumps[0].at == pytest.approx(a[-1], abs=1e-3)
    # every detected beat after the lead-in falls on a whole beat of the MIDI
    ticks = g.ticks(beats[1:], TPB)
    assert np.all(np.abs(ticks - np.round(ticks / TPB) * TPB) <= 1)
    assert g.odd_bars() == []


def test_whole_beat_gap_is_not_a_jump():
    a = steady(100)
    b = a[-1] + 20 * P + P * np.arange(100)  # 19 beats lost by the tracker, then back in phase
    beats = np.concatenate([a, b])
    g = make_grid(beats, beats[::4], end_time=b[-1] + 1)

    assert not g.jumps
    assert len(g.tempo_events(TPB)) == 2


@pytest.mark.parametrize("moved_to, bar_length", [(69, 5), (67, 3)])
def test_odd_bar_when_the_bar_phase_moves(moved_to, bar_length):
    beats = steady(200)
    downbeats = np.concatenate([beats[0:65:4], beats[moved_to::4]])
    g = make_grid(beats, downbeats, end_time=beats[-1] + 1)

    assert g.meter_events(TPB) == [(0, 4), (64 * TPB, bar_length), (moved_to * TPB, 4)]
    assert [n for _, n in g.odd_bars()] == [bar_length]


def test_one_stray_downbeat_changes_nothing():
    beats = steady(200)
    downbeats = np.sort(np.concatenate([beats[::4], beats[66:67]]))
    g = make_grid(beats, downbeats, end_time=beats[-1] + 1)

    assert g.meter_events(TPB) == [(0, 4)]


def test_pickup_bar_before_the_first_downbeat():
    beats = steady(100)
    g = make_grid(beats, beats[2::4], end_time=beats[-1] + 1)

    assert g.meter_events(TPB) == [(0, 2), (2 * TPB, 4)]
    assert g.odd_bars() == []


def test_one_beat_pickup_when_the_bar_phase_settles_at_once():
    beats = steady(100)
    downbeats = np.concatenate([beats[0:1], beats[1::4]])  # one early downbeat, then every 4 from beat 1
    g = make_grid(beats, downbeats, end_time=beats[-1] + 1)

    assert g.meter_events(TPB) == [(0, 1), (TPB, 4)]
    assert g.odd_bars() == []


def test_three_four():
    beats = steady(120)
    g = make_grid(beats, beats[::3], end_time=beats[-1] + 1)

    assert g.beats_per_bar == 3
    assert g.meter_events(TPB) == [(0, 3)]


def test_grid_moves_onto_kick_and_snare():
    beats = steady(300)
    anchors = np.concatenate([beats[10:290], beats[10:290:2] + P / 2]) + 0.008
    g = make_grid(beats, beats[::4], end_time=beats[-1] + 1, anchors=anchors)

    assert g.shift == pytest.approx(0.008, abs=1e-4)
    assert np.allclose(g.beats[1:300], beats[1:300] + 0.008, atol=1e-4)


def test_ticks_after_the_last_grid_beat_keep_the_last_tempo():
    beats = steady(50)
    g = make_grid(beats, beats[::4], end_time=beats[-1])
    late = g.beats[-1] + 2 * P

    assert g.ticks([late], TPB)[0] == (len(g.beats) - 1 + 2) * TPB


def test_no_steady_beat_falls_back_to_120():
    g = make_grid(np.array([1.0, 3.5]), np.array([]), end_time=10.0)

    assert g.fallback
    assert g.main_bpm == 120
    assert g.tempo_events(TPB) == [(0, 500000.0)]
