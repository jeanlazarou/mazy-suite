# How srt_generator drafts lyric timings

A technical note on the pipeline: what each stage does, and why it makes the
choices it does. The [README](../README.md) covers usage and flags; this
document covers the design, how drafts fail, and how the tool repairs them.

The measurements count how far each line of a draft had to be moved; a
*re-placed* line is one more than 5 s out, placed again from scratch. [§
Measuring the real objective](#measuring-the-real-objective) defines the
counts.

- [The problem](#the-problem)
- [Three commitments](#three-commitments)
- [The pipeline](#the-pipeline)
- [Forced alignment](#forced-alignment)
- [The energy gate](#the-energy-gate)
- [The invariant pass](#the-invariant-pass)
- [The consumer contract](#the-consumer-contract)
- [How drafts fail](#how-drafts-fail)
- [Repairing a draft](#repairing-a-draft)
- [Reproducibility](#reproducibility)
- [Limits and open questions](#limits-and-open-questions)
- [Annex: a model trained on the singer](#annex-a-model-trained-on-the-singer)

## The problem

An SRT file for a song is a list of regions: an index, a start time, an end
time, and the line sung between them. Placing them by hand is slow and dull
work — a four-minute song is forty to eighty regions, each one a scrub, a
listen and two edge drags.

The obvious automation is speech-to-text, and on songs it disappoints. Sung
vowels are held and bent, consonants are swallowed, and a model trained on
speech returns a transcript that is roughly right and specifically wrong.
Correcting invented words costs more than typing them.

But the words were never missing. Whoever wants the SRT wrote the song, or has
the sheet in front of them. What they lack is the mapping of those lines onto
the timeline — a much narrower problem, and a much more tractable one.

## Three commitments

**Alignment, not transcription.** The preferred input is the audio *and* a
text file of the lyrics, one line per SRT entry, in singing order, fully
expanded. Given both, the model solves the constrained problem: these exact
tokens occur, in this order, somewhere in this audio; find the boundaries.
Free transcription stays as a fallback when no lyrics exist — the words come
out rough, but the timings are still worth having.

**A draft, not a deliverable.** The output is finished in **player_editor**,
the suite's timing editor. That is a design input, not a disclaimer: the
pipeline is allowed to be approximate about *placement* and is not allowed to
be approximate about *structure*. A region 200 ms late is a keypress to fix. A
file the editor refuses to parse is worth nothing, however good the numbers
inside it are.

**Errors are not symmetric.** This one recurs at every stage and explains the
choices that look over-cautious in isolation:

> A region that runs **too long** is visible in the editor and costs one edge
> drag. A region that ends **too early** has silently dropped singing the
> editor cannot show — you have to notice the line is cut, find where, and
> rebuild the region. When in doubt, the pipeline keeps audio.

So edges are only ever pulled inward from what the aligner claimed, never
pushed outward past it; a trim that would leave a region under the minimum
duration is abandoned rather than applied; and the one feature that can cut a
region at an internal silence ships turned off.

## The pipeline

Six stages, one module each. The two learned components sit in the middle;
everything around them is deterministic array arithmetic, and unit-tested.

![The six stages of the pipeline. song.mp3 enters separate.separate_vocals
(demucs, --mix only, cached); the stem is decoded once by align.load_audio to a
16 kHz mono float array; lyrics.txt enters align.align_lyrics; the segments pass
through trim.trim_segments, srt_writer.postprocess and srt_writer.write_srt to
reach player_editor. A dashed line shows the decoded array feeding the trimmer
directly, rather than being decoded a second
time.](images/pipeline.svg)

Omitting the lyrics file swaps `align_lyrics` for `align.transcribe` and
changes nothing downstream. With a lyrics file, the alignment is then checked
against a free transcription and re-warped onto the lines whose first word it
heard, and
the two drafts are merged, unless `--quick` is given; the diagram leaves that
pass out, and [§ Repairing a draft](#repairing-a-draft) describes it. The
three kinds of run, with that pass in place:

![The three kinds of run. --quick: alignment, then trim and tidy, about 45
seconds a song. Default: alignment, a free transcription, matching and
re-warp, then the draft with fewer regions in silence is kept, both drafts
are trimmed and tidied, and the kept one takes from the other each block of
lines the other places better, about two minutes. --second-model: two default
runs, one per model, then the draft with fewer regions in silence is kept, a
tie keeping the --model draft, and it takes from the other model's draft each
block of lines that one places better, about four minutes. A dot crosses each
row at the speed of a real run.](images/runs.svg)

The audio is decoded exactly once. The same float array feeds the aligner and
the trimmer, so the energy gate measures the identical samples the alignment
was computed from. Handing stable-ts an array rather than a path also
sidesteps its streaming ffmpeg loader, which spills harmless but noisy
broken-pipe errors when alignment finishes before the end of the file.

**Separation is the only optional stage.** With `--mix`, htdemucs pulls the
vocal out of a finished mix in two-stem mode, and the stem is cached under a
`separated/` folder beside the source, so a re-run with different timing flags
skips the most expensive stage. A vocal stem or a clean take goes straight to
decoding. The stem matters for more than denoising: the energy gate below
assumes the signal is quiet between sung lines, which is true of an isolated
vocal and false of a mix, where the band plays through every gap.

**On Apple Silicon both models run on the CPU.** htdemucs contains a
convolution whose output channel count exceeds the MPS backend's 65536 limit,
and `PYTORCH_ENABLE_MPS_FALLBACK` does not rescue it — that escape hatch
covers unimplemented operations, not size limits. CUDA is picked up
automatically when present, and `--device mps` stays for a future torch that
lifts the ceiling.

## Forced alignment

Alignment runs through stable-ts over whisper `large-v2` (see [§ The
model](#the-model-large-v2-and-a-second-opinion-from-large-v3)). The lyrics
lines are joined with newlines and passed with `original_split=True`, which
is the load-bearing detail: it holds the model to the caller's line breaks,
so the returned segments correspond one-to-one with the lines in the lyrics
file. Line *n* of the lyrics becomes entry *n* of the SRT, and the tool never
has to guess how to group words into regions.

### There is no transcription step

From outside the two look similar, but the alignment path never asks the
model what is being sung. The lyrics are tokenised and handed to the decoder
as its *input*. Cross-attention weights between those tokens and the audio
frames are captured as the pass runs, median-filtered, and put through
dynamic time warping, which maps each token's position in the text onto a
position in time.

So the model cannot mis-hear "turn your back" as "turn you back"; it is told
the words and asked where they land. Two consequences run through the rest
of this document:

- **Every error is a timing error.** There is no separate question of whether
  the words came out right, which is what makes region placement the only thing
  worth measuring.
- **Every line must be placed somewhere.** Dynamic time warping maps every
  token to some frame. Faced with a passage where nothing is sung, the aligner
  cannot conclude "these lines are not here" — it has to put them somewhere.
  That is what produces the failure in [§ The aligner loses blocks of
  lines](#the-aligner-loses-blocks-of-lines).

### Nothing is ever dropped

No stage downstream of the aligner can lose a line. Trimming only moves edges;
the invariant pass discards only segments whose text is empty, and
`load_lyrics` has already filtered blank lines out; repairs shave and push
edges, and the merge swaps a line's region for the same line's region from
another draft. So opening the draft in player_editor is always
*consolidation* — dragging a misplaced line to where it belongs, with the
whole lyric present and in order — and never an audit for a line that
silently went missing. A line in the wrong place announces itself the moment
you play the song; an absent line does not.

This is enforced, not hoped for. `pair_with_lyrics` refuses to build the
segment list unless the aligner returned exactly one segment per lyrics line:

```
Aligner returned 20 segments for 21 lyrics lines. Refusing to write a draft
that drops or duplicates lines: player_editor binds lyrics to regions by
position, so every line after the mismatch would sit on the wrong region.
```

The same function takes the text from the lyrics file rather than from the
model's echo of it, so your capitalisation, punctuation and spelling survive
verbatim. Why a *shifted* file is worse than a missing one is [§ Position is
the only link](#position-is-the-only-link).

What comes back is a start, an end and the text for each line. The starts are
good. The ends are the problem: an aligner has no notion of a line being
*over*, so it stretches each line's end toward wherever the next line begins.
Across a two-bar instrumental fill, that produces a region tens of seconds
long holding a line that was sung in two.

## The energy gate

Because the aligner works on a separated vocal, the fix needs no model. The
stem is divided into 20 ms frames, and the RMS of each frame is compared
against a threshold relative to the loudest frame in the track, `--trim-db`,
default −40 dB: one boolean per frame, is anyone singing here. Within each
region the edges are then snapped to the first and last voiced frame, with
120 ms of padding so consonant onsets and decaying tails survive.

Three guards keep the gate honest, all of them the cost asymmetry showing
through:

- **Edges only shrink**, so the gate can never claim audio the aligner did not.
- **A too-short result is discarded.** If trimming would leave the region under
  `--min-duration`, the original edges are kept. A single voiced blip inside a
  long region is not evidence that the rest is silence.
- **A silent region is left alone.** No voiced frame in the window means no
  measurement, not a zero-length region.

### Bounding the search

Edge-snapping alone cannot repair the stretched end, because the far edge of
an over-long region often lands exactly on the *next* line's singing — voiced
audio, so there is nothing to trim back to. `--max-duration` (default 5 s,
about one sung line) bounds where the gate may look: the search window is the
region's start plus the cap, and the region closes on the last voiced frame
inside that window.

![A ten-second timeline. Vocal energy rises above the −40 dB gate from 1 to 2
seconds and again from 8 to 9 seconds. The aligner claimed the region 1.00 to
8.00, where the next line begins. A dashed cap at 6 seconds marks start plus
five seconds, and a bracket shows the gate may only search between 1 and 6
seconds. The trimmed region closes at 2.12 seconds.](images/trim-cap.svg)

The line is sung from 1 s to 2 s; the aligner stretched its end to 8 s, where
the next line's voice begins. Bounded to `start + 5 s`, the gate closes the
region on the last voiced frame it can see — 2.12 s including the pad —
rather than at the cap itself, so the cut lands on silence and not mid-word.

**`--max-gap` stays off.** It closes a region at its first internal silence
longer than a given span. When the aligner slips — most often on a repeated
line — it has to guess which side of a silence the line belongs to, and a
wrong guess deletes real singing. Too low a duration cap ends a region early
and visibly; it cannot swallow a whole line.

## The invariant pass

Everything so far places regions *well*. The closing pass places them
*legally*. player_editor flattens the SRT into a single ordered list of
alternating start and end markers, so two overlapping regions do not merely
look wrong — they scramble which line is highlighted during playback. And
aligners routinely emit zero-length regions, and regions that open a few
milliseconds inside their predecessor.

`srt_writer.postprocess` makes four guarantees at once, in one forward sweep
over the start-sorted segments:

```python
start = max(start, 0.0)
start = max(start, prev_end + min_gap)      # no overlap
end   = min(end, start + max_duration)      # length cap
end   = min(end, raw_start[i + 1] - min_gap)  # shave the stretched tail
end   = max(end, start + min_duration)      # last resort: keep it legal
```

The tail is shaved against the *raw* next start, because the following
segment has not been placed yet and can only ever move later. And the order
of the last two lines is the repair policy: shrink the end first, since the
end is the side the aligner stretched, and only when it cannot shrink without
collapsing the region does the *next* region's start get pushed instead. Each
degenerate segment displaces its successor by at most `min_duration +
min_gap`, so the cascade is bounded.

Entries 8, 9 and 10 of `AgainsMyself.srt`, where the aligner opened entry 9
ten milliseconds after entry 8 started — inside its region:

![Before and after the invariant pass. Before, entry 9 opens inside entry 8 and
the two overlap by 0.19 seconds, shown as a tinted band. After, entry 8 keeps
its edges because its end is already at the minimum duration, entry 9's start
is pushed forward by 0.21 seconds, and entry 10 is capped at five
seconds.](images/invariant-pass.svg)

| entry | before | after | |
|---|---|---|---|
| 8 | 21.680 → 21.880 | 21.680 → 21.880 | unchanged — already at `min_duration` |
| 9 | 21.690 → 22.020 | 21.900 → 22.100 | start pushed +0.210 |
| 10 | 22.760 → 29.820 | 22.760 → 27.760 | capped at 5 s |

The four properties player_editor needs follow from the sweep rather than
being checked after it: non-overlap is the second line; minimum length is the
last, which nothing later undoes; starts strictly increase since `start[i+1] ≥
end[i] + min_gap > start[i]`; and ends follow from the other two. The one
case where the cap could be violated is `min_duration` exceeding it, which
the CLI rejects at parse time. The pass runs unconditionally, with
`--no-trim` too. It is why a rough draft still opens cleanly.

## The consumer contract

The target parser — [`player_editor/src/srt_parser.js`](../../player_editor/src/srt_parser.js)
— is deliberately strict, and knowing precisely how it fails is what lets the
generator promise it will not.

### Position is the only link

There is no link between a lyric line and its region beyond position. The
parser produces two parallel arrays — `lyrics`, the text, and `timings`, a flat
list of alternating starts and ends — and line *i* is bound to
`timings[i * 2]` and `timings[i * 2 + 1]`. No ids, no keys, no references.

This is what makes the editor pleasant to use. Words and timings are edited
independently: you can retype the entire lyric without disturbing a single
region, and drag every region without touching a word. Nudging a region is a
number changing in an array.

![Two panels. On the left, as generated: four lyrics lines, each spanning
exactly two cells of the flat timings array, so line i owns timings i*2 and
i*2+1. On the right, one region was never generated, so after the missing line
is restored by hand, line 2 binds to line 3's region, line 3 binds to line 4's,
and line 4 has no region at all.](images/positional-binding.svg)

The bill for that simplicity is paid on the producing side:

- **Completeness** ([§ Nothing is ever dropped](#nothing-is-ever-dropped)). A
  dropped line produces a perfectly well-formed file with one fewer entry, so
  nothing flags it. But the moment you restore the line in the editor, every
  line after it shifts onto its neighbour's region. One dropped line costs the
  entire tail of the song.
- **Ordering and non-overlap** ([§ The invariant pass](#the-invariant-pass)).
  The flat timings array is read positionally too.

### What the parser checks

| What the parser does | What the generator guarantees | Where |
|---|---|---|
| Abandons the file unless the very first line is exactly `1` | Indices renumbered `1…n` at serialisation, whatever the aligner returned | `to_srt` |
| Hard error when `from >= to` | Every region at least `min_duration` long | `postprocess` |
| Warns when a start or end is not later than its predecessor's | Both sequences strictly increase | `postprocess` |
| Flattens regions into one alternating list of markers | No two regions overlap; `min_gap` between them | `postprocess` |
| Splits on `\n`, treats an empty line as a block break | LF endings, one blank line between blocks, trailing newline, no CR | `write_srt` |
| Parses seconds after replacing the comma with a period | Timestamps `HH:MM:SS,mmm`, rounded to whole milliseconds | `format_timestamp` |

The parser's own rules are pinned in the generator's tests, including the
first-line-must-be-`1` bail-out — a behaviour no SRT specification would tell
you about. The output contract is not "valid SRT", it is "what this specific
reader accepts".

## How drafts fail

The deterministic stages are unit-tested (`uv run python -m pytest`), several
tests being regressions named after the real song and entry that produced
them. Replaying `AgainsMyself.srt`, a draft made before the invariant pass
existed, through the current one removes its overlap and its four regions over
5 s, and keeps its 21 entries. None of that measures what the tool exists to
reduce: the time a person spends repairing the draft.

### Measuring the real objective

The honest measurement is the difference between the draft and what the user
saved from player_editor, so that comparison is a script:

```sh
uv run python tools/compare_srt.py draft.srt fixed.srt [--table]
uv run python tools/compare_srt.py --corpus <folder>
```

A region's move is the distance between its start in the draft and its start
in the corrected file, bucketed by the editing action it implies:

| bucket | start is off by | what it costs in player_editor |
|---|---|---|
| already right | 0.25 s or less | nothing |
| a nudge | 0.25 – 1 s | an edge dragged a little |
| a real drag | 1 – 5 s | the region moved, but it is near its place |
| **re-placed** | more than 5 s | the line is lost: find where it is sung and place it again from scratch |

Most figures count re-placed regions, because that is where the editing time
goes.

**The songs.** 72 songs by one singer, all unprocessed vocal stems, so demucs
is not involved, in two sets kept apart from each other and from any training:

- the **test set**, 38 songs, 1600 regions: the albums "Chapter 22", "95%"
  and "Nothing New", measured first, on which the keep-one rules were chosen;
- the **check set**, 34 songs: "Survive", "Confusing Revenge" and the eight
  songs of "Letter 45" timed by hand, on which nothing was chosen.

One song was left out: two voices sing over each other, so its corrected file
records editorial choices about which line to show, not timings. Lyrics were
recovered from the corrected SRTs with `tools/srt_to_lyrics.py`, and
`tools/audit_corpus.py` checks the corrected files before anything is
measured against them ([§ Reproducibility](#reproducibility) has why).

The tool changed while it was being measured: until 2026-11-29 a run was one
pass, what `--quick` gives today; until 2026-12-08 the model was `large-v3`;
until v1.4.0 (2026-12-11) anchoring kept one draft whole and its transcript
could differ from one run to the next; until v1.5.0 (2026-12-12)
`--second-model` kept one of the two models' drafts whole; until v1.6.0
(2026-12-12) anchoring paired lyrics lines with whisper's segments, not
words with words. Each figure below says which runs it compares. The
evaluation spells out the digits in the lyrics files ([§ Difficulty is per
song](#difficulty-is-per-song-and-cannot-be-predicted)).

### Difficulty is per song, and cannot be predicted

In single passes with `large-v3`, the three test albums needed 14%, 37% and
28% of their regions re-placed. The spread within an album is larger still:
"95%" holds both "Cucumber Party", where none of 35 regions needed
re-placing, and "Into Chaos", where 91% did, worked on days apart, same voice,
same setup. A one-way analysis of variance puts album membership at **13% of
the variance** between songs (F = 2.7): which album a song comes from says
almost nothing about how it will align.

Twenty-one properties were measured per song — silence share, longest
silence, repeated lines, words per line, loudness, noise floor, mid-phrase
line breaks, syllables per voiced second, sustained notes — and none separates
an easy song from a hard one. **Per-song difficulty cannot be predicted, so it
has to be detected.**

**Digits are the one actionable finding.** A lyrics line containing `87` is
tokenised as digits but sung as *eighty-seven*, so the aligner matches tokens
that were never performed: across eleven songs, 43% of lines containing
digits failed to align against 19% of the others. Spelling numbers out helps
on average, not always. Over the 38 songs re-placed regions went from 434 to
412, "Into Chaos" from 30 to 11, but "Rumors Today" went from 15 to 36 with
`6:30` written *six thirty*, the way it is sung: a small, correct change to
the input moved where the aligner loses the song.

### The aligner loses blocks of lines

When the aligner loses sync it returns a pile of degenerate segments sharing a
start, and the invariant pass legalises them into a chain at the minimum
length. From "Rumors Today", around 118 s:

```
25  121.84 → 122.04   0.200 s
26  122.06 → 122.26   0.200 s     each start pushed to the previous
27  122.28 → 122.48   0.200 s     end + min_gap, eleven times over
28  122.50 → 122.70   0.200 s
...
35  127.40 → 132.40   5.000 s
```

Eleven regions packed into 10.6 s of audio that should span 33.2 s, followed
by 51.6 s of dead air. The corrected file has no region at exactly 0.20 s
anywhere: the chain is an artifact of the repair. This is a **collapsed run**,
and the tool looks for it in every draft.

It is the footprint of a larger failure. stable-ts counts a segment as failed
when it comes back with zero or negative duration; recovering which ones over
eleven songs gives **94 failed lines in just 33 blocks, 2.8 consecutive lines
on average**, up to ten in a row in "Lost". The aligner is not drifting
gradually; it **loses a contiguous stretch of lines outright**, and since it
cannot go back, everything after inherits the damage. "Magazine Her Face"
shows it exactly: entries 1 to 6 are accurate to 0.41 s, lines 7 to 11 fail,
and from entry 7 on the song is 19 to 58 s early.

Cascades *surface* at silence: 81% of the clusters of re-placed regions in
"Chapter 22", and 84% in "95%", begin at a silence longer than five seconds.
"Double 8" is the plain case: entries 1 to 38 are within a second, entry 39
is out by 38.78 s, and the silence it crosses is 38.7 s long. But only about
half of the failed lines themselves sit near a long silence, and "Visits of
Secrets", with six silences over five seconds, needed no re-placement at all.
Long silence is where the aligner is vulnerable, not where it must fail; what
makes it drop a block the other half of the time is not established.

**A missing vocal track is a different failure.** "Bride" scored 27 of 52
regions re-placed with four collapsed runs. Its stem had been exported with
one vocal track muted, so 28 of its 52 lines had no audio under them; once
re-exported, 5 re-placed and no collapsed run. No repair can align against
audio that is not there. Telling it apart from a misplaced region is harder
than it looks, because a DAW writes exact zeros wherever no track plays: every
stem in the corpus is 40–74% digital silence, all of them correct. So the
warning raises the export only when 40% of the regions or more sit on zeros,
which is "Bride" and nothing else measured.

### The warning

The aligner cannot flag its own failure: it returns a complete, legal,
confidently wrong answer. But two fingerprints survive into the finished
file, and cost nothing to look for:

- **A collapsed run**: consecutive regions packed at exactly `min_gap`, most of
  them at exactly `min_duration`. Spacing alone is not enough — sung lines
  with no pause between them are pushed to the same spacing, correctly — but
  a collapsed region had no voiced audio to close it either, so it sits at
  the minimum length.
- **A region containing no voiced audio.** Across 628 measured regions this
  flagged 81 genuinely misplaced regions against 4 false alarms: 95%
  precision, 62% recall.

Each looked like a perfect classifier on the batch it was found in, and each
leaked on the next one; fitting a threshold to twelve or fifteen songs gave a
clean rule twice, and fresh data broke it twice. They are reliable in one
direction only: **a strong signal means trouble; a weak one does not mean
safety.** So every run ends by saying where to look, never that the draft is
fine:

```
Wrote 40 entries to song.srt

This draft has signs of a lost alignment:
  - entries 22-36 look collapsed: 15 regions packed into 3.7s around 2:22
  - 26 of 40 regions sit where nothing is sung: 1:30, 1:39, 1:59, 2:01, +22 more
  Re-running with --second-model large-v3 repairs some of these; see docs/how-it-works.md
```

The last line points at whatever this run did not try: running without
`--quick`, then a second model, `large-v3` (or `large-v2` when the run used
`--model large-v3`).

The same two fingerprints are what the repairs below judge drafts by.

### Seeing what each stage did

`--debug` writes a self-contained HTML timeline next to the SRT: the voiced
audio and every stage — the raw alignment, the transcript and the re-warp
unless `--quick` skips them, the trim of the kept draft, and the final draft
after the merge and the invariant pass — on one shared time axis, each region
hovering to show its index, times and text. Lines the aligner failed outright
are marked in red on the alignment lane. It answers the question the SRT
cannot: *which* stage moved a region, and where the lanes stopped agreeing
with the singing. Every finding about failure blocks above came out of it.

## Repairing a draft

### A second opinion from the transcript

Anchoring is a second pass, on by default since 2026-11-29 and skipped with
`--quick`. The two things whisper can do fail in *different* ways. Forced
alignment knows the words exactly but must place every line, in order, so a
drift is permanent. Free transcription gets the words wrong on songs — but it
is under no obligation to account for a lyrics line, so where it does hear
something, its timing is independent evidence.

The pass transcribes the audio freely, pairs the transcript's words with the
lyrics' words, in order ([§ Matching by words](#matching-by-words-not-lines)),
and takes each line whose first word was heard as a control point, at the
time of that word. It then re-warps the draft onto them. Between two control
points the draft is rescaled linearly, so spacing the aligner got right is
preserved; where a span collapsed, the lines are spread evenly across it. The
draft with fewer regions in silence is kept, and it takes from the other each
block of lines the other places better ([§ Merging the two
drafts](#merging-the-two-drafts)).

One default run of "What Remains" with `large-v2`, stage by stage, each line
coloured by how far its start is from the corrected SRT:

![One default run of "What Remains" with large-v2, step by step. 1: the
alignment places lines 1 to 9 right; after line 9 come 37 seconds of music,
and lines 10 to 17 are crammed into it, every later line 40 seconds early or
more, 29 lines more than 5 s off. 2: the free transcription hears the words
at their real times. 3: the lyrics' words are paired with the heard words,
and 37 of the 38 lines had their first word heard, each a control point at
that word's time. 4: the re-warp moves each line to its control point, the
others in proportion between their neighbours. 5: the re-warped draft has 3
regions in silence against 16, so it is kept. 6: trimming pulls the edges in
to the singing; 1 line is left to re-place, against 29. 7: the merge finds no
block the first pass places better, so the kept draft is
final.](images/anchoring-example.svg)

The re-warp keeps each region's length from the first pass, which is why a
line the aligner stretched over the music (line 17, 30 s long) stays long
until the trim cuts it back to the singing. The animated figures are drawn by
the scripts in `tools/figures/`; this one from a run recorded by
`tools/figures/stages.py`, so it can be redrawn for another song.

### Matching by words, not lines

The lyrics file is split where the singer feels the vocal phrases; whisper
groups what it hears its own way. Until v1.6.0 the pass paired each lyrics
line with one of whisper's segments by the similarity of their text, and
gave the line the segment's start. On the 72 songs with `large-v2`, 18% of
the segments held two or more lyrics lines, and 20% of the lines started
inside a segment begun earlier, where a line could only be given the start
of the line before it:

```
whisper segment, from 86.2 s:  "For all the perfect guys That could be lovers for you"
lyrics, "Denial of Love":       18  For all the perfect guys
                                19  That could be lovers for you   ← sung at 88.8 s
```

Line 19's text is the closer match, so it was paired with the segment and
given 86.2 s, line 18's start: 2.6 s early, and the re-warp pulled its
neighbours with it. Of 2223 control points, 485 (22%) were more than 1 s
from the corrected start, about half of them from a segment holding several
lines.

Since v1.6.0 both sides are cut into words. The lyrics' words, each knowing
its line, are paired with the transcript's words by their longest common
subsequence: the most words that can be paired, in order, with the same
spelling. A line whose first word was heard is a control point at that
word's time; its other words help pair the right repetition of a chorus.
Whisper's segments play no part, and the singer's line splits decide where
lines start. Line 19 above gets the time of "That", 88.8 s.

Measured on the same transcripts and first passes, so that only the
matching differs. With the old matching this reproduces the v1.4.0 drafts
exactly (72 songs of 72 with `large-v2`, 71 with `large-v3`):

| 72 songs | control points | > 1 s off | > 5 s off | re-placed | already right |
|---|---|---|---|---|---|
| `large-v2`, lines against segments (until v1.6.0) | 2223 | 485 (22%) | 93 | 143 | 1726 |
| **`large-v2`, words against words (v1.6.0)** | **2461** | **292 (12%)** | **27** | **100** | **1762** |
| `large-v3`, lines against segments | 2044 | 698 (34%) | 110 | 211 | 1284 |
| **`large-v3`, words against words** | **2468** | **790 (32%)** | **69** | **139** | **1349** |

With `large-v2` the check songs went from 49 regions to re-place to 32, the
test songs from 94 to 68; with `large-v3`, from 70 to 46 and from 141 to 93.
With each model 25 or 26 songs came out better — "Wake Up Tired" 7 → 0 and
"Same Name" 4 → 0 with `large-v2`, "Disrupting the Recording" 13 → 0 with
`large-v3` — and 10 worse. `large-v3`'s word times are less precise: a third
of its control points are more than 1 s off either way, though far fewer are
more than 5 s off.

**A misheard first word loses the line.** In "Love Attack" (0 → 3 with
`large-v2`) whisper heard "Immediate" as "Image it" and "Saved inside you" as
"Seed inside you". The whole lines were similar enough to be paired; word by
word, their first word was not heard, so they have no control point and the
re-warp places them between their neighbours. Pairing words by similarity
instead of spelling, with the line matcher's own score, was tried with
`large-v2`: it found more control points and left 100 regions to re-place
too, but had twice as many points more than 5 s off (61 against 28), and it
needs a threshold, where the same spelling needs none.

**A repetition the transcript missed is paired with the next one.** "Touch
the Line" with `large-v3`, 0 → 12, is the failure described
[below](#why-the-drafts-are-compared-not-trusted), back with words: the
transcript heard the first round of "Can I go" lines once, and since the
words are the same in every round, that round's lines were paired with the
next round's words, 30 s later. The order of the words cannot tell rounds
apart; their times could ([§ Limits](#limits-and-open-questions)).

### Why the drafts are compared, not trusted

The two obvious ways to use a second pass were tried first, and both were
worse than doing nothing:

- **Silero VAD on every alignment** took "Chapter 22" from 74 re-placed regions
  to 97: "Lost" improved from 20 to 2, and "Visits of Secrets", a perfect
  draft, went from 0 to 38.
- **Always applying the re-warp** took the first fifteen songs from 131
  re-placed to 69, but already-right lines fell from 275 to 227, about 120
  regions pushed from sub-second accuracy into the 1–5 s band.

A repair good enough to rescue a broken song is aggressive enough to damage a
correct one. What makes the second pass usable is that the drafts can be
*compared* before either is written, with no corrected file: a region with no
voiced audio under it is almost certainly misplaced, so the draft leaving
fewer regions in silence is the better one. Kept that way, on the 34 check
songs with `large-v3`, anchoring removed 53% of the re-placed regions
(270 → 128), with rescues like "Stay Away" 44 → 4 and "Insane" 25 → 1. That is
why it became the default.

It is right far more often than not, and it is not reliable:

- **A line lost onto other singing is invisible to it.** The silence count
  sees a line lost into silence, not one moved onto the wrong singing.
  "Touch the Line" is almost entirely "Can I go" and "Can I go on": the
  transcript heard those lines, the matcher paired them with the wrong
  repetitions, and the re-warp put them on singing — the wrong singing — so the
  anchored draft looked better and was kept, 6 re-placed → 11 with `large-v3`.
  Taking control points only from lines sung once was tried and lost most of
  the gain (271 re-placed on the 34 songs instead of 128), because a chorus is
  what the transcript hears best.
- **It converts catastrophes into drags more than it makes lines right.** On
  "Nothing New" with `large-v3`, re-placed regions fell from 142 to 123 while
  drags rose from 58 to 91: a real gain in editing time, and a smaller one
  than the re-placed count alone suggests.
- **Nothing can be warped onto a song the transcript cannot hear either.**
  "Into Chaos" matched 22 of 32 lines with `large-v3` and stayed at 29
  re-placed; it took another model to place it ([§ The
  model](#the-model-large-v2-and-a-second-opinion-from-large-v3)).

### Merging the two drafts

Until v1.4.0 the kept draft was kept whole. The tool now merges in two
places, with one rule: every default run merges its first pass and its
re-warp (since v1.4.0), and `--second-model` merges the two models' finished
drafts (since v1.5.0, [§ The
model](#the-model-large-v2-and-a-second-opinion-from-large-v3)). Taking each
line from whichever draft has it right looks better, and on paper it is. A run cannot see which
draft has a line right, though; it can only judge a region by the audio under
it, using the warning's two fingerprints: whether it sits in silence, and
whether it belongs to a collapsed run.

**Line by line, the order of the lines breaks.** Measured on 2026-12-11 over
the 72 songs between the default drafts of `large-v2` and `large-v3`, taking
the other draft's line whenever the kept one is in silence and the other is
not left 252 regions to re-place, worse than keeping one draft (222). A line
from the other draft can start before the line ahead of it ends; the invariant
pass then sorts the regions and pushes each past the one before, and lines
land in each other's places ("Rumors Today" 1 → 19). Counting a region
squeezed to the minimum length as bad too, and taking a line, or a run of such
lines, only when it fits between its neighbours, gave 204.

**By blocks** compares where the two drafts start each line. A line both
start within a second of each other is placed alike and left alone. Each run
of lines between two such lines is a block, judged as a whole: the draft with
fewer bad regions there wins it, and on a tie the draft whose regions cover
more singing. A block still moves only if it fits between its neighbours, so
the order never changes. Between the two models this gave 191, and 180 with
the tie.

**Between anchoring's own two drafts the merge costs nothing.** A second model
doubles the run, while every default run already has a first pass and a
re-warp. The 72 songs were drafted again with `large-v2`, keeping both:

| `large-v2`, 72 songs | re-placed | already right |
|---|---|---|
| first pass only (`--quick`) | 766 | 1438 |
| re-warp only | 200 | 1379 |
| keep the draft with fewer regions in silence (until v1.4.0) | 229 | 1603 |
| merge line by line, keeping the order | 181 | 1634 |
| merge by blocks, regions in silence | 141 | 1725 |
| **merge by blocks, regions in silence or in a collapsed run (v1.4.0)** | **118** | **1738** |
| keep the draft that is really better, known from the corrected SRT | 136 | |
| each line from the draft that really has it right | 67 | |

**A collapsed run looks like singing.** With the silence count alone,
"Walking by Myself" went from 5 regions to re-place to 20. From line 9 to the
end the two drafts disagree on every line, so that is one block of 26 lines.
The re-warp has 9 of them in silence and the first pass 6, so the block went
to the first pass, whose lines 15 to 33 are piled into four seconds at the
minimum length: a collapsed run, sitting on singing. Counting a region in a
collapsed run as bad too gives the first pass 26 bad regions in that block,
and the re-warp keeps it: 5 → 3.

**That is the merge in the tool since v1.4.0.** It left 118 regions to
re-place against 229, almost half fewer, and 1738 lines already right against
1603 — better than keeping the draft that is really better (136), a choice a
run cannot make. 30 songs improved: "Never Recover" 24 → 3, "No Invite" 21 →
4, "From Day 1" 10 → 2, "Feelings for Sale" 9 → 2. One got worse, "Glass
Door" 1 → 2. On "What Remains", in the figure above, it takes lines 6 and 7
from the first pass.

The rule was settled on the same 72 songs it is measured on, and the
collapsed-run test was added after seeing "Walking by Myself", so the gain is
optimistic. The rest was set before: the detector is the warning's, and the
one-second tolerance and the tie-break come from the measurement between the
two models. The tolerance matters little (0.5 s gives 118 again, 2 s gives 125
with no song worse). Merging before the trim did worse with every setting
tried (176 to 194 re-placed, against 141 to 152 after it, silence count
alone), so the tool merges the finished drafts. The songs timed from now on
are the real test.

**The tool's own run gives 143, not 118.** Drafted again by v1.4.0 itself,
with its seeded transcript ([§ Reproducibility](#reproducibility)), the 72
songs left 143 regions to re-place and 1726 lines already right, against 301
and 1580 for the default runs of v1.3.0. Same rule, another draw of the
transcript: 17 songs came out differently, "Going Circle" 10 → 21, "Mr.
Killjoy" 4 → 10 and "Wake Up Tired" 2 → 7, and the other way "Summer Voice"
9 → 5 and "Walking by Myself" 3 → 0. The gain over keeping one draft is the
comparison made on one set of drafts, 229 → 118; 143 is what a v1.4.0 run
gave, and 100 since v1.6.0 pairs words ([§ Matching by
words](#matching-by-words-not-lines)). "Wake Up Tired" also showed, in
v1.4.0, how close a count can be: its lines 31 to 39 were within half a
second in the first pass and 2 to 7 s early in the re-warp, but 4 of the
first pass's regions there counted as in silence against 3, so the block went
to the re-warp. With words, the song needs nothing re-placed.

### The model: `large-v2`, and a second opinion from `large-v3`

`large-v3` was the model until 2026-12-08. Trained models were tried as a
second opinion beside it ([annex](#annex-a-model-trained-on-the-singer)),
and the lesson was that a second model helps by failing on *different* songs.
`large-v2`, the whisper release before `large-v3`, does that with no
training, and it turned out better on its own too. It was chosen on
2026-12-08 with the default runs of the time; the figures here are the
drafts of v1.6.0 on the 72 songs, and say the same:

| re-placed (> 5 s) | `large-v3` | `large-v2` | `large-v2`, `--second-model large-v3` |
|---|---|---|---|
| 34 check songs | 46 | 32 | 19 |
| 38 test songs | 93 | 68 | 54 |
| already right, all 72 | 1349 | 1762 | 1700 |

**Anchoring is where it wins.** In a single pass `large-v2` re-placed more
than `large-v3`, 766 against 682, though with more lines already right (1438
against 1139). Both transcripts give a control point to 85% of the lyrics
lines, but `large-v2`'s are the more precise: 12% of them are more than 1 s
off, against 32% ([§ Matching by words](#matching-by-words-not-lines)). It
rescues songs `large-v3` does badly on — "Touch the Line" 12 → 1, "Lost"
10 → 2, "Bride" 5 → 0 — and loses a few of its own, "Magazine Her Face"
3 → 9, "Denial of Love" 0 → 5, "Stranger" 0 → 4. Of the 72 songs, it left
fewer regions to re-place on 28 and more on 12.

**As a pair, the two drafts are merged.** Since v1.5.0 `--second-model
large-v3` merges the two models' finished drafts by blocks, with the same rule
as anchoring: the draft with fewer regions in silence is kept, a tie keeping
the first model's draft, and the other gives it each block of lines it places
better. On the drafts of v1.6.0 that leaves 73 regions to re-place, against
100 for `large-v2` alone, with fewer lines already right (1700 against 1762).
16 songs came out better — "Magazine Her Face" 9 → 2, "Denial of Love" 5 → 0,
"Stranger" 4 → 0 — and 6 worse, "1 Hour Delay" the most, 7 → 11. On the 33
songs whose `large-v2` draft did not warn it changed little: 1 region to
re-place either way, and 862 lines already right against 866.

Until v1.5.0 it kept one of the two drafts whole. On the default runs of
v1.4.0 that left 126 regions to re-place where the merge left 100, and fewer
lines already right, 1670 against 1724: keeping one throws away the blocks
the other draft had right, which the merge takes.

The order matters: `large-v3` first leaves 80 to re-place, with 1577 lines
already right.

So since 2026-12-08 `large-v2` is the default, and the warning suggests
`--second-model large-v3`.

### What to actually do

1. **Run the default.** It aligns with `large-v2`, then anchors and merges
   the two drafts, in about two minutes a song. `--quick` gives the
   single-pass draft in half the time, and with it `--model large-v3` may do
   better.
2. **Read the warning.** It says when a draft shows the signatures above, and
   where. Do not judge by the first few lines; a cascade can begin two minutes
   in. With v1.6.0 it warned on 39 of the 72 songs, and those held 99 of the
   100 regions to re-place; the other 33 held 1. When it warns, re-run with
   `--second-model large-v3`, about four minutes a song: on those 39 songs
   it left 72 regions to re-place against 99. It made 6 of them worse, so
   where the result looks wrong, `--debug` shows each model's draft as its
   own lane.
3. **Where a draft looks wrong, compare with `--quick`.** The merge already
   takes from the first pass, the `--quick` draft, every block it places
   better, but it judges by counting, and a close count can send a block the
   wrong way ("Wake Up Tired", above). With `large-v2` no default draft of
   the 72 was worse than `--quick`; with `large-v3` two were, "Touch the
   Line" 6 → 12 and "Going Circle" 8 → 14.
4. **If it is still wrong, stop.** No song of the 72 is lost by both models
   any more. The worst are "Going Circle", 11 of its 72 lines to re-place
   with `large-v2` and 14 with `large-v3`, "Mr. Killjoy", 11 and 8 of 50, and
   "1 Hour Delay", 7 and 11 of 30. Time such a song by hand rather than
   re-running with more options. "No Invite" and "Magazine Her Face", the
   examples here until v1.4.0, are down to 3 and 9 with `large-v2`, and
   "Magazine Her Face" to 2 with `--second-model`; "Into Chaos" and
   "Unspoken Feelings" before them were rescued by `large-v2`, so "cannot
   do" has meant "cannot do yet".

Spelling out digits in the lyrics file helps on average; see [§ Difficulty is
per song](#difficulty-is-per-song-and-cannot-be-predicted).

## Reproducibility

Three times a figure in this document turned out to rest on something other
than the code being measured. Each was found by comparing files that should
have agreed and did not.

**A stale draft.** "Glass Door" had been drafted months earlier and placed its
first line at 90.2 s, where the aligner now puts it at 44.6 s, the right time.
On that draft it scored 40 of 40 regions re-placed, and was cited as the
corpus's worst case and as a rescue by anchoring. Regenerated, it needed 15,
and anchoring did not change it. Regenerating all thirty drafts of the time
reproduced twenty-nine exactly. A corpus built over weeks accumulates results
from different versions of the thing measured, and timestamps do not show it:
the only fix is to regenerate everything before quoting anything.

**A faulty input.** "Going Circle" carried a spurious extra line in its lyrics
file *and* in its corrected SRT, 73 against 73, so every run placed a line
never sung and the counts agreed perfectly. What catches it is the audio: a
region in a *corrected* file whose whole span is digital silence is a line
nobody sang there. That check ships as `tools/audit_corpus.py`, which reads
each corrected SRT against its lyrics and its stem and exits non-zero on a
finding, so a corpus run can be gated on it:

```sh
uv run python tools/audit_corpus.py "tmp/Chapter 22"
uv run python tools/audit_corpus.py <folder> --no-audio   # counts only
```

**A transcript that changed from run to run, until v1.4.0.** The alignment is
deterministic; the free transcription was not, because where a greedy decode
fails whisper's checks it tries again by sampling at random. The 72 songs
drafted with `large-v2` on 2026-12-08 and again on 2026-12-11, by the same
code, left 301 and 229 regions to re-place, and 19 songs differed. "Going
Circle" is most of the gap: transcribed with three seeds, its transcript had
41, 65 and 40 segments and its draft 71, 21 and 71 regions to re-place; the
2026-12-11 run drew 10. Since v1.4.0 the random generator is seeded before
each transcription, so a song gives the same draft on every run. That makes
the figures repeatable, not better: seed 0 is one of "Going Circle"'s bad
draws: even merged, v1.4.0 left 21 regions to re-place, and v1.6.0 leaves
11.

So a default-run figure from before v1.4.0 is one draw of several, and could
have come out tens of regions different. A comparison made on one set of
drafts holds, because both sides share the same transcripts — keeping one
draft against merging them, above. A comparison between two sets of runs,
such as one model against another, carries the noise, and the seed does not
remove it: each model's figure is still one draw per song, only the same one
every time. A song named as made
worse by anchoring may simply have had a bad draw: "Crazy Boy", 5 → 13 on
2026-12-08, had 3 regions to re-place on 2026-12-11.

## Limits and open questions

**What is not yet measured.** 72 songs, one singer, one language, one
production style, all recorded in 2026. The mechanism and the direction of
every result here are solid within that; the percentages are not a forecast
for anyone else's material, and the albums show they are not even a forecast
for the next album by the same singer. The rules that choose between drafts
are the crudest that work — "fewer regions in silence", and for the merge
"or in a collapsed run" — and nothing finer has been fitted, deliberately,
since two fitted thresholds have already broken on fresh data. Distance moved
is a proxy for effort: dragging one edge 30 s and rebuilding a region from
scratch are different actions even when the numbers agree.

**Where it still needs a person.** Typical pop and rock material aligns within
a couple hundred milliseconds per line. Screamed and growled vocals, heavy
vocoder or extreme autotune, and dense overlapping vocals — choirs,
call-and-response — defeat both the aligner and the energy gate. The gate
assumes one voice at a time against a quiet background; layered harmonies
with staggered entries give it no clean edge to find.

**Open questions:**

- **What makes the aligner drop a block.** Failures arrive in runs of three to
  ten consecutive lines, roughly half of them nowhere near a silence, and no
  measured property separates a song needing no work from one needing almost
  total re-placement. The next step is to ask what the lines *inside* a block
  have in common, now that they can be named.
- **Warning from the failure count during the run.** The number of lines
  stable-ts failed to align correlates 0.96 with the re-placed share, a
  stronger signal than either fingerprint in the finished file. It is only
  shown in the debug timeline; it could be a warning on every run.
- **Skipping the second pass when it cannot help.** Anchoring doubles the
  runtime on every song, but the warning signals are available from the first
  pass alone. Running the transcription only on songs that show a signature
  would save that time on the clean half of each album — if anchoring never
  helps a song that shows none, which has not been checked.
- **Repeated lines.** Words are paired by their order alone, so a round of a
  chorus the transcript missed takes the next round's words: "Touch the
  Line" has 12 lines to re-place with `large-v3` since v1.6.0. Pairing that
  also weighs the first pass's times could tell the rounds apart without
  losing the chorus as evidence.
- **Adaptive caps.** `--max-duration` is one constant for lines of every
  length. A per-song cap from the trimmed region lengths, or a per-line one
  from the syllable count, would remove the parameter users are most likely to
  tune.
- **Rescuing `--max-gap`.** Alignment confidence scores, which stable-ts
  already returns, might turn its guess into a decision: cut at the silence
  when the following words are confidently placed, hold the region open when
  they are not.
- **Recording the edits.** Recording the edit operations in player_editor,
  rather than inferring them from the diff, would sharpen every number here.

## Annex: a model trained on the singer

From 2026-11-14 to 2026-12-08 the tool tried a second idea: whisper is trained
mostly on speech, every song here has the same singer, and a corrected SRT is
timed text over audio, the form whisper learns from. So the corrected songs
could teach the model this voice. It was measured in three training runs, and
a stock model did better. What is worth keeping from it is below; the tools
are in `tools/train/`, and the README has the steps.

**The method.** `large-v3` with LoRA adapters (rank 16) on every attention
layer, 3 epochs at a learning rate of 1e-4, merged into the weights
afterwards; 7 to 25 minutes and 22 GB on the GPU of an M5 Max. Each song is cut
into windows of at most 30 s, only in the gaps between lines, each with its
lines and their times; windows of long silence are kept, since silence with no
text is what the model most needs to see. Numbers are spelled out as they are
sung, and words sung differently from how they are written go in the `SUNG`
table of `tools/train/prepare.py`.

**What was checked before trusting it.** Alignment reads a fixed set of
cross-attention heads, chosen for `large-v3`. whisper gives a model loaded
from a checkpoint file its *default* heads instead, every head in the last
half of the decoder, and says nothing about it. So a trained checkpoint
carries the heads it was trained around, and the loader refuses one that does
not; saved and reloaded without training, the model reproduced the drafts
byte for byte. And the criteria for success were written down before the
first run: re-placed regions fall on each test album, no song needing 3 or
fewer goes above 5, and "already right" falls on none.

**The data needed more care than the training.** Every album was checked with
`tools/audit_corpus.py` and `tools/train/stem_check.py` before training, and
they found songs timed 1.4 s early, leftover regions with no text, voice-overs
left in a stem, missing lines, and stems still carrying a sync lead-in cut from
the published song, which shifts every line by a constant (up to 5.24 s). A
misplaced region only skews a measurement; in training data it teaches the
model something false.

**The songs were kept apart**, so that no model was scored on a song it was
trained on, except in one last check made on purpose:

![Which songs trained the models and which measured them. The training bag
grew in three runs: 26 songs for singer-v1, 78 for singer-v2, 109 for
singer-v3, each a fine-tune of whisper large-v3. Two sets were never trained
on: the test set, 38 songs of Chapter 22, 95% and Nothing New, measured
before any training, on which the keep-one rules were chosen; and the check
set, 34 songs of Survive, Confusing Revenge and 8 songs of Letter 45, on which
nothing was chosen. Letter 45 is split, 5 songs in training and 8 in the check
set. Every model, trained or stock, drafts the held-out songs, and each draft
is scored against its corrected SRT. A last check had singer-v3 draft 26 of
its own training songs. About 300 songs on 24 albums have no SRT yet: they are
what the drafts are for.](images/song-sets.svg)

**Alone, a trained model was never better.** Single passes on the 38 test
songs, lyrics with digits spelled out:

| re-placed (> 5 s), 38 test songs | trained alone | better of `large-v3` and it |
|---|---|---|
| `large-v3` | 412 | |
| `singer-v1`, 26 songs of training | 426 | 363 |
| `singer-v2`, 78 songs | 376 | 303 |
| `singer-v3`, 109 songs | 382 | 289 |
| `singer-v3` without one of its 109 songs | 371 | 266 |

Each trained model rescued some songs and wrecked clean ones ("No Love
Guarantee" 2 → 36, "Needless Days" 3 → 29 with `singer-v2`), and the songs
changed from one run to the next. On 26 fresh songs `singer-v2` was level with
`large-v3`, 223 re-placed against 221. On two albums it was trained on,
`singer-v3` did worse than `large-v3`, 294 against 280: training did not teach
the aligner a song. The likely reason, not measured: training teaches the
model to write a window's text and times, while the aligner reads its timings
from attention heads that training changes without teaching them anything
about timing.

**As a second opinion it helped, and any trained model about as much.** Kept
only when its draft left fewer regions in silence, it cut re-placed regions by
26% on the test set, 12% on 26 fresh songs (hurting none), and 31% on its own
training songs. But two `singer-v3` models trained one song apart changed the
outcome of 18 of the 38 test songs, so the gaps between trained models are
chance from one run to the next; more training data was not where a gain would
come from. "Still In Debt", the one song whose draft its author threw away
(30 of 33 lines re-placed with `large-v3`), went to 1 with both of the first
two trained models, so that one had failed because the model did not hear the
voice.

**The end.** If a trained model helps only by failing on different songs, a
different stock model might do as well. On the 34 check songs, anchored,
`--second-model` with the best trained model left 91 regions to re-place,
with `large-v2` as the second model 79, and with the two stock models the
other way round, `large-v2` first, 62, all with the default runs of the time,
when `--second-model` kept one of the two drafts ([§ The
model](#the-model-large-v2-and-a-second-opinion-from-large-v3) has today's
figures). The plan left the check songs, the measuring tools in
`tools/train/`, and the keep-one rule that `--second-model` starts from. The trained models stay in `tmp/models`, out of git.

---

Defaults referenced throughout: 20 ms analysis frames, −40 dB gate relative to
peak, 120 ms edge padding, 0.2 s minimum region, 0.02 s minimum gap, 5 s
maximum region.
