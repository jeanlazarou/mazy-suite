"""The beat grid the MIDI file is written on: beat times from 0 s to past the
end of the song, where the bars start, and the tempo map and time signatures
that describe them.

Beat This! hears the beat well but places it on 20 ms frames, and in busy
fills it sometimes slips onto the off-beat for a few bars. Songs mostly keep a
steady tempo, so the grid is fitted as straight runs through the detected
beats: a slip that comes back on the old phase is ignored, a lasting move (a
cut, a pause, a bar of another length) starts a new run.
"""

from dataclasses import dataclass

import numpy as np

TOL = 0.2  # of a beat
FALLBACK_BEAT = 0.5  # 120 BPM when no steady beat is found


@dataclass
class Jump:
    at: float            # seconds: the last beat before the jump
    length_beats: float  # how long the gap to the next beat really is, in beats
    written_as: int      # how many beats the tempo map spreads it over


@dataclass
class Grid:
    beats: np.ndarray     # beat times in seconds; beats[0] is 0 (the lead-in)
    bar_starts: list      # indices into beats
    beats_per_bar: int
    runs: list            # (bpm, number of beats) of each steady run
    jumps: list           # Jump
    slips: list           # (start, end) seconds of tracker slips that were ignored
    shift: float          # seconds the grid was moved onto the kick and snare
    fallback: bool = False  # no steady beat found: a plain 120 BPM grid

    @property
    def main_bpm(self):
        return max(self.runs, key=lambda r: r[1])[0]

    def ticks(self, times, tpb):
        """MIDI ticks of times in seconds, beat k of the grid being tick k * tpb."""
        times = np.asarray(times, dtype=float)
        index = np.arange(len(self.beats), dtype=float)
        pos = np.interp(times, self.beats, index)
        after = times > self.beats[-1]
        pos[after] = index[-1] + (times[after] - self.beats[-1]) / (self.beats[-1] - self.beats[-2])
        return np.round(pos * tpb).astype(int)

    def tempo_events(self, tpb):
        """(tick, microseconds per beat), only where the tempo changes."""
        events = []
        for i, seconds in enumerate(np.diff(self.beats)):
            us = seconds * 1e6
            if not events or abs(us - events[-1][1]) > 50:
                events.append((i * tpb, us))
        return events

    def bars(self):
        """(first beat index, beats in the bar) of every bar, the pickup included."""
        out = [(0, self.bar_starts[0])] if self.bar_starts[0] > 0 else []
        for a, b in zip(self.bar_starts, self.bar_starts[1:] + [None]):
            n = self.beats_per_bar if b is None else b - a
            while n > 7:  # a missed bar line: write it as bars of the song's meter
                out.append((a, self.beats_per_bar))
                a, n = a + self.beats_per_bar, n - self.beats_per_bar
            out.append((a, n))
        return out

    def meter_events(self, tpb):
        """(tick, beats per bar), only where the bar length changes; all in quarter notes."""
        events = []
        for start, n in self.bars():
            if not events or n != events[-1][1]:
                events.append((start * tpb, n))
        return events

    def odd_bars(self):
        """(seconds, beats) of the bars whose length is not the song's meter, the pickup aside."""
        bars = self.bars()
        if bars and bars[0][1] < self.beats_per_bar:
            bars = bars[1:]  # a short first bar is a pickup
        return [(float(self.beats[s]), n) for s, n in bars if n != self.beats_per_bar]


def make_grid(beats, downbeats, end_time, anchors=()):
    """The grid for a song end_time seconds long. anchors: times of hits that sit
    on the beat or on 8th notes (kick and snare), to put the grid where they land."""
    beats = np.asarray(beats, dtype=float)
    downbeats = np.asarray(downbeats, dtype=float)
    if len(beats) < 4:
        times = np.arange(0.0, end_time + 2 * FALLBACK_BEAT, FALLBACK_BEAT)
        return Grid(times, list(range(0, len(times), 4)), 4, [(60 / FALLBACK_BEAT, len(times))], [], [], 0.0,
                    fallback=True)

    period, runs, slips = steady_runs(beats)
    times, jumps, lines = beat_times(runs, period, end_time)
    shift = drum_shift(times, anchors)
    times[1:] += shift
    per_bar = beats_per_bar(beats, downbeats)
    starts = bar_starts(times, downbeats, per_bar)
    run_info = [(60 / p, len(r)) for (p, _), r in zip(lines, runs)]
    return Grid(times, starts, per_bar, run_info, jumps, slips, shift)


def typical_period(beats):
    """Beat length: the mean over stretches of 8 regular beats, so the 20 ms
    frames Beat This! works on average out."""
    iv = np.diff(beats)
    med = float(np.median(iv))
    spans = [(beats[i + 8] - beats[i]) / 8 for i in range(len(beats) - 8)
             if np.all(np.abs(iv[i:i + 8] - med) < 0.15 * med)]
    return float(np.median(spans)) if spans else med


def fit(run, period):
    """(beat length, time of beat 0) of the straight line through a run."""
    n = np.array([k for k, _ in run], dtype=float)
    t = np.array([s for _, s in run])
    if len(run) >= 8:
        p, a = np.polyfit(n, t, 1)
        return float(p), float(a)
    return period, float(np.mean(t - period * n))


def steady_runs(beats):
    """Split the detected beats into runs on one straight tempo line each, as lists
    of (beat number, time). Beats off the line (extra half-beats) are dropped; 4 off
    the line in a row, at the regular spacing, start a new run.
    Returns (typical beat length, runs, slips)."""
    period = typical_period(beats)
    runs, cur, pending = [], [(0, beats[0])], []
    for t in beats[1:]:
        n_last, t_last = cur[-1]
        k = (t - t_last) / period
        if round(k) >= 1 and abs(k - round(k)) < TOL:
            cur.append((n_last + round(k), t))
            pending = []
            continue
        pending.append(t)
        last4 = pending[-4:]
        if len(last4) == 4 and np.all(np.abs(np.diff(last4) / period - 1) < TOL):
            runs.append(cur)
            cur = list(enumerate(last4))
            pending = []
    runs.append(cur)

    # a run that comes back on the phase of an earlier one, within 16 beats, was
    # the tracker slipping, not the song moving: join the two, drop what lies between
    joined, slips, i = [runs[0]], [], 1
    while i < len(runs):
        before = joined[-1]
        p, a = fit(before, period)
        match = None
        for j in range(i, len(runs)):
            if runs[j][0][1] - before[-1][1] > 16 * period:
                break
            k = (np.array([t for _, t in runs[j][:4]]) - a) / p
            if np.all(np.abs(k - np.round(k)) < TOL):
                match = j
                break
        if match is None:
            joined.append(runs[i])
            i += 1
            continue
        if match > i:
            slips.append((float(runs[i][0][1]), float(runs[match - 1][-1][1])))
        joined[-1] = before + [(int(round((t - a) / p)), t) for _, t in runs[match]]
        i = match + 1
    return period, joined, slips


def beat_times(runs, period, end_time):
    """Grid beat times from 0 s to past end_time: each run on its fitted line, the gap
    between two runs spread over a whole number of beats, a lead-in from 0 s.
    Returns (times, jumps, fitted lines)."""
    lines = [fit(r, period) for r in runs]
    g, jumps = [], []
    for run, (p, a) in zip(runs, lines):
        times = list(a + p * np.arange(run[0][0], run[-1][0] + 1))
        if g:
            while g and times[0] - g[-1] < 0.5 * period:
                g.pop()  # runs that overlap: the later one wins
        if g:
            gap = times[0] - g[-1]
            m = max(1, round(gap / period))
            if abs(gap / period - round(gap / period)) >= TOL:
                jumps.append(Jump(at=float(g[-1]), length_beats=float(gap / period), written_as=m))
            g += list(g[-1] + gap * np.arange(1, m) / m)
        g += times

    p0, p1 = lines[0][0], lines[-1][0]
    head = []
    while g[0] - p0 * (len(head) + 1) > 0.02:
        head.append(g[0] - p0 * (len(head) + 1))
    g = head[::-1] + g
    while g[-1] < end_time + p1:
        g.append(g[-1] + p1)
    if g[0] < 0.5 * p0:
        g[0] = 0.0  # a short head joins the first beat
    else:
        g.insert(0, 0.0)  # a long one is a beat of its own
    return np.array(g), jumps, lines


def drum_shift(times, anchors):
    """Median distance (seconds) from the anchors to the nearest 8th note of the grid."""
    anchors = np.asarray(anchors, dtype=float)
    anchors = anchors[(anchors > times[1]) & (anchors < times[-2])]
    if len(anchors) == 0:
        return 0.0
    pos = np.interp(anchors, times, np.arange(len(times))) * 2
    beat_len = np.interp(anchors, times[:-1], np.diff(times))
    return float(np.median((pos - np.round(pos)) / 2 * beat_len))


def beats_per_bar(beats, downbeats):
    """The most common number of beats between two downbeats (4 if unclear)."""
    if len(downbeats) < 2:
        return 4
    idx = np.searchsorted(beats, downbeats - 1e-3)
    lengths = np.diff(idx)
    lengths = lengths[(lengths >= 2) & (lengths <= 7)]
    return int(np.bincount(lengths).argmax()) if len(lengths) else 4


def bar_starts(times, downbeats, per_bar):
    """Grid indices where bars start. Downbeats far from a grid beat are ignored; the
    bar phase moves only when 3 downbeats in a row agree on a new one (an odd bar)."""
    idx = []
    for t in downbeats:
        i = int(np.argmin(np.abs(times - t)))
        width = times[min(i + 1, len(times) - 1)] - times[max(i - 1, 0)]
        if abs(times[i] - t) < TOL * width / 2:
            idx.append(i)
    if not idx:
        return list(range(0, len(times), per_bar))

    phases = [i % per_bar for i in idx]
    first = phases[:6]
    phase = start_phase = max(set(first), key=first.count)
    moves = []
    for k in range(len(idx) - 2):
        if phases[k] != phase and phases[k] == phases[k + 1] == phases[k + 2]:
            phase = phases[k]
            moves.append(idx[k])

    starts, i = [], start_phase
    while i < len(times):
        if moves and i >= moves[0]:
            i = moves.pop(0)
            if len(starts) > 1 and i - starts[-1] < 2:
                starts.pop()  # a 1-beat bar is more likely a long bar (5/4) than a tiny one
        starts.append(i)
        i += per_bar
    return starts
