#
# Draw docs/images/anchoring-example.svg: one default run on one song, every
# stage on the song's time axis, animated step by step up to the merge of the
# two drafts, each line coloured by how far its start is from the corrected
# SRT.
#
# The stages come from stages.py. The counts in the captions are read from
# them; the sentence that tells what went wrong in the first pass is written
# for "What Remains", and needs rewriting for another song (STORY below).
#
#   uv run python tools/figures/anchoring_example.py tmp/figures/what-remains.json
#   uv run python tools/figures/frame.py docs/images/anchoring-example.svg 20 frame.png
#

import argparse
import json
import sys
from html import escape
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from svg import AMBER, INK, MONO, MUTED, PAPER, RED, RULE, SANS, TEAL, Clock  # noqa: E402

STORY = (
    "After line 9 comes",
    "37 s of music: lines 10–17 are crammed into it, every later line is 40 s early or more.",
)

W, H = 880, 432
X0, X1 = 168, 852
LANE_H = 18
Y = dict(singing=62, aligned=100, heard=140, rewarped=180, final=220, fixed=260)
AXIS = 292
CAPTION = 340
LEGEND = 400
SING, HEARD = "#E2C48E", "#6F8C96"
STEP = 16.0  # seconds each caption stays on screen
clock = Clock(loop=8 * STEP + 0.8)
SLIDE = 5.0  # seconds the regions take to reach their re-warped places


def spans(indexes):
    """'6–7, 12' from [5, 6, 11]: the lines, numbered from 1, as ranges."""
    runs = []
    for i in indexes:
        if runs and i == runs[-1][1] + 1:
            runs[-1][1] = i
        else:
            runs.append([i, i])
    return ", ".join(f"{a + 1}" if a == b else f"{a + 1}–{b + 1}" for a, b in runs)


def lines_(count):
    """'1 line', '2 lines'."""
    return f"{count} line{'' if count == 1 else 's'}"


def voiced_spans(voiced, frame, bridge=0.3):
    spans, start = [], None
    for i, v in enumerate(voiced + [False]):
        if v and start is None:
            start = i
        elif not v and start is not None:
            spans.append([start * frame, i * frame])
            start = None

    merged = []
    for span in spans:
        if merged and span[0] - merged[-1][1] < bridge:
            merged[-1][1] = span[1]
        else:
            merged.append(span)
    return merged


def draw(data):
    duration = len(data["voiced"]) * data["frame"]
    fixed, aligned, rewarped, trimmed, final = (
        data[k] for k in ("fixed", "aligned", "rewarped", "kept_final", "final")
    )
    lines, points = data["lines"], data["points"]
    taken = [i for i, (a, b) in enumerate(zip(trimmed, final)) if a != b]

    def x(t):
        return X0 + (X1 - X0) * min(max(t, 0), duration) / duration

    def off(index, start):
        return abs(start - fixed[index][0])

    def colour(index, start):
        o = off(index, start)
        return TEAL if o <= 1 else AMBER if o <= 5 else RED

    def replaced(segments):
        return sum(off(i, s[0]) > 5 for i, s in enumerate(segments))

    n, matched = len(lines), len(points)
    silent_first, silent_warp = data["silent_aligned"], data["silent_rewarped"]
    warp_kept = data["kept"] == "anchored"
    before, after_trim, after = replaced(aligned), replaced(trimmed), replaced(final)
    unkept = "first pass" if warp_kept else "re-warped draft"
    merge_line = (
        f"Lines {spans(taken)} come from the {unkept}; {lines_(after)} left to re-place."
        if taken else f"No block is placed better by the {unkept}: the kept draft is final."
    )

    steps = [
        (0 * STEP, [f"The singing in the vocal stem (top) and where each of the {n} lines",
               "was placed by hand in player_editor (bottom), the target."]),
        (1 * STEP, [f"1 · Alignment. whisper must place all {n} lines, in order. {STORY[0]}",
               STORY[1]]),
        (2 * STEP, ["2 · Free transcription of the same audio, word by word. It mishears some words,",
               "but it does not have to place every line: where it hears a word, its time counts."]),
        (3 * STEP, ["3 · Matching. Your words are paired with the heard words, in order.",
                f"{matched} of the {n} lines had their first word heard: each is a control point, the time of that word."]),
        (4 * STEP, ["4 · Re-warp. Each matched line moves to its control point; a line",
                "without one is placed in proportion between its two neighbours."]),
        (5 * STEP, ["5 · Keep one draft to start from: the one with fewer regions where nothing is sung.",
                f"First pass {silent_first}, re-warped {silent_warp}, so the "
                f"{'re-warped draft' if warp_kept else 'first pass'} is kept."]),
        (6 * STEP, ["6 · Trim and tidy both drafts: edges pulled in to the singing, 5 s at most a line.",
                f"The kept draft leaves {lines_(after_trim)} to re-place, against {before} after the alignment alone."]),
        (7 * STEP, ["7 · Merge. Each block of lines where the drafts are over 1 s apart goes to the draft with fewer",
                f"regions there in silence or piled up. {merge_line}"]),
    ]
    t_align, t_heard, t_match, t_warp, t_pick, t_trim, t_merge = (s[0] for s in steps[1:])

    svg = []
    add = svg.append

    add(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" '
        f'aria-label="One default run of the song {escape(data["song"])} with {data["model"]}, animated step by step. '
        f'After the alignment, {before} of the {n} lines are more than 5 seconds off. The free transcript is '
        f'paired with the lyrics word by word, and {matched} lines have their first word heard at its real time; '
        f'each becomes a control point; the re-warp moves the lines onto '
        f'them; the re-warped draft has {silent_warp} regions in silence against {silent_first} for the first '
        f'pass; after trimming, {lines_(after_trim)} left to re-place; the merge '
        f'{"takes lines " + spans(taken) + " from the " + unkept if taken else "changes nothing"}, '
        f'and {lines_(after)} left to re-place.">')
    add('  <title>One default run, step by step</title>')
    add(f'  <rect x="0" y="0" width="{W}" height="{H}" fill="{PAPER}"/>')
    add(f'  <clipPath id="time"><rect x="{X0}" y="0" width="{X1 - X0}" height="{H}"/></clipPath>')
    add(f'  <g font-family="{MONO}" font-size="11" fill="{INK}">')
    add(f'    <text x="24" y="30" font-size="13">"{escape(data["song"])}" · one default run with {data["model"]}</text>')

    labels = dict(singing="singing", aligned="1 alignment", heard="2 transcript",
                  rewarped="4 re-warped", final="6–7 final", fixed="corrected SRT")
    for lane, text in labels.items():
        y = Y[lane]
        add(f'    <text x="{X0 - 12}" y="{y + 13}" text-anchor="end" fill="{MUTED}">{text}</text>')
        add(f'    <line x1="{X0}" y1="{y + LANE_H + 3}" x2="{X1}" y2="{y + LANE_H + 3}" stroke="#DCE2E1"/>')

    def group(body, anim="", extra=""):
        add(f'    <g{extra}>{anim}\n{body}\n    </g>')

    def lane(segments, y, colours):
        return "\n".join(
            f'      <rect x="{x(a):.1f}" y="{y}" width="{max(x(b) - x(a), 2):.1f}" height="{LANE_H}" '
            f'fill="{c}" fill-opacity="0.9" stroke="{PAPER}" stroke-width="0.6"/>'
            for (a, b, *_), c in zip(segments, colours))

    group("\n".join(
        f'      <rect x="{x(a):.1f}" y="{Y["singing"] + 2}" width="{max(x(b) - x(a), 1):.1f}" '
        f'height="{LANE_H - 4}" fill="{SING}"/>'
        for a, b in voiced_spans(data["voiced"], data["frame"])))

    # the target, shown throughout
    group("\n".join(
        f'      <rect x="{x(a):.1f}" y="{Y["fixed"]}" width="{max(x(b) - x(a), 2):.1f}" height="{LANE_H}" '
        f'fill="#DCEDEE" stroke="{TEAL}" stroke-width="0.8"/>'
        for a, b, _ in fixed))

    # 1 the alignment, dimmed once the re-warped draft is kept
    dim = 0.35 if warp_kept else 1
    add(f'    <g opacity="{dim}">')
    add(f'      <animate attributeName="opacity" {clock.timing([(0, 0), (t_align, 0), (t_align + clock.fade, 1), (t_pick + 1, 1), (t_pick + 1 + clock.fade, dim), (clock.end, dim), (clock.loop - 0.1, 0)])}/>')
    add(lane(aligned, Y["aligned"], [colour(i, s[0]) for i, s in enumerate(aligned)]))
    add('    </g>')

    # 2 the transcript, word by word: its segments play no part
    group(lane(data["words"], Y["heard"], [HEARD] * len(data["words"])), clock.appear(t_heard))

    # 3 the control points: from each matched line's first-pass start to its heard time
    links = []
    for index, heard_start in points:
        xa, xh = x(aligned[index][0]), x(heard_start)
        links.append(f'      <line x1="{xa:.1f}" y1="{Y["aligned"] + LANE_H}" x2="{xh:.1f}" y2="{Y["heard"]}" '
                     f'stroke="{INK}" stroke-width="0.7" stroke-opacity="0.55"/>')
        links.append(f'      <circle cx="{xh:.1f}" cy="{Y["heard"] + LANE_H / 2}" r="2.6" fill="{INK}"/>')
    group("\n".join(links), clock.appear(t_match, until=t_pick + 1), extra=' opacity="0"')

    # 4 the re-warp: each region slides from its first-pass place to its new one
    t0, t1 = t_warp + 0.6, t_warp + 0.6 + SLIDE
    rects = []
    for i, (a, r) in enumerate(zip(aligned, rewarped)):
        xa, wa = round(x(a[0]), 1), round(max(x(a[1]) - x(a[0]), 2), 1)
        xr, wr = round(x(r[0]), 1), round(max(x(r[1]) - x(r[0]), 2), 1)
        ca, cr = colour(i, a[0]), colour(i, r[0])
        rects.append(
            f'      <rect x="{xr}" y="{Y["rewarped"]}" width="{wr}" height="{LANE_H}" fill="{cr}" '
            f'fill-opacity="0.9" stroke="{PAPER}" stroke-width="0.6">'
            f'<animate attributeName="x" {clock.timing([(0, xa), (t0, xa), (t1, xr)])}/>'
            f'<animate attributeName="width" {clock.timing([(0, wa), (t0, wa), (t1, wr)])}/>'
            f'<animate attributeName="fill" {clock.timing([(0, ca), (t1 - 0.6, ca), (t1, cr)])}/></rect>')
    group("\n".join(rects), clock.appear(t_warp), extra=' clip-path="url(#time)"')

    # 5 the silence counts, and which draft is kept
    add(f'    <g>{clock.appear(t_pick)}')
    add(f'      <text x="{X1}" y="{Y["aligned"] - 5}" text-anchor="end" fill="{TEAL if not warp_kept else RED}">'
        f'{silent_first} regions in silence{"" if warp_kept else " · kept"}</text>')
    add(f'      <text x="{X1}" y="{Y["rewarped"] - 5}" text-anchor="end" fill="{TEAL if warp_kept else RED}">'
        f'{silent_warp} regions in silence{" · kept" if warp_kept else ""}</text>')
    add('    </g>')

    # 6 trimmed, then 7 the lines the merge takes slide from the kept draft's
    # place to the other draft's
    m0, m1 = t_merge + 0.6, t_merge + 2.6
    rects = []
    for i, (k, f) in enumerate(zip(trimmed, final)):
        xk, wk = round(x(k[0]), 1), round(max(x(k[1]) - x(k[0]), 2), 1)
        xf, wf = round(x(f[0]), 1), round(max(x(f[1]) - x(f[0]), 2), 1)
        ck, cf = colour(i, k[0]), colour(i, f[0])
        anim = "" if i not in taken else (
            f'<animate attributeName="x" {clock.timing([(0, xk), (m0, xk), (m1, xf)])}/>'
            f'<animate attributeName="width" {clock.timing([(0, wk), (m0, wk), (m1, wf)])}/>'
            f'<animate attributeName="fill" {clock.timing([(0, ck), (m1 - 0.6, ck), (m1, cf)])}/>')
        rects.append(
            f'      <rect x="{xf}" y="{Y["final"]}" width="{wf}" height="{LANE_H}" fill="{cf}" '
            f'fill-opacity="0.9" stroke="{PAPER}" stroke-width="0.6">{anim}</rect>')
    group("\n".join(rects), clock.appear(t_trim))

    if taken:
        # a bracket under the taken lines, and where they come from
        xa = x(min(final[i][0] for i in taken)) - 3
        xb = x(max(final[i][1] for i in taken)) + 3
        yb = Y["final"] + LANE_H + 3
        add(f'    <g>{clock.appear(t_merge)}')
        add(f'      <path d="M{xa:.1f},{yb - 3} V{yb + 2} H{xb:.1f} V{yb - 3}" fill="none" stroke="{INK}" stroke-width="1.2"/>')
        add(f'      <text x="{xa:.1f}" y="{Y["final"] - 5}" fill="{INK}">lines {spans(taken)} from the {unkept}</text>')
        add('    </g>')

    counts = [(t_trim, t_merge, after_trim), (t_merge, None, after)] if after != after_trim else [(t_trim, None, after)]
    for at, until, count in counts:
        add(f'    <g opacity="{1 if until is None else 0}">{clock.appear(at, until=until)}')
        add(f'      <text x="{X1}" y="{Y["final"] - 5}" text-anchor="end" fill="{INK}">'
            f'{lines_(count)} to re-place, {before} after the alignment</text>')
        add('    </g>')

    # time axis
    add(f'    <line x1="{X0}" y1="{AXIS}" x2="{X1}" y2="{AXIS}" stroke="{RULE}"/>')
    ticks = list(range(0, int(duration) + 1, 30))
    for s in ticks:
        add(f'    <line x1="{x(s):.1f}" y1="{AXIS}" x2="{x(s):.1f}" y2="{AXIS + 5}" stroke="{RULE}"/>'
            f'<text x="{x(s):.1f}" y="{AXIS + 18}" text-anchor="middle" fill="{MUTED}">'
            f'{s}{" s" if s == ticks[-1] else ""}</text>')

    # captions: one per step, each shown until the next begins
    add(f'    <rect x="24" y="{CAPTION - 18}" width="{W - 48}" height="50" fill="#FFFFFF" stroke="{RULE}"/>')
    add(f'    <g font-family="{SANS}" font-size="13">')
    for k, (at, caption) in enumerate(steps):
        last = k == len(steps) - 1
        pairs = [(0, 1 if k == 0 else 0)]
        if k:
            pairs += [(at, 0), (at + clock.fade, 1)]
        if not last:
            leave = steps[k + 1][0] - clock.fade
            pairs += [(leave, 1), (leave + clock.fade, 0)]
        else:
            pairs += [(clock.end, 1), (clock.loop - 0.1, 0)]
        add(f'      <g opacity="{1 if last else 0}"><animate attributeName="opacity" {clock.timing(pairs)}/>')
        for j, text in enumerate(caption):
            add(f'        <text x="40" y="{CAPTION + j * 18}">{escape(text)}</text>')
        add('      </g>')
    add('    </g>')

    # legend
    items = [(SING, "singing"), (TEAL, "within 1 s: right, or a nudge"),
             (AMBER, "1 – 5 s: a drag"), (RED, "over 5 s: re-placed")]
    lx = 24
    for fill, text in items:
        add(f'    <rect x="{lx}" y="{LEGEND - 9}" width="18" height="11" fill="{fill}"/>'
            f'<text x="{lx + 24}" y="{LEGEND}" fill="{MUTED}">{text}</text>')
        lx += 34 + len(text) * 6.7
    add(f'    <text x="24" y="{LEGEND + 20}" fill="{MUTED}">colours: how far each line\'s start is from the corrected SRT</text>')

    add('  </g>')
    add('</svg>')
    return "\n".join(svg) + "\n"


def main(argv=None):
    parser = argparse.ArgumentParser(prog="anchoring_example")
    parser.add_argument("stages", type=Path, help="JSON written by stages.py")
    parser.add_argument("-o", "--output", type=Path,
                        default=Path("docs/images/anchoring-example.svg"))
    args = parser.parse_args(argv)

    args.output.write_text(draw(json.loads(args.stages.read_text())))
    print(f"wrote {args.output}")


if __name__ == "__main__":
    main()
