#
# Repair a forced alignment using a free transcription of the same audio.
#
# The two passes fail in different ways, which is what makes combining them
# worth the extra run. Forced alignment knows exactly *what* is sung but is
# bound to place every line somewhere, in order, so once it drifts it cannot
# recover — see docs/how-it-works.md. Free transcription gets the words
# wrong on songs, but it is under no obligation to account for a lyrics
# line, so where it does hear something its timing is independent evidence.
#
# So: pair the lyrics' words with the transcript's words, and where the
# transcript heard the first word of a line, that is a control point to
# re-warp the alignment onto. Between two control points the draft's own
# shape is preserved; it is only stretched or shifted to meet them. A
# stretch of lines the aligner crammed into one second gets spread back over
# the span the transcript says they occupy.
#

import re

AGREE = 1.0  # seconds: two drafts starting a line this close place it alike


def normalise(text):
    """Lowercase, drop punctuation, collapse runs of whitespace."""
    return " ".join(re.sub(r"[^\w\s]", " ", text.lower()).split())


def heard_words(words):
    """The transcript's words as [(start, word)], normalised as the lyrics
    are: "Don't" is heard as "don" and "t", both at the word's start."""
    return [
        (start, token)
        for start, _, word in words
        for token in normalise(word).split()
    ]


def match_words(lyrics_lines, heard):
    """Pair the lyrics' words with the transcript's words, in singing order.

    The pairing is their longest common subsequence: the most words that can
    be paired, in order, with the same spelling. The lyrics lines only say
    which line each word belongs to, so a line is found wherever its words
    are sung, however the transcript grouped them.

    heard is heard_words(...). Returns [(line_index, word_index,
    heard_index)], in order.
    """
    lyric = [
        (i, k, token)
        for i, line in enumerate(lyrics_lines)
        for k, token in enumerate(normalise(line).split())
    ]
    tokens = [token for _, token in heard]
    rows, columns = len(lyric), len(tokens)

    # longest[i][j]: how many words lyric[i:] and tokens[j:] can pair
    longest = [[0] * (columns + 1) for _ in range(rows + 1)]
    for i in range(rows - 1, -1, -1):
        row, below, token = longest[i], longest[i + 1], lyric[i][2]
        for j in range(columns - 1, -1, -1):
            if token == tokens[j]:
                row[j] = below[j + 1] + 1
            else:
                row[j] = max(below[j], row[j + 1])

    pairs = []
    i = j = 0

    while i < rows and j < columns:
        if lyric[i][2] == tokens[j]:
            pairs.append((lyric[i][0], lyric[i][1], j))
            i, j = i + 1, j + 1
        elif longest[i + 1][j] >= longest[i][j + 1]:
            i += 1
        else:
            j += 1

    return pairs


def control_points(lyrics_lines, words):
    """The lines whose first word the transcript heard, at that word's time.

    words are the transcript's (start, end, word). Returns [(lyric_index,
    heard_start)], strictly increasing in both, which is what the re-warp
    below needs to stay monotonic.
    """
    heard = heard_words(words)
    points = []

    for line_index, word_index, heard_index in match_words(lyrics_lines, heard):
        if word_index != 0:
            continue

        start = heard[heard_index][0]

        # keep both axes increasing
        if points and start <= points[-1][1]:
            continue

        points.append((line_index, start))

    return points


def rewarp(segments, points):
    """Re-map segment times so anchored lines land on their heard time.

    Between consecutive control points the draft is rescaled linearly, so
    local spacing the aligner got right is preserved. Where the draft
    collapsed — control points far apart in time but the draft barely
    moving — the rescale spreads those lines back out. Outside the outer
    control points the draft is shifted, not stretched, since there is no
    second point to scale against.
    """
    if not points:
        return segments

    anchored = dict(points)

    def new_start(index):
        if index in anchored:
            return anchored[index]

        before = [p for p in points if p[0] < index]
        after = [p for p in points if p[0] > index]

        if before and after:
            (i0, t0), (i1, t1) = before[-1], after[0]
            f0, f1 = segments[i0][0], segments[i1][0]

            if f1 - f0 > 1e-6:
                return t0 + (segments[index][0] - f0) * (t1 - t0) / (f1 - f0)

            # the draft collapsed across this span: spread evenly
            return t0 + (index - i0) * (t1 - t0) / max(i1 - i0, 1)

        i0, t0 = before[-1] if before else after[0]

        return segments[index][0] + (t0 - segments[i0][0])

    return [
        (new_start(i), new_start(i) + (end - start), text)
        for i, (start, end, text) in enumerate(segments)
    ]


def count_in_silence(segments, voiced):
    """How many regions contain no voiced frame at all.

    The only quality signal available without a corrected file to
    compare against. Across the 15 songs measured so far it flagged 81
    genuinely misplaced regions against 4 false alarms, which is enough
    to choose between two drafts of the same song.
    """
    from .trim import FRAME

    total = len(voiced)

    return sum(
        1
        for start, end, _ in segments
        if not voiced[
            max(int(start / FRAME), 0) : min(int(end / FRAME) + 1, total)
        ].any()
    )


def better_draft(original, rewarped, voiced):
    """Keep the re-warp only when it leaves fewer regions in silence.

    Anchoring is not a reliable improvement on its own — on the corpus
    it repaired some songs dramatically and made others worse. But the
    two drafts can be compared without any ground truth, and picking
    the one with fewer regions sitting in silence gets it right often
    enough to turn a coin flip into a gain.

    Returns (segments, label) where label says which was kept.
    """
    if voiced is None:
        return original, "original"

    if count_in_silence(rewarped, voiced) < count_in_silence(original, voiced):
        return rewarped, "anchored"

    return original, "original"


def merge_drafts(kept, other, voiced, min_duration=0.2, min_gap=0.02,
                 agree=AGREE):
    """Take from the other draft each block of lines it places better.

    Both are finished drafts of the same lyrics, one region per line. Lines
    the two start within `agree` seconds of each other are left alone; each
    run of lines between two such lines is a block, judged as a whole. The
    draft with fewer bad regions in the block wins it, a region being bad
    when it sits in silence or in a collapsed run; on a tie, the draft whose
    regions cover more singing. A block only moves when it fits between its
    neighbours, so the order of the lines never changes.

    Returns (segments, number of lines taken from other).
    """
    from .diagnose import collapsed_runs, regions_in_silence
    from .trim import FRAME

    if voiced is None or len(kept) != len(other):
        return kept, 0

    def bad(draft):
        found = set(regions_in_silence(draft, voiced, FRAME))
        for run in collapsed_runs(draft, min_duration, min_gap):
            found.update(run)
        return found

    def singing(region):
        first = max(int(region[0] / FRAME), 0)
        last = min(int(region[1] / FRAME) + 1, len(voiced))
        return voiced[first:last].mean() if last > first else 0.0

    bad_kept, bad_other = bad(kept), bad(other)
    room = min_duration + min_gap
    merged, taken = list(kept), 0
    i = 0

    while i < len(kept):
        if abs(kept[i][0] - other[i][0]) <= agree:
            i += 1
            continue

        j = i
        while j + 1 < len(kept) and abs(kept[j + 1][0] - other[j + 1][0]) > agree:
            j += 1

        block = range(i, j + 1)
        faults = sum(k in bad_kept for k in block), sum(k in bad_other for k in block)

        if faults[0] == faults[1]:
            # half a region more of singing, so a near tie stays with kept
            better = (sum(singing(other[k]) for k in block)
                      > sum(singing(kept[k]) for k in block) + 0.5)
        else:
            better = faults[1] < faults[0]

        fits = (i == 0 or other[i][0] >= kept[i - 1][0] + room) and (
            j + 1 == len(kept) or other[j][0] <= kept[j + 1][0] - room
        )

        if better and fits:
            merged[i : j + 1] = other[i : j + 1]
            taken += j - i + 1

        i = j + 1

    return merged, taken


def anchor_segments(segments, lyrics_lines, words):
    """Full repair: find control points in the transcript's words, re-warp
    to them.

    Returns (segments, number_of_control_points) so the caller can report
    how much evidence the transcript actually supplied.
    """
    if not words:
        return segments, 0

    points = control_points(lyrics_lines, words)

    return rewarp(segments, points), len(points)
