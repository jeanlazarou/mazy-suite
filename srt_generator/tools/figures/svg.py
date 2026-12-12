#
# What the figure scripts share: the palette of the figures in docs/images,
# and SMIL timing on one looping clock.
#
# Every animation in a figure runs on the same loop, so timings are written
# in seconds of that loop and turned into keyTimes here. The attributes
# outside the animations hold the last frame, which is what a viewer that
# does not animate shows.
#

PAPER = "#F1F3F2"
INK, MUTED, RULE = "#121A20", "#5A6B73", "#B3BFBE"
TEAL, AMBER, RED = "#136B77", "#A96A06", "#9E3A50"
SANS = "-apple-system, BlinkMacSystemFont, Segoe UI, Helvetica, Arial, sans-serif"
MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"


class Clock:
    def __init__(self, loop, fade=0.5):
        self.loop = loop
        self.fade = fade
        self.end = loop - 0.8  # everything fades out here, then the loop restarts

    def timing(self, pairs):
        """dur, keyTimes and values from (seconds, value) pairs."""
        pairs = sorted(pairs)
        if pairs[0][0] > 0:
            pairs.insert(0, (0, pairs[0][1]))
        if pairs[-1][0] < self.loop:
            pairs.append((self.loop, pairs[-1][1]))

        keys = ";".join(f"{t / self.loop:.4f}" for t, _ in pairs)
        values = ";".join(
            str(round(v, 2)) if isinstance(v, float) else str(v) for _, v in pairs
        )
        return (
            f'dur="{self.loop}s" repeatCount="indefinite" '
            f'keyTimes="{keys}" values="{values}"'
        )

    def appear(self, at, until=None, low=0):
        """An opacity animation: hidden, shown from `at` (until `until`)."""
        pairs = [(0, low), (at, low), (at + self.fade, 1)]
        if until is not None:
            pairs += [(until, 1), (until + self.fade, low)]
        else:
            pairs += [(self.end, 1), (self.loop - 0.1, low)]
        return f'<animate attributeName="opacity" {self.timing(pairs)}/>'


def arrow_marker():
    return (
        '<defs><marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" '
        'markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
        f'<path d="M 0 0 L 10 5 L 0 10 z" fill="{MUTED}"/></marker></defs>'
    )
