"""Draws the README's animated figures from a real run of the pipeline on a
song, by default "Against Myself" from the demo album.

    uv run python docs/figures.py                      # separates the song first (~1 min)
    uv run python docs/figures.py song.mp3 --drums "song - drums.wav"

The SVGs animate with CSS only (GitHub shows README images without scripts),
follow the viewer's light or dark scheme, and show their last frame, still,
to viewers who ask for reduced motion.
"""

import argparse
import tempfile
from html import escape
from pathlib import Path

import numpy as np

from drums_midi.audio import SR, decode, read_mono
from drums_midi.beats import track_beats
from drums_midi.grid import TOL, make_grid
from drums_midi.separate import separate_drums
from drums_midi.transcribe import CLASSES, detect_hits, velocities

HERE = Path(__file__).parent
DEMO = HERE.parents[1] / "examples/music/files/Back to Normal/Against Myself.mp3"
LANE_LABELS = {"kick": "kick", "snare": "snare", "toms": "toms", "hihat": "hi-hat", "cymbal": "cymbals"}
GM = {"kick": 36, "snare": 38, "toms": 47, "hihat": 42, "cymbal": 49}

STYLE = """
svg { --bg:#ffffff; --ink:#1f2328; --ink2:#59636e; --grid:#e7e7e7; --axis:#b8bfc6; --wave:#9aa4ae;
      --kick:#257de0; --snare:#f47230; --toms:#00b894; --hihat:#f2a600; --cymbal:#ee7fac;
      --hl:#f47230; --bad:#dc3c3d; }
@media (prefers-color-scheme: dark) {
  svg { --bg:#0d1117; --ink:#e6edf3; --ink2:#9198a1; --grid:#21262d; --axis:#3d444d; --wave:#6e7681;
        --kick:#338ced; --snare:#e76624; --toms:#00a888; --hihat:#d28e05; --cymbal:#e24d8b;
        --hl:#e76624; --bad:#dc3c3d; }
}
@media (prefers-reduced-motion: reduce) { * { animation: none !important; } }
text { font-family: system-ui, -apple-system, "Segoe UI", Helvetica, Arial, sans-serif; font-size: 12px; fill: var(--ink); }
.title { font-size: 15px; font-weight: 600; }
.sub { fill: var(--ink2); }
.small { font-size: 11px; fill: var(--ink2); }
.num { font-variant-numeric: tabular-nums; }
"""


class Figure:
    """An SVG drawn as a list of strings, with CSS keyframes that loop every `period` s."""

    def __init__(self, width, height, period, label):
        self.w, self.h, self.period, self.label = width, height, period, label
        self.parts, self.frames = [], {}
        self.fade = period - 1.0  # everything fades out here, then the loop restarts

    def add(self, s):
        self.parts.append(s)

    def anim(self, steps):
        """steps: (seconds, css) pairs -> a class name running them every period."""
        steps = tuple((round(min(max(t, 0.0), self.period), 2), css) for t, css in steps)
        if steps not in self.frames:
            name = f"k{len(self.frames)}"
            body = " ".join(f"{100 * t / self.period:.2f}%{{{css}}}" for t, css in steps)
            self.frames[steps] = (name, f"@keyframes {name}{{{body}}}"
                                        f".{name}{{animation:{name} {self.period}s linear infinite}}")
        return self.frames[steps][0]

    def appear(self, t_on, t_off=None, dur=0.3):
        """Hidden until t_on, shown until t_off (default: the final fade)."""
        t_on = round(t_on / 0.05) * 0.05
        t_off = self.fade if t_off is None else t_off
        return self.anim([(0, "opacity:0"), (t_on, "opacity:0"), (t_on + dur, "opacity:1"),
                          (t_off, "opacity:1"), (t_off + 0.4, "opacity:0"), (self.period, "opacity:0")])

    def svg(self):
        css = STYLE + "\n".join(css for _, css in self.frames.values())
        return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{self.w}" height="{self.h}" '
                f'viewBox="0 0 {self.w} {self.h}" role="img" aria-label="{escape(self.label)}">\n'
                f"<title>{escape(self.label)}</title>\n<style>{css}</style>\n"
                f'<rect x="0.5" y="0.5" width="{self.w - 1}" height="{self.h - 1}" rx="10" '
                f'fill="var(--bg)" stroke="var(--axis)" stroke-opacity="0.5"/>\n'
                + "\n".join(self.parts) + "\n</svg>\n")


def text(x, y, s, cls="", anchor="start", extra=""):
    c = f' class="{cls}"' if cls else ""
    return f'<text x="{x:.1f}" y="{y:.1f}" text-anchor="{anchor}"{c}{extra}>{escape(s)}</text>'


def envelope(signal, sr, t0, t1, columns):
    """Peak level per column between t0 and t1, scaled to 1."""
    seg = np.abs(signal[int(t0 * sr):int(t1 * sr)])
    peaks = np.array([c.max() if len(c) else 0.0 for c in np.array_split(seg, columns)])
    return peaks / (peaks.max() or 1.0)


def wave_path(peaks, x0, width, cy, half):
    xs = x0 + np.arange(len(peaks)) * width / len(peaks)
    top = " ".join(f"L{x:.1f},{cy - p * half:.1f}" for x, p in zip(xs, peaks))
    bottom = " ".join(f"L{x:.1f},{cy + p * half:.1f}" for x, p in zip(xs[::-1], peaks[::-1]))
    return f"M{x0:.1f},{cy:.1f} {top} {bottom} Z"


def clock(t):
    return f"{int(t // 60)}:{t % 60:04.1f}"


def bar_numbers(g):
    """(bar number as a DAW counts it, start time) of every bar, a pickup being bar 1."""
    return [(k + 1, float(g.beats[start])) for k, (start, _) in enumerate(g.bars())]


# ---------------------------------------------------------------- figure 1

def pipeline_figure(d, first_bar=5, n_bars=4):
    g = d["grid"]
    bars = bar_numbers(g)
    shown = [t for n, t in bars if first_bar <= n <= first_bar + n_bars]
    t0, t1 = shown[0], shown[-1]
    X0, X1 = 120, 860
    W = X1 - X0
    x = lambda t: X0 + (t - t0) / (t1 - t0) * W

    f = Figure(880, 450, 16.0, "From the song to drums.mid: demucs separates the drums, ADTOF finds the hits, "
                               "Beat This! finds beats and bars, and the hits are written on that tempo map")
    f.add(text(20, 32, "From the song to drums.mid", "title"))
    f.add(text(860, 32, f"{d['name']}, bars {first_bar}–{first_bar + n_bars - 1} · "
                        f"{t1 - t0:.1f} seconds", "sub", "end"))

    # the steps, along the bottom; each one lit while it works
    steps = [("1  demucs", "separates the drums", 1.0, 3.2), ("2  ADTOF", "finds every hit", 3.2, 7.6),
             ("3  Beat This!", "finds the beats and bars", 7.6, 10.4),
             ("4  drums.mid", "hits written on the tempo map", 10.4, f.fade)]
    for i, (name, what, a, b) in enumerate(steps):
        sx = 20 + i * 212
        lit = f.appear(a, b)
        f.add(f'<g>{text(sx, 404, name, "sub")}{text(sx, 422, what, "small")}</g>')
        f.add(f'<g class="{lit}"><rect x="{sx - 2}" y="390" width="200" height="20" fill="var(--bg)"/>'
              f'{text(sx, 404, name, extra=" font-weight=\"600\"")}'
              f'<rect x="{sx}" y="430" width="196" height="3" rx="1.5" fill="var(--ink)"/></g>')

    # the song
    f.add(f'<g class="{f.appear(0.2)}">{text(20, 82, "song", "sub")}'
          f'<path d="{wave_path(envelope(d["mix"], SR, t0, t1, 370), X0, W, 78, 24)}" fill="var(--wave)"/></g>')

    # demucs: the drums come out of the song
    slide = f.anim([(0, "opacity:0;transform:translateY(-58px)"), (1.0, "opacity:0;transform:translateY(-58px)"),
                    (1.3, "opacity:1;transform:translateY(-58px)"), (2.4, "opacity:1;transform:translateY(0)"),
                    (f.fade, "opacity:1;transform:translateY(0)"), (f.fade + 0.4, "opacity:0"),
                    (f.period, "opacity:0")])
    f.add(f'<g class="{slide}">{text(20, 140, "drums", "sub")}'
          f'<path d="{wave_path(envelope(d["drums"], SR, t0, t1, 370), X0, W, 136, 24)}" fill="var(--ink2)"/></g>')

    lanes = {c: 202 + i * 26 for i, c in enumerate(CLASSES)}
    for c, y in lanes.items():
        f.add(f'<g class="{f.appear(3.0)}">{text(20, y + 4, LANE_LABELS[c], "sub")}'
              f'<line x1="{X0}" x2="{X1}" y1="{y}" y2="{y}" stroke="var(--grid)"/></g>')
        f.add(f'<g class="{f.appear(10.8)}">{text(112, y + 4, str(GM[c]), "small num", "end")}</g>')

    # Beat This!: beats and bar lines sweep in, over the lanes
    top, bottom = 188, 320
    beats = g.beats[(g.beats >= t0 - 1e-6) & (g.beats < t1 - 1e-3)]
    bar_times = np.array(shown)
    sixteenths = np.concatenate([np.linspace(a, b, 5)[1:4] for a, b in zip(beats, np.append(beats[1:], t1))])
    f.add(f'<g class="{f.appear(10.6)}">' + "".join(
        f'<line x1="{x(t):.1f}" x2="{x(t):.1f}" y1="{top}" y2="{bottom}" stroke="var(--grid)" '
        f'stroke-dasharray="2 3"/>' for t in sixteenths) + "</g>")
    for t in beats:
        is_bar = np.min(np.abs(bar_times - t)) < 1e-6
        f.add(f'<line class="{f.appear(7.8 + 1.8 * (x(t) - X0) / W)}" x1="{x(t):.1f}" x2="{x(t):.1f}" '
              f'y1="{top}" y2="{bottom}" stroke="var(--axis)" stroke-width="{1.6 if is_bar else 1}"/>')
    for k, t in enumerate(bar_times[:-1]):
        f.add(f'<g class="{f.appear(7.8 + 1.8 * (x(t) - X0) / W)}">'
              f'{text(x(t) + 4, 182, f"bar {first_bar + k}", "small")}</g>')

    # ADTOF: a playhead runs over the drums and each hit lights up as it passes
    sweep = f.anim([(0, "opacity:0;transform:translateX(0)"), (3.4, "opacity:0;transform:translateX(0)"),
                    (3.5, "opacity:1;transform:translateX(0)"), (7.4, f"opacity:1;transform:translateX({W}px)"),
                    (7.6, f"opacity:0;transform:translateX({W}px)"), (f.period, "opacity:0")])
    f.add(f'<line class="{sweep}" style="opacity:0" x1="{X0}" x2="{X0}" y1="108" y2="{bottom}" '
          f'stroke="var(--ink)" stroke-width="2"/>')
    for c in CLASSES:
        times, vel = d["hits"][c], d["vel"][c]
        keep = (times >= t0) & (times < t1)
        for t, v in zip(times[keep], vel[keep]):
            on = 3.5 + 3.9 * (x(t) - X0) / W
            r = 4 + 2.5 * (v - 25) / 102
            f.add(f'<circle class="{f.appear(on, 10.8)}" style="opacity:0" cx="{x(t):.1f}" cy="{lanes[c]}" '
                  f'r="{r:.1f}" fill="var(--{c})" stroke="var(--bg)" stroke-width="1.5"/>')
            h = 8 + 8 * (v - 25) / 102
            f.add(f'<rect class="{f.appear(10.8)}" x="{x(t) - 1:.1f}" y="{lanes[c] - h / 2:.1f}" '
                  f'width="{max(4.0, x(t + 0.0625) - x(t)):.1f}" height="{h:.1f}" rx="2" fill="var(--{c})" '
                  f'stroke="var(--bg)" stroke-width="1"/>')

    f.add(f'<g class="{f.appear(11.3)}">{text(X0, 350, "drums.mid", extra=" font-weight=\"600\"")}'
          f'{text(X0 + 74, 350, f"tempo {g.main_bpm:.1f} BPM · {g.beats_per_bar}/4 · General MIDI drum notes, "
                               f"size = velocity", "sub")}</g>')
    return f.svg()


# ---------------------------------------------------------------- figure 2

def tempo_figure(d, n_dots=32):
    raw, g = d["beats"], d["grid"]
    X0, X1 = 120, 860
    W = X1 - X0
    f = Figure(880, 520, 28.0,"Beat This! places beats on 20 ms frames; the tool fits one tempo through them. "
                               "A held beat starts a new run, written so the bars stay whole")

    # panel A: intervals on 20 ms frames, one fitted tempo
    f.add(text(20, 32, "One tempo from beats on 20 ms frames", "title"))
    f.add(text(20, 52, "Beat This! places every beat on a 20 ms frame, so the gap between two beats "
                       "reads 480, 500 or 520 ms.", "sub"))
    iv = np.diff(raw[:n_dots + 1]) * 1000
    lo, hi = 460, 540
    y = lambda ms: 180 - (ms - lo) / (hi - lo) * 100
    for ms in (480, 500, 520):
        f.add(f'<line x1="{X0}" x2="{X1}" y1="{y(ms):.1f}" y2="{y(ms):.1f}" stroke="var(--grid)"/>')
        f.add(text(X0 - 10, y(ms) + 4, f"{ms} ms", "small num", "end"))
    step = W / n_dots
    for i, ms in enumerate(iv):
        cx = X0 + (i + 0.5) * step
        f.add(f'<circle class="{f.appear(0.4 + 0.12 * i)}" cx="{cx:.1f}" cy="{y(ms):.1f}" r="5" '
              f'fill="var(--ink2)" stroke="var(--bg)" stroke-width="2"/>')
    f.add(text(X0, 200, f"the first {n_dots} beats of the song, one dot each", "small"))
    bpm, run_beats = g.runs[0]
    p = 60 / bpm
    draw = f.anim([(0, f"stroke-dashoffset:{W}"), (4.6, f"stroke-dashoffset:{W}"), (5.8, "stroke-dashoffset:0"),
                   (f.fade, "stroke-dashoffset:0;opacity:1"), (f.fade + 0.4, "opacity:0"), (f.period, "opacity:0")])
    f.add(f'<line class="{draw}" x1="{X0}" x2="{X1}" y1="{y(p * 1000):.1f}" y2="{y(p * 1000):.1f}" '
          f'stroke="var(--ink)" stroke-width="2" stroke-dasharray="{W}"/>')
    f.add(f'<g class="{f.appear(5.8)}">{text(X1, 200, f"fitted through the {run_beats} beats of "
                                                          f"the first run: {p * 1000:.1f} ms = {60 / p:.1f} BPM",
                                                          extra=" font-weight=\"600\"", anchor="end")}</g>')

    # panel B: the held beat
    jump = d["grid"].jumps[0]
    w0, w1 = jump.at - 2.6, jump.at + 2.7
    x = lambda t: X0 + (t - w0) / (w1 - w0) * W
    f.add(f'<line x1="20" x2="860" y1="232" y2="232" stroke="var(--grid)"/>')
    f.add(text(20, 264, f"A held beat at {clock(jump.at)}", "title"))
    f.add(text(20, 284, "When the beat moves for good, a new run starts. The gap is written as whole beats, "
                        "so the bars stay whole.", "sub"))
    det = raw[(raw > w0) & (raw < w1)]
    ry, gy = 330, 420
    f.add(text(20, ry + 4, "Beat This!", "sub"))
    f.add(text(20, gy + 4, "MIDI grid", "sub"))
    for t in det:
        f.add(f'<line class="{f.appear(8.4 + 2.0 * (x(t) - X0) / W)}" x1="{x(t):.1f}" x2="{x(t):.1f}" '
              f'y1="{ry - 10}" y2="{ry + 10}" stroke="var(--ink2)" stroke-width="2" stroke-linecap="round"/>')
    for a, b in zip(det, det[1:]):
        held = b - a > 0.6
        on = 8.4 + 2.0 * (x(b) - X0) / W
        weight = ' font-weight="600"' if held else ""
        f.add(f'<g class="{f.appear(on)}">{text((x(a) + x(b)) / 2, ry - 16, f"{b - a:.2f}", "small num", "middle", weight)}</g>')
        if held:
            f.add(f'<rect class="{f.appear(10.8)}" x="{x(a) + 3:.1f}" y="{ry + 16}" '
                  f'width="{x(b) - x(a) - 6:.1f}" height="4" rx="2" fill="var(--hl)"/>')
            f.add(f'<g class="{f.appear(10.8)}">{text((x(a) + x(b)) / 2, ry + 36, f"held: {b - a:.2f} s", "small", "middle")}</g>')
    grid_beats = g.beats[(g.beats > w0) & (g.beats < w1)]
    last_before = int(np.argmin(np.abs(g.beats - (jump.at + g.shift))))
    inserted = g.beats[last_before + 1:last_before + jump.written_as]
    for n, t in bar_numbers(g):
        if not w0 < t < w1:
            continue
        f.add(f'<g class="{f.appear(14.0)}"><line x1="{x(t):.1f}" x2="{x(t):.1f}" y1="{ry + 46}" '
              f'y2="{gy + 22}" stroke="var(--axis)" stroke-width="1.6"/>'
              f'{text(x(t) + 4, gy + 34, f"bar {n}", "small")}</g>')
    for t in grid_beats:
        new = any(abs(t - s) < 1e-6 for s in inserted)
        on = 12.0 if new else 11.6
        style = ('fill="var(--bg)" stroke="var(--hl)" stroke-width="2.5"' if new
                 else 'fill="var(--ink)" stroke="var(--bg)" stroke-width="2"')
        f.add(f'<circle class="{f.appear(on)}" cx="{x(t):.1f}" cy="{gy}" r="5.5" {style}/>')
    f.add(f'<g class="{f.appear(12.4)}">{text(X0, 486, f"On the two fitted lines the gap is "
                                                           f"{jump.length_beats:.2f} beats: written as "
                                                           f"{jump.written_as} shorter beats (ringed), the "
                                                           f"downbeats stay {g.beats_per_bar} beats apart.", "sub")}</g>')
    f.add(f'<g class="{f.appear(14.0)}">{text(X0, 504, "In a DAW that imports the tempo map, the bar lines "
                                                         "fall where the song’s bars start, before and after.", "sub")}</g>')
    return f.svg()


# ---------------------------------------------------------------- figure 3

def bars_figure(d, seconds=10.5):
    g, raw, downs = d["grid"], d["beats"], d["downbeats"]
    X0, X1 = 120, 860
    W = X1 - X0
    x = lambda t: X0 + t / seconds * W
    f = Figure(880, 290, 20.0,"Beat This! marks downbeats; bar lines follow them, and a single stray "
                               "downbeat is ignored")
    f.add(text(20, 32, "Bars follow the downbeats", "title"))
    f.add(text(20, 52, "Beat This! marks the downbeats; a bar line moves only when three of them in a row "
                       "agree on a new place.", "sub"))
    by, dy = 170, 108
    f.add(text(20, dy + 4, "downbeats", "sub"))
    f.add(text(20, by + 4, "beats", "sub"))
    for t in raw[raw < seconds]:
        f.add(f'<line class="{f.appear(0.3 + 2.0 * t / seconds)}" x1="{x(t):.1f}" x2="{x(t):.1f}" '
              f'y1="{by - 7}" y2="{by + 7}" stroke="var(--ink2)" stroke-width="2" stroke-linecap="round"/>')
    starts = g.beats[g.bar_starts]
    for t in downs[downs < seconds]:
        on = 2.6 + 3.0 * t / seconds
        stray = np.min(np.abs(starts - t)) > TOL * 0.5
        tri = f"M{x(t) - 7:.1f},{dy - 7} L{x(t) + 7:.1f},{dy - 7} L{x(t):.1f},{dy + 6} Z"
        if stray:
            f.add(f'<path class="{f.appear(on, 6.4)}" d="{tri}" fill="var(--ink)"/>')
            cross = f"M{x(t) - 6:.1f},{dy - 7} L{x(t) + 6:.1f},{dy + 5} M{x(t) + 6:.1f},{dy - 7} L{x(t) - 6:.1f},{dy + 5}"
            f.add(f'<g class="{f.appear(6.4)}"><path d="{tri}" fill="none" stroke="var(--ink2)" stroke-width="1.5"/>'
                  f'<path d="{cross}" stroke="var(--bad)" stroke-width="2.5" stroke-linecap="round"/>'
                  f'{text(x(t), dy - 16, f"alone at {clock(t)}: ignored", "small", "middle")}</g>')
        else:
            f.add(f'<path class="{f.appear(on)}" d="{tri}" fill="var(--ink)"/>')
    for k, t in enumerate(starts[starts < seconds]):
        f.add(f'<g class="{f.appear(7.2 + 1.6 * t / seconds)}"><line x1="{x(t):.1f}" x2="{x(t):.1f}" '
              f'y1="{dy + 12}" y2="{by + 22}" stroke="var(--axis)" stroke-width="1.6"/>'
              f'{text(x(t) + 4, by + 34, f"bar {k + 1}", "small")}</g>')
    f.add(f'<g class="{f.appear(8.8)}">{text(X0, 250, f"{d["name"]}: {g.beats_per_bar}/4 from start to end. "
                                                     f"A real odd bar (3 or 5 beats) moves the downbeats for good, "
                                                     f"and becomes", "sub")}'
          f'{text(X0, 268, "a time signature change in the MIDI file.", "sub")}</g>')
    return f.svg()


def analyse(song, drums_wav):
    drums, sr = read_mono(drums_wav)
    assert sr == SR
    hits = detect_hits(drums_wav)
    vel = velocities(drums, sr, hits)
    mix = decode(song).mean(axis=1)
    beats, downbeats = track_beats(decode(song), SR)
    grid = make_grid(beats, downbeats, len(drums) / sr, anchors=np.concatenate([hits["kick"], hits["snare"]]))
    return {"name": Path(song).stem, "mix": mix, "drums": drums, "hits": hits, "vel": vel,
            "beats": beats, "downbeats": downbeats, "grid": grid}


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("song", nargs="?", type=Path, default=DEMO)
    parser.add_argument("--drums", type=Path, help="the song's drums stem (from --keep-stems), to skip demucs")
    parser.add_argument("-o", "--output-dir", type=Path, default=HERE)
    args = parser.parse_args()

    with tempfile.TemporaryDirectory() as work:
        drums_wav = args.drums or separate_drums(args.song, "cpu", work)[0]
        d = analyse(args.song, drums_wav)
    for name, svg in (("pipeline", pipeline_figure(d)), ("tempo", tempo_figure(d)), ("bars", bars_figure(d))):
        path = args.output_dir / f"{name}.svg"
        path.write_text(svg)
        print(f"{path}  ({len(svg) // 1024} KB)")


if __name__ == "__main__":
    main()
