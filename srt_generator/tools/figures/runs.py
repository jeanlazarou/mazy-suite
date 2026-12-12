#
# Draw docs/images/runs.svg: the three kinds of run, --quick, default and
# --second-model, with a dot crossing each at the speed of a real run (one
# second of animation stands for SCALE seconds of a run). The times are the
# README's: about 45 s, 2 min and 4 min a song on an M-series CPU.
#
#   uv run python tools/figures/runs.py
#

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from svg import AMBER, INK, MONO, MUTED, PAPER, RULE, SANS, TEAL, Clock, arrow_marker  # noqa: E402

W, H = 928, 452
SCALE = 20.0  # real seconds per second of animation
clock = Clock(loop=15.0)

COLS = {  # x, width
    "align": (160, 108), "heard": (280, 108), "warp": (400, 120),
    "keep": (532, 112), "trim": (656, 92), "merge": (760, 92), "srt": (864, 44),
}
BOX_H = 44
ROWS = {"quick": 92, "default": 212, "second": 334}  # box centre y
CLOCK_Y = 428


def left(col):
    return COLS[col][0]


def right(col):
    return COLS[col][0] + COLS[col][1]


def centre(col):
    return COLS[col][0] + COLS[col][1] / 2


def draw():
    svg = []
    add = svg.append

    def box(col, y, title, sub, fill="#FFFFFF", stroke=RULE, ink=INK):
        bx, bw = COLS[col]
        top = y - BOX_H / 2
        add(f'    <rect x="{bx}" y="{top}" width="{bw}" height="{BOX_H}" fill="{fill}" stroke="{stroke}"/>')
        add(f'    <text x="{bx + bw / 2}" y="{top + 18}" text-anchor="middle" fill="{ink}">{title}</text>')
        if sub:
            add(f'    <text x="{bx + bw / 2}" y="{top + 34}" text-anchor="middle" font-family="{SANS}" '
                f'font-size="11" fill="{MUTED}">{sub}</text>')

    def arrow(x1, y1, x2, y2, dash=False):
        d = ' stroke-dasharray="4 3"' if dash else ""
        add(f'    <line x1="{x1}" y1="{y1}" x2="{x2 - 2}" y2="{y2}" stroke="{MUTED}" stroke-width="1.3"{d} '
            'marker-end="url(#ar)"/>')

    def label(y, name, time):
        add(f'    <text x="24" y="{y - 4}" font-size="13">{name}</text>')
        add(f'    <text x="24" y="{y + 14}" font-family="{SANS}" font-size="12" fill="{MUTED}">{time}</text>')

    def dot(points):
        """A dot through (real seconds, x, y) points, waiting at the end."""
        xs = [(t / SCALE, float(x)) for t, x, _ in points]
        ys = [(t / SCALE, float(y)) for t, _, y in points]
        shown = [(0, 1), (clock.loop - 0.4, 1), (clock.loop - 0.1, 0), (clock.loop, 1)]
        add(f'    <circle r="5" fill="{AMBER}" stroke="#FFFFFF" stroke-width="1.5" cx="{xs[-1][1]}" cy="{ys[-1][1]}">'
            f'<animate attributeName="cx" {clock.timing(xs)}/><animate attributeName="cy" {clock.timing(ys)}/>'
            f'<animate attributeName="opacity" {clock.timing(shown)}/></circle>')

    add(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" '
        'aria-label="The three kinds of run. --quick: alignment, then trim and tidy, about 45 seconds a song. '
        'Default: alignment, a free transcription, matching and re-warp, then the draft with fewer regions in '
        'silence is kept, both drafts are trimmed and tidied, and the kept one takes from the other each block '
        'of lines the other places better, about two minutes. --second-model: two default runs with two '
        'models, then the draft with fewer regions in silence is kept, a tie keeping the --model draft, and '
        'it takes from the other model\'s draft each block of lines that one places better, about four '
        'minutes.">')
    add('  <title>The three kinds of run</title>')
    add(f'  {arrow_marker()}')
    add(f'  <rect x="0" y="0" width="{W}" height="{H}" fill="{PAPER}"/>')
    add(f'  <g font-family="{MONO}" font-size="11" fill="{INK}">')

    for col, text in (("align", "1 alignment"), ("heard", "2 transcript"), ("warp", "3–4 re-warp"),
                      ("keep", "5 keep one"), ("trim", "6 trim"), ("merge", "7 merge"), ("srt", "out")):
        add(f'    <text x="{centre(col)}" y="34" text-anchor="middle" fill="{MUTED}">{text}</text>')

    # --quick
    y = ROWS["quick"]
    label(y, "--quick", "about 45 s a song")
    box("align", y, "alignment", "lyrics forced on")
    arrow(right("align"), y, left("trim"), y, dash=True)
    add(f'    <text x="{(right("align") + left("trim")) / 2}" y="{y - 8}" text-anchor="middle" '
        f'font-family="{SANS}" fill="{MUTED}">no second pass</text>')
    box("trim", y, "trim, tidy", "edges, 5 s cap")
    arrow(right("trim"), y, left("srt"), y)
    box("srt", y, ".srt", "", fill="#E6EAE9")

    # default
    y = ROWS["default"]
    label(y, "default", "about 2 min a song")
    box("align", y, "alignment", "lyrics forced on")
    arrow(right("align"), y, left("heard"), y)
    box("heard", y, "transcription", "free, no lyrics")
    arrow(right("heard"), y, left("warp"), y)
    box("warp", y, "match, re-warp", "onto control points")
    arrow(right("warp"), y, left("keep"), y)
    box("keep", y, "keep one draft", "fewer in silence", fill="#DCEDEE", stroke=TEAL, ink=TEAL)
    arrow(right("keep"), y, left("trim"), y)
    box("trim", y, "trim, tidy", "both drafts")
    arrow(right("trim"), y, left("merge"), y)
    box("merge", y, "merge", "block by block", fill="#DCEDEE", stroke=TEAL, ink=TEAL)
    arrow(right("merge"), y, left("srt"), y)
    box("srt", y, ".srt", "", fill="#E6EAE9")
    top = y - BOX_H / 2  # the first pass goes to the choice too
    add(f'    <path d="M {centre("align")} {top} V {top - 18} H {centre("keep")} V {top - 2}" fill="none" '
        f'stroke="{MUTED}" stroke-width="1.3" marker-end="url(#ar)"/>')
    add(f'    <text x="{centre("heard") + 60}" y="{top - 23}" text-anchor="middle" font-family="{SANS}" '
        f'fill="{MUTED}">the first pass is a candidate too</text>')
    bottom = y + BOX_H / 2  # and the draft not kept goes on to the merge
    add(f'    <path d="M {centre("keep")} {bottom} V {bottom + 18} H {centre("merge")} V {bottom + 2}" fill="none" '
        f'stroke="{MUTED}" stroke-width="1.3" stroke-dasharray="4 3" marker-end="url(#ar)"/>')
    add(f'    <text x="{(centre("keep") + centre("merge")) / 2}" y="{bottom + 34}" text-anchor="middle" '
        f'font-family="{SANS}" fill="{MUTED}">the other draft gives the blocks it places better</text>')

    # --second-model
    y = ROWS["second"]
    label(y, "--second-model", "about 4 min a song")
    bars = [(y - 30, "a default run with --model", "large-v2, the default"),
            (y + 6, "a default run with --second-model", "for example large-v3")]
    for top, title, sub in bars:
        add(f'    <rect x="{left("align")}" y="{top}" width="{right("warp") - left("align")}" height="26" '
            f'fill="#FFFFFF" stroke="{RULE}"/>')
        add(f'    <text x="{left("align") + 10}" y="{top + 17}">{title}</text>')
        add(f'    <text x="{right("warp") - 10}" y="{top + 17}" text-anchor="end" font-family="{SANS}" '
            f'fill="{MUTED}">{sub}</text>')
        arrow(right("warp"), top + 13, left("keep"), y + (-8 if top < y else 8))
    box("keep", y, "keep one draft", "a tie keeps --model", fill="#DCEDEE", stroke=TEAL, ink=TEAL)
    arrow(right("keep"), y, left("merge"), y)
    add(f'    <text x="{centre("trim")}" y="{y - 6}" text-anchor="middle" font-family="{SANS}" font-size="10" '
        f'fill="{MUTED}">already trimmed</text>')
    box("merge", y, "merge", "block by block", fill="#DCEDEE", stroke=TEAL, ink=TEAL)
    arrow(right("merge"), y, left("srt"), y)
    box("srt", y, ".srt", "", fill="#E6EAE9")
    bottom = y + BOX_H / 2  # the other model's draft goes on to the merge
    add(f'    <path d="M {centre("keep")} {bottom} V {bottom + 18} H {centre("merge")} V {bottom + 2}" fill="none" '
        f'stroke="{MUTED}" stroke-width="1.3" stroke-dasharray="4 3" marker-end="url(#ar)"/>')
    add(f'    <text x="{(centre("keep") + centre("merge")) / 2}" y="{bottom + 34}" text-anchor="middle" '
        f'font-family="{SANS}" fill="{MUTED}">the other model gives the blocks it places better</text>')

    # the dots, along the bottom edge of each row, at the speed of a real run
    yq, yd, ys = (ROWS[k] + BOX_H / 2 for k in ("quick", "default", "second"))
    dot([(0, left("align"), yq), (42, right("align"), yq), (43, left("trim"), yq),
         (45, right("trim"), yq), (46, centre("srt"), yq)])
    dot([(0, left("align"), yd), (42, right("align"), yd), (100, right("heard"), yd),
         (102, right("warp"), yd), (104, right("keep"), yd), (106, right("trim"), yd),
         (107, right("merge"), yd), (108, centre("srt"), yd)])
    a, b = ROWS["second"] - 4, ROWS["second"] + 32
    dot([(0, left("align"), a), (115, right("warp"), a), (116, left("align"), b),
         (231, right("warp"), b), (233, right("keep"), ys), (234, right("merge"), ys), (235, centre("srt"), ys)])

    # a clock for the real time the dots stand for
    add(f'    <text x="24" y="{CLOCK_Y + 4}" font-family="{SANS}" font-size="12" fill="{MUTED}">real time</text>')
    x0, x1 = left("align"), right("srt")
    add(f'    <line x1="{x0}" y1="{CLOCK_Y}" x2="{x1}" y2="{CLOCK_Y}" stroke="{RULE}"/>')
    for minute in range(0, 5):
        xm = x0 + (x1 - x0) * minute * 60 / 240
        add(f'    <line x1="{xm:.1f}" y1="{CLOCK_Y - 4}" x2="{xm:.1f}" y2="{CLOCK_Y + 4}" stroke="{RULE}"/>'
            f'<text x="{xm:.1f}" y="{CLOCK_Y - 8}" text-anchor="middle" font-family="{SANS}" font-size="10" '
            f'fill="{MUTED}">{minute} min</text>')
    full = float(x1 - x0)
    hand = [(0, 0.0), (240 / SCALE, full), (clock.loop - 0.2, full), (clock.loop, 0.0)]
    add(f'    <rect x="{x0}" y="{CLOCK_Y - 3}" width="{x1 - x0}" height="6" fill="{AMBER}" fill-opacity="0.5">'
        f'<animate attributeName="width" {clock.timing(hand)}/></rect>')

    add('  </g>')
    add('</svg>')
    return "\n".join(svg) + "\n"


def main(argv=None):
    parser = argparse.ArgumentParser(prog="runs")
    parser.add_argument("-o", "--output", type=Path, default=Path("docs/images/runs.svg"))
    args = parser.parse_args(argv)

    args.output.write_text(draw())
    print(f"wrote {args.output}")


if __name__ == "__main__":
    main()
