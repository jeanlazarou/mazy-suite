import numpy as np

from massembler_server.analysis import FLOOR_DB, loudness_curve


def test_loudness_curve_reads_each_hop():
    sr = 1000
    loud, quiet = np.full((2, 500), 1.0), np.full((2, 500), 0.1)
    curve = loudness_curve(np.concatenate([loud, quiet], axis=1), sr, hop_s=0.05)
    assert curve == [0.0] * 10 + [-20.0] * 10


def test_loudness_curve_of_silence_stays_finite():
    assert loudness_curve(np.zeros((2, 100)), 1000, hop_s=0.05) == [FLOOR_DB, FLOOR_DB]


def test_loudness_curve_covers_a_last_partial_hop():
    assert len(loudness_curve(np.ones((1, 120)), 1000, hop_s=0.05)) == 3


def test_loudness_curve_keeps_in_time_when_the_hop_is_not_whole_samples():
    assert len(loudness_curve(np.ones((1, 11025 * 600)), 11025)) == 12000


def test_loudness_curve_of_nothing():
    assert loudness_curve(np.zeros((2, 0)), 1000) == []
