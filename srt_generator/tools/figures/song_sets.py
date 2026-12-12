#
# Draw docs/images/song-sets.svg: which songs trained the models and which
# measured them, animated run by run. The albums and counts are those of the
# annex of docs/how-it-works.md, "A model trained on the singer".
#
#   uv run python tools/figures/song_sets.py
#

import argparse
import sys
from html import escape
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from svg import AMBER, INK, MONO, MUTED, PAPER, RULE, SANS, TEAL, Clock, arrow_marker  # noqa: E402

W, H = 880, 540
clock = Clock(loop=26.0)

# when each run's albums come in, its label, the bag's size after it, the albums
RUNS = [
    (1.0, "run 1", "26 songs", ["Do U Hear Me", "Unnamed"]),
    (4.0, "run 2 adds", "78 songs",
     ["Of No Return", "Couldn't Make", "Shadow Worlds", "Subway Conversations"]),
    (7.0, "run 3 adds", "109 songs",
     ["Letter 45 · 5 songs", "And in the Meantime", "Office Cleaner"]),
]
TEST = ["Chapter 22", "95%", "Nothing New"]
CHECK = ["Survive", "Confusing Revenge", "Letter 45 · 8 songs"]
SPLIT = "Letter 45"  # the album split between training and the check set

DRAFT_AT, SCORE_AT, OWN_AT = 9.5, 12.0, 15.0

BX, BY, BW, BH = 24, 68, 300, 262  # the training bag
FX, FY, FW = 352, 104, 176  # fine-tuning, and the models below it
MY, MH = 184, 124
HX, HW = 556, 300  # the held-out sets
TY, TH = 68, 112
CY, CH = 204, 140
SX, SY, SW, SH = HX, 372, HW, 64  # scoring
NY = 468  # the albums with no SRT


def text_width(text, size=11):
    return len(text) * size * 0.56


def draw():
    svg = []
    add = svg.append

    def chip(x, y, text, fill="#FFFFFF", stroke=RULE, ink=INK, anim="", dash=False):
        w = text_width(text) + 16
        d = ' stroke-dasharray="3 2" stroke-width="1.4"' if dash else ""
        add(f'    <g>{anim}<rect x="{x:.1f}" y="{y}" width="{w:.1f}" height="20" rx="3" fill="{fill}" '
            f'stroke="{stroke}"{d}/><text x="{x + 8:.1f}" y="{y + 14}" font-size="11" fill="{ink}">'
            f'{escape(text)}</text></g>')

    def chips(x, y, names, max_x):
        """A row of album chips, wrapping at max_x; returns the bottom."""
        cx, cy = x, y
        for name in names:
            w = text_width(name) + 16
            if cx + w > max_x:
                cx, cy = x, cy + 26
            split = name.startswith(SPLIT)
            chip(cx, cy, name, stroke=AMBER if split else RULE, dash=split)
            cx += w + 6
        return cy + 20

    def panel(x, y, w, h, title, sub=None, stroke=RULE):
        add(f'    <rect x="{x}" y="{y}" width="{w}" height="{h}" fill="#FFFFFF" stroke="{stroke}"/>')
        add(f'    <text x="{x + 12}" y="{y + 20}" font-family="{MONO}" font-size="12">{escape(title)}</text>')
        if sub:
            add(f'    <text x="{x + 12}" y="{y + 36}" font-size="11" fill="{MUTED}">{escape(sub)}</text>')

    def arrow(d, anim="", dash=False):
        extra = ' stroke-dasharray="5 3"' if dash else ""
        add(f'    <path d="{d}" fill="none" stroke="{MUTED}" stroke-width="1.3"{extra} '
            f'marker-end="url(#ar)">{anim}</path>')

    def note(x, y, lines, anchor="start", anim=""):
        add(f'    <g>{anim}')
        for k, line in enumerate(lines):
            add(f'      <text x="{x}" y="{y + k * 15}" text-anchor="{anchor}" font-size="11" '
                f'fill="{MUTED}">{escape(line)}</text>')
        add('    </g>')

    add(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" '
        'aria-label="Which songs trained the models and which measured them. The training bag grew in three '
        'runs: 26 songs for singer-v1, 78 for singer-v2, 109 for singer-v3, each a fine-tune of whisper '
        'large-v3. Two sets of songs were never trained on: the test set, 38 songs of Chapter 22, 95% and '
        'Nothing New, on which the keep-one rules were chosen, and the check set, 34 songs of Survive, '
        'Confusing Revenge and 8 songs of Letter 45, on which nothing was chosen. Letter 45 is split: 5 songs '
        'in training, 8 in the check set. Each model, trained or stock, drafts the held-out songs, and the '
        'drafts are compared with the corrected SRTs. About 300 songs on 24 albums have no SRT yet: they are '
        'what the drafts are for.">')
    add('  <title>Which songs measure what</title>')
    add(f'  {arrow_marker()}')
    add(f'  <rect x="0" y="0" width="{W}" height="{H}" fill="{PAPER}"/>')
    add(f'  <g font-family="{SANS}" font-size="12" fill="{INK}">')

    add(f'    <text x="24" y="30" font-family="{MONO}" font-size="13">Which songs measure what</text>')
    add(f'    <text x="24" y="48" font-size="12" fill="{MUTED}">every album here has an SRT corrected by '
        'hand in player_editor, so a draft of it can be scored</text>')

    # the training bag, filled run by run
    panel(BX, BY, BW, BH, "training bag", "cut into windows of 30 s at most")
    y = BY + 56
    for n, (at, label, count, albums) in enumerate(RUNS):
        nxt = RUNS[n + 1][0] if n + 1 < len(RUNS) else None
        add(f'    <text x="{BX + BW - 12}" y="{BY + 20}" text-anchor="end" font-family="{MONO}" font-size="12" '
            f'fill="{AMBER}" opacity="{1 if nxt is None else 0}">{count}'
            f'{clock.appear(at, nxt - clock.fade if nxt else None)}</text>')
        add(f'    <g>{clock.appear(at)}')
        add(f'      <text x="{BX + 12}" y="{y + 14}" font-size="11" fill="{MUTED}">{label}</text>')
        y = chips(BX + 84, y, albums, BX + BW - 8) + 12
        add('    </g>')

    # fine-tuning, and one model per run beside the stock ones
    add(f'    <rect x="{FX}" y="{FY}" width="{FW}" height="50" fill="#FFFFFF" stroke="{RULE}"/>')
    add(f'    <text x="{FX + FW / 2}" y="{FY + 21}" text-anchor="middle" font-family="{MONO}" '
        'font-size="12">fine-tune</text>')
    add(f'    <text x="{FX + FW / 2}" y="{FY + 38}" text-anchor="middle" font-size="11" '
        f'fill="{MUTED}">whisper large-v3, LoRA, GPU</text>')
    arrow(f"M {BX + BW} {FY + 25} H {FX - 2}")

    add(f'    <rect x="{FX}" y="{MY}" width="{FW}" height="{MH}" fill="#FFFFFF" stroke="{RULE}"/>')
    add(f'    <text x="{FX + 12}" y="{MY + 20}" font-family="{MONO}" font-size="12">models</text>')
    add(f'    <text x="{FX + 12}" y="{MY + 38}" font-size="11" fill="{MUTED}">trained</text>')
    add(f'    <text x="{FX + 100}" y="{MY + 38}" font-size="11" fill="{MUTED}">stock</text>')
    arrow(f"M {FX + 45} {FY + 50} V {MY - 2}")
    trained_y = [MY + 46 + n * 24 for n in range(len(RUNS))]
    for n, (at, _, _, _) in enumerate(RUNS):
        chip(FX + 10, trained_y[n] - 2, f"singer-v{n + 1}", fill="#F5E7CE", stroke=AMBER, ink=AMBER,
             anim=clock.appear(at + 1.2))
    chip(FX + 98, trained_y[0] - 2, "large-v3", fill="#E6EAE9")
    chip(FX + 98, trained_y[1] - 2, "large-v2", fill="#E6EAE9")

    # the held-out songs
    add(f'    <text x="{HX}" y="{TY - 6}" font-size="11" fill="{TEAL}">never trained on</text>')
    panel(HX, TY, HW, TH, "test set · 38 songs", "the keep-one rules were chosen looking at these",
          stroke=TEAL)
    chips(HX + 12, TY + 50, TEST, HX + HW - 8)
    note(HX + 12, TY + 96, ["measured before any training"])
    panel(HX, CY, HW, CH, "check set · 34 songs", "nothing was chosen on these", stroke=TEAL)
    chips(HX + 12, CY + 50, CHECK, HX + HW - 8)
    note(HX + 12, CY + 122, ["timed by hand for this, from 2026-11-20"])

    # every model drafts them: arrows, and dots travelling along them
    paths = [
        f"M {FX + FW} {MY + 50} C {FX + FW + 18} {MY + 50}, {HX - 22} {TY + TH / 2}, {HX - 2} {TY + TH / 2}",
        f"M {FX + FW} {MY + 74} C {FX + FW + 18} {MY + 74}, {HX - 22} {CY + CH / 2}, {HX - 2} {CY + CH / 2}",
    ]
    for path in paths:
        arrow(path, anim=clock.appear(DRAFT_AT))
        for j in range(3):
            start = DRAFT_AT + 0.3 + j * 0.45
            shown = [(0, 0), (start, 0), (start + 0.1, 1), (start + 1.0, 1), (start + 1.2, 0)]
            add(f'    <circle r="4" fill="{AMBER}" opacity="0">'
                f'<animateMotion dur="{clock.loop}s" repeatCount="indefinite" path="{path}" '
                f'keyPoints="0;0;1;1" keyTimes="0;{start / clock.loop:.4f};{(start + 1.0) / clock.loop:.4f};1" '
                f'calcMode="linear"/><animate attributeName="opacity" {clock.timing(shown)}/></circle>')
    note(FX + FW / 2, MY + MH + 18, ["each model drafts", "the held-out songs"], anchor="middle",
         anim=clock.appear(DRAFT_AT))

    # each draft scored against its corrected SRT
    add(f'    <g>{clock.appear(SCORE_AT)}')
    add(f'      <rect x="{SX}" y="{SY}" width="{SW}" height="{SH}" fill="#DCEDEE" stroke="{TEAL}"/>')
    add(f'      <text x="{SX + 12}" y="{SY + 22}" font-family="{MONO}" font-size="12" fill="{TEAL}">'
        'each draft against its corrected SRT</text>')
    add(f'      <text x="{SX + 12}" y="{SY + 41}" font-size="11" fill="{MUTED}">per line: already right, '
        'a nudge, a drag, re-placed:</text>')
    add(f'      <text x="{SX + 12}" y="{SY + 56}" font-size="11" fill="{MUTED}">the counts in the tables '
        'of these docs</text>')
    add('    </g>')
    arrow(f"M {HX + HW / 2} {CY + CH} V {SY - 2}", anim=clock.appear(SCORE_AT))

    # the last check, on the songs singer-v3 was trained on
    add(f'    <g>{clock.appear(OWN_AT)}')
    arrow(f"M {FX + 10} {trained_y[2] + 8} C {FX - 10} {trained_y[2] + 8}, {BX + BW + 12} {BY + BH - 30}, "
          f"{BX + BW + 2} {BY + BH - 30}", dash=True)
    add('    </g>')
    note(BX, BY + BH + 24, ["a last check: singer-v3 drafted 26 of its own training",
                            "songs, and did no better on them than large-v3"], anim=clock.appear(OWN_AT))
    note(BX, BY + BH + 72, ["dashed amber: Letter 45 is split, 5 songs trained on,",
                            "8 in the check set; no song is in both"])

    # the albums with no SRT
    add(f'    <rect x="24" y="{NY}" width="{W - 48}" height="48" fill="#E6EAE9" stroke="{RULE}" '
        'stroke-dasharray="4 3"/>')
    add(f'    <text x="36" y="{NY + 20}" font-family="{MONO}" font-size="12">no SRT yet · about 24 albums, '
        '300 songs</text>')
    add(f'    <text x="36" y="{NY + 37}" font-size="11" fill="{MUTED}">what the drafts are for; with nothing '
        'to score against, none of them is in any figure</text>')

    add('  </g>')
    add('</svg>')
    return "\n".join(svg) + "\n"


def main(argv=None):
    parser = argparse.ArgumentParser(prog="song_sets")
    parser.add_argument("-o", "--output", type=Path, default=Path("docs/images/song-sets.svg"))
    args = parser.parse_args(argv)

    args.output.write_text(draw())
    print(f"wrote {args.output}")


if __name__ == "__main__":
    main()
