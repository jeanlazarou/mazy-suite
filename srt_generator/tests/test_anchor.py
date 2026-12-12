from srt_generator.anchor import (
    anchor_segments,
    better_draft,
    control_points,
    count_in_silence,
    heard_words,
    match_words,
    merge_drafts,
    normalise,
    rewarp,
)


def said(start, text, step=0.4):
    """The transcript's words for text, one every step seconds from start."""
    return [
        (start + k * step, start + (k + 1) * step, f" {word}")
        for k, word in enumerate(text.split())
    ]


def test_normalise_strips_punctuation_and_case():
    assert normalise("Don't  TURN, your back!") == "don t turn your back"


def test_heard_words_are_split_as_the_lyrics_are():
    words = [(1.0, 1.3, " Don't"), (1.3, 1.6, " turn!")]

    assert heard_words(words) == [(1.0, "don"), (1.0, "t"), (1.3, "turn")]


def test_match_words_pairs_each_word_in_order():
    lyrics = ["first line", "second line"]
    heard = heard_words(said(0.0, "first line second line"))

    assert match_words(lyrics, heard) == [(0, 0, 0), (0, 1, 1), (1, 0, 2), (1, 1, 3)]


def test_a_line_is_found_inside_a_longer_heard_segment():
    # whisper heard lines 18 and 19 of "Denial of Love" as one segment; the
    # second line starts where its first word was heard, not the segment
    lyrics = ["For all the perfect guys", "That could be lovers for you"]
    words = said(86.2, "For all the perfect guys") + said(88.8, "That could be lovers for you")

    assert control_points(lyrics, words) == [(0, 86.2), (1, 88.8)]


def test_a_line_whose_first_word_was_misheard_is_no_control_point():
    # "Love Attack": "Saved inside you" heard as "Seed inside you"
    lyrics = ["Smoke loader", "Saved inside you"]
    words = said(160.0, "Smoke loader") + said(165.3, "Seed inside you")

    assert control_points(lyrics, words) == [(0, 160.0)]


def test_each_repetition_of_a_line_is_found_in_turn():
    lyrics = ["la la", "go on", "la la"]
    words = said(10.0, "la la") + said(20.0, "go on") + said(30.0, "la la")

    assert control_points(lyrics, words) == [(0, 10.0), (1, 20.0), (2, 30.0)]


def test_control_points_never_go_backwards():
    # timestamps that run backwards would invert the re-warp; such a point
    # is dropped
    lyrics = ["same words", "same words"]
    words = said(50.0, "same words") + said(10.0, "same words")

    points = control_points(lyrics, words)

    assert [t for _, t in points] == sorted(t for _, t in points)


def test_rewarp_without_points_changes_nothing():
    segments = [(1.0, 2.0, "a"), (3.0, 4.0, "b")]

    assert rewarp(segments, []) == segments


def test_rewarp_shifts_when_there_is_one_point():
    segments = [(90.0, 91.0, "a"), (92.0, 93.0, "b")]

    result = rewarp(segments, [(0, 45.0)])

    assert result[0][0] == 45.0
    # spacing is preserved, the whole thing just moves
    assert round(result[1][0] - result[0][0], 6) == 2.0


def test_rewarp_rescales_between_two_points():
    # draft says 10 and 20; transcript says those lines are at 100 and 200
    segments = [(10.0, 11.0, "a"), (15.0, 16.0, "b"), (20.0, 21.0, "c")]

    result = rewarp(segments, [(0, 100.0), (2, 200.0)])

    assert result[0][0] == 100.0
    assert result[2][0] == 200.0
    assert result[1][0] == 150.0


def test_rewarp_spreads_a_collapsed_run():
    # the aligner crammed three lines into 40 ms; the transcript puts the
    # outer two 60 s apart, so the middle one belongs between them
    segments = [(100.0, 100.2, "a"), (100.22, 100.42, "b"), (100.44, 100.64, "c")]

    result = rewarp(segments, [(0, 100.0), (2, 160.0)])

    assert result[0][0] == 100.0
    assert result[2][0] == 160.0
    assert 100.0 < result[1][0] < 160.0


def test_rewarp_keeps_durations():
    segments = [(10.0, 12.5, "a"), (20.0, 21.0, "b")]

    result = rewarp(segments, [(0, 50.0)])

    assert round(result[0][1] - result[0][0], 6) == 2.5
    assert round(result[1][1] - result[1][0], 6) == 1.0


def test_anchor_segments_without_a_transcript_is_a_no_op():
    segments = [(1.0, 2.0, "a")]

    assert anchor_segments(segments, ["a"], []) == (segments, 0)


def test_anchor_segments_reports_how_many_points_it_used():
    segments = [(90.0, 91.0, "a smile"), (92.0, 93.0, "behind a glass door")]
    words = said(44.5, "a smile") + said(45.7, "behind a glass door")

    result, used = anchor_segments(segments, ["a smile", "behind a glass door"], words)

    assert used == 2
    assert round(result[0][0], 2) == 44.5


def voiced_between(total_seconds, spans):
    """Boolean frame array, True inside the given (start, end) spans."""
    import numpy as np

    from srt_generator.trim import FRAME

    frames = np.zeros(int(total_seconds / FRAME), dtype=bool)
    for start, end in spans:
        frames[int(start / FRAME) : int(end / FRAME)] = True

    return frames


def test_count_in_silence_counts_regions_with_no_voice():
    voiced = voiced_between(20, [(1.0, 2.0), (10.0, 11.0)])
    segments = [(1.0, 2.0, "on voice"), (5.0, 6.0, "in silence"),
                (10.2, 10.8, "on voice"), (15.0, 16.0, "in silence")]

    assert count_in_silence(segments, voiced) == 2


def test_better_draft_prefers_fewer_regions_in_silence():
    voiced = voiced_between(20, [(10.0, 12.0)])
    original = [(1.0, 2.0, "a")]          # in silence
    rewarped = [(10.2, 11.0, "a")]        # on the voice

    assert better_draft(original, rewarped, voiced) == (rewarped, "anchored")


def test_better_draft_keeps_the_original_when_anchoring_is_no_better():
    voiced = voiced_between(20, [(10.0, 12.0)])
    original = [(10.2, 11.0, "a")]
    rewarped = [(1.0, 2.0, "a")]          # moved into silence

    assert better_draft(original, rewarped, voiced) == (original, "original")


def test_better_draft_keeps_the_original_on_a_tie():
    # no evidence either way: do not disturb the alignment
    voiced = voiced_between(20, [(10.0, 12.0)])
    original = [(10.2, 11.0, "a")]
    rewarped = [(10.5, 11.2, "a")]

    assert better_draft(original, rewarped, voiced)[1] == "original"


def test_better_draft_keeps_the_original_without_a_voiced_map():
    assert better_draft([(1.0, 2.0, "a")], [(5.0, 6.0, "a")], None)[1] == "original"


def test_merge_leaves_lines_both_drafts_agree_on():
    voiced = voiced_between(20, [(2.0, 3.0)])
    kept = [(2.0, 2.8, "a")]
    other = [(2.5, 3.0, "a")]  # within a second: the same placement

    assert merge_drafts(kept, other, voiced) == (kept, 0)


def test_merge_takes_a_block_the_other_draft_puts_on_the_singing():
    voiced = voiced_between(20, [(2.0, 3.0), (10.0, 13.0)])
    kept = [(2.0, 2.8, "a"), (5.0, 5.5, "b"), (6.0, 6.5, "c"), (12.0, 12.8, "d")]
    other = [(2.0, 2.8, "a"), (10.0, 10.5, "b"), (11.0, 11.5, "c"), (12.0, 12.8, "d")]

    merged, taken = merge_drafts(kept, other, voiced)

    assert taken == 2
    assert merged == [kept[0], other[1], other[2], kept[3]]


def test_merge_keeps_a_block_that_is_no_worse():
    voiced = voiced_between(20, [(2.0, 3.0), (10.0, 11.0)])
    kept = [(2.0, 2.8, "a"), (5.0, 5.5, "b")]       # line b in silence
    other = [(2.0, 2.8, "a"), (8.0, 8.5, "b")]      # line b in silence too

    assert merge_drafts(kept, other, voiced) == (kept, 0)


def test_merge_on_a_tie_takes_the_draft_covering_more_singing():
    voiced = voiced_between(20, [(2.0, 3.0), (10.0, 11.0)])
    kept = [(2.0, 2.8, "a"), (9.0, 10.1, "b")]      # barely touches the singing
    other = [(2.0, 2.8, "a"), (10.1, 10.9, "b")]    # all of it singing

    merged, taken = merge_drafts(kept, other, voiced)

    assert taken == 1
    assert merged[1] == other[1]


def test_merge_sees_a_collapsed_run_as_bad_even_on_the_singing():
    # the other draft has fewer regions in silence, but piles lines b-e at
    # the minimum length, packed end to end: a lost alignment
    voiced = voiced_between(30, [(2.0, 3.0), (10.0, 11.0), (12.0, 13.0), (14.0, 15.0)])
    kept = [(2.0, 2.8, "a"), (5.0, 5.5, "b"), (12.0, 12.5, "c"),
            (14.0, 14.5, "d"), (18.0, 18.5, "e")]
    other = [(2.0, 2.8, "a"), (10.0, 10.2, "b"), (10.22, 10.42, "c"),
             (10.44, 10.64, "d"), (10.66, 10.86, "e")]

    assert merge_drafts(kept, other, voiced) == (kept, 0)


def test_merge_never_changes_the_order_of_the_lines():
    # the other draft puts line b on singing, but before line a
    voiced = voiced_between(20, [(1.0, 1.5), (5.0, 6.0)])
    kept = [(5.0, 5.8, "a"), (9.0, 9.5, "b")]
    other = [(5.0, 5.8, "a"), (1.0, 1.4, "b")]

    assert merge_drafts(kept, other, voiced) == (kept, 0)
