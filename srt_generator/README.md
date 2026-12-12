# srt_generator

Generates a **draft SRT file** with lyric timings from a song. The draft is
meant to be finished in **player_editor** — the output always passes its
strict SRT parser (sequential IDs, `from < to`, increasing timings), so even
a rough result opens cleanly and editing becomes nudge-and-accept instead of
placing every region by hand.

Part of the mazy_suite.

## How it works

- **Preferred path — forced alignment.** You provide the lyrics as a text
  file and the tool only decides *when* each line is sung, not *what* is
  sung. Far more robust on songs than transcription (stable-ts + whisper).
- **A second opinion — anchoring.** The alignment is checked against a free
  transcription of the same audio and re-warped onto the lines it recognises;
  the two drafts are then merged, each block of lines taken from the draft
  that places it better. `--quick` skips it.
- **Fallback — transcription.** Without a lyrics file, whisper transcribes
  freely. Words will be rough on songs; timings are still a usable draft.
- **Full-mix mode.** With `--mix`, demucs (htdemucs) isolates the vocal stem
  first and alignment runs on that. The stem is cached in a `separated/`
  folder next to the audio, so re-runs skip separation.

[docs/how-it-works.md](docs/how-it-works.md) walks the whole pipeline stage by
stage and explains why each one behaves the way it does — the energy gate, the
region cap, and the pass that guarantees player_editor can open the result.

## Setup

Requires [uv](https://docs.astral.sh/uv/) and ffmpeg (both via Homebrew).

```sh
uv sync
```

This creates `.venv` with Python 3.12 and all dependencies (torch is large,
first sync takes a while). The first run also downloads model weights
(whisper large-v2 ~3 GB, htdemucs ~300 MB) into `~/.cache`;
`--second-model large-v3` downloads another 3 GB the first time it is used.

## Usage

```sh
# vocals-only audio (a clean vocal take, no separation needed)
uv run srt_generator vocals.wav lyrics.txt -o song.srt

# full mix: demucs first, then align
uv run srt_generator song.mp3 lyrics.txt -o song.srt --mix

# no lyrics available: free transcription (rough words, draft timings)
uv run srt_generator song.mp3 -o song.srt --mix
```

Useful options: `--quick` (one pass, half the time; see below),
`--language fr`, `--model medium` (faster, less accurate), `--device cpu`,
`--min-duration 0.3`, `--max-duration 8`.

## When a draft goes wrong

Across long instrumental passages the aligner can lose sync, and because it
must place every line in order it cannot recover: the rest of the song gets
crammed into whatever audio is left, often into silence.

Every run checks the finished file for the two fingerprints of that failure
and says where to look:

```
Wrote 40 entries to song.srt

This draft has signs of a lost alignment:
  - entries 22-36 look collapsed: 15 regions packed into 3.7s around 2:22
  - 26 of 40 regions sit where nothing is sung: 1:30, 1:39, 1:59, 2:01, +22 more
  Re-running with --second-model large-v3 repairs some of these; see docs/how-it-works.md
```

Read it as *look here*, not as a verdict — a draft with no warning can still
have lines a second or two out, and that is normal nudging work. The last line
suggests whatever the run did not try.

## How the figures are counted

The figures in this README compare drafts with the same songs' SRTs as
corrected by hand in player_editor: 72 songs from six albums, one singer.
They form two sets, 34 songs and 38 other songs, kept apart from the songs
used for training ([figure](#a-model-trained-on-your-own-songs)).
Every region of a draft (one lyrics line) falls in one of four groups, by how
far its start is from where the corrected file starts it:

| group | start is off by | what it costs in player_editor |
|---|---|---|
| already right | 0.25 s or less | nothing |
| a nudge | 0.25 – 1 s | an edge dragged a little |
| a real drag | 1 – 5 s | the region moved, but it is near its place |
| **re-placed** | more than 5 s | the line is lost: find where it is sung and place it again from scratch |

Most figures count re-placed regions, because that is where the editing time
goes; fewer is better. "Already right" counts the lines that need no work;
more is better.

Each figure also names how the drafts were made, as one of three runs:

- **`--quick`**: alignment only, one pass;
- **default**: alignment, then anchoring (next section), as a run without
  options does;
- **`--second-model`**: two default runs with two models, the two drafts
  merged;

and with which model: `large-v2`, the default since 2026-12-08, or
`large-v3`, the default before.

The figures are from runs of v1.4.0, the `--second-model` ones from v1.5.0,
which merges the same runs. Since v1.4.0 a run gives the same draft every
time on the same song. Before v1.4.0 a default run could not be repeated exactly:
the free transcription retries a decode that fails whisper's checks by
sampling at random, so the same code, run twice over the 72 songs, left 301
and 229 regions to re-place, and one song, "Going Circle", 71 and 10. The
alignment alone, what `--quick` runs, was always deterministic.

![The three kinds of run. --quick: alignment, then trim and tidy, about 45
seconds a song. Default: alignment, a free transcription, matching and
re-warp, then the draft with fewer regions in silence is kept, both drafts
are trimmed and tidied, and the kept one takes from the other each block of
lines the other places better, about two minutes. --second-model: two default
runs, one per model, then the draft with fewer regions in silence is kept, a
tie keeping the --model draft, and it takes from the other model's draft each
block of lines that one places better, about four minutes. A dot crosses each
row at the speed of a real run.](docs/images/runs.svg)

## Anchoring, and `--quick`

With a lyrics file, every run makes a second pass. The audio is also
transcribed freely, the transcript is matched against your lyrics, and the
lines it recognises become control points the alignment is re-warped onto —
independent evidence of *when*, from a pass that is not bound to the lyrics.

The two drafts, the first pass and the re-warped one, are then merged. The
one leaving fewer regions in silence is kept, and the other can still give it
the lines it places better. Where both drafts start a line within a second of
each other, the line stays as it is. Each run of lines between two such
lines is a block, and goes as a whole to the draft with fewer regions there
in silence or piled up at the minimum length; on a tie, to the draft whose
regions cover more singing. A block only moves if it fits between its
neighbours, so the order of the lines never changes, and a song the first
pass got right is left alone.

Here is one default run on one song, "What Remains", step by step. Each lane
is one stage on the song's time axis, as `--debug` shows them, and each line
is coloured by how far its start is from the corrected SRT:

![One default run of "What Remains" with large-v2, step by step. 1: the
alignment places lines 1 to 9 right; after line 9 come 37 seconds of music,
and lines 10 to 17 are crammed into it, every later line 40 seconds early or
more, 29 lines more than 5 s off. 2: the free transcription hears the lines
at their real times. 3: 33 of the 38 lines match a heard line by their text,
each match a control point. 4: the re-warp moves each line to its control
point, the others in proportion between their neighbours. 5: the re-warped
draft has 6 regions in silence against 16, so it is kept. 6: trimming pulls
the edges in to the singing; 2 lines are left to re-place, against 29. 7: the
merge takes lines 6 and 7 from the first pass, which has them within a second
of the corrected SRT where the re-warp has them 1.5 and 1.6 s early; 2 lines
are left to re-place.](docs/images/anchoring-example.svg)

What the second pass gains, on the 72 songs, measured against a `--quick` run
of the same model:

| regions to re-place, 72 songs | `--quick` | default | fewer with the default run |
|---|---|---|---|
| `large-v2` | 766 | 143 | 623, or 81% of 766 |
| `large-v3` | 682 | 211 | 471, or 69% of 682 |

With `large-v2` the default run removes between 73% and 87% of the regions
to re-place on each of the six albums; with `large-v3`, between 51% ("Letter
45", 49 → 24) and 86%. On a single song it is often all or nothing: with
`large-v2`, "Mike on the Floor" went from 34 regions to re-place to 0, "Love
Attack" from 31 to 0, and "Same Name" from 42 to 4.

Five drafts were worse than `--quick`: "Denial of Love" (6 → 7) and "Wake Up
Tired" (2 → 7) with `large-v2`; "Wall Against My Back" (12 → 15), "Mike on
the Floor" (2 → 7) and "Dark, Deep, Surface" (0 → 1) with `large-v3`. The
merge judges a block by counting, and a close count can go the wrong way. On
"Wake Up Tired", lines 31 to 39 were within half a second in the first pass
and 2 to 7 s early in the re-warp, but 4 of the first pass's regions there
counted as in silence against 3, so the block went to the re-warp. Where a
draft looks wrong, compare it with a `--quick` draft, which is the first
pass.

`--quick` skips the second pass, which halves the time (about 45 seconds a
song on an M-series CPU, against about two minutes):

```sh
uv run srt_generator vocals.wav lyrics.txt -o song.srt --quick
```

Until 2026-11-29 anchoring was the opt-in `--anchor`; that option is gone.
Details, and the experiments that ruled out the simpler alternatives, are in
[docs/how-it-works.md](docs/how-it-works.md).

Two things it cannot fix: a song the transcript cannot hear either (then there
are no control points to work from), and numbers written as digits — `87` in
the lyrics file is matched as digits but sung as *eighty-seven*. Spelling them
out helps on average, though it made one song worse; see
[docs/how-it-works.md](docs/how-it-works.md).

## The model: `large-v2`

Since 2026-12-08 the default model is whisper `large-v2`, not the newer
`large-v3`. Anchored, as every run is by default, it leaves fewer regions to
re-place and more lines already right, at the same speed:

| default runs | `large-v3` | `large-v2` |
|---|---|---|
| re-placed, 34 songs | 70 | 49 |
| re-placed, 38 other songs | 141 | 94 |
| already right, all 72 | 1284 | 1726 |

More lines were already right on all six albums, and fewer re-placed on four
of them; on the other two the counts were level. It is not better on every
song: it left fewer regions to re-place than `large-v3` on 31 songs and more
on 17, which is what `--second-model` is for.

With `--quick` the case is weaker: on the 72 songs, a `--quick` run with
`large-v2` left more regions to re-place than with `large-v3` (766 against
682), though still more lines already right (1438 against 1139). Anchoring
helps `large-v2` much more. For quick drafts, `--model large-v3` may suit
better.

## A second opinion from another model (`--second-model`)

`--second-model` makes a second draft with another model, anchored like the
first, and merges the two drafts the way anchoring merges its own: the one
leaving fewer regions in silence is kept, a tie keeping the `--model` draft,
and the other gives it each block of lines it places better.

```sh
uv run srt_generator vocals.wav lyrics.txt -o song.srt --second-model large-v3
```

`large-v2` and `large-v3` fail on different songs, so each is a useful second
opinion for the other. On the same 72 songs, runs with `--second-model
large-v3` left 100 regions to re-place, against 143 for default runs of
`large-v2` and 211 for default runs of `large-v3`, with as many lines
already right as `large-v2` alone (1724 against 1726). 20 songs came out
better, "Going Circle" the most (21 → 5), and 9 worse, "1 Hour Delay" the
most (8 → 12). All the changes were on songs whose `large-v2` draft warned:
on those 52 songs it left 97 regions to re-place against 140, and on the
other 20 it changed nothing.

Until v1.5.0 it kept one of the two drafts whole. On the same runs that left
126 regions to re-place, with fewer lines already right (1670).

It needs a lyrics file and doubles the time, to about four minutes a song,
so it is best kept for a song whose draft warns of a lost alignment. With
`--debug`, each model's draft shows as its own lane, and the merge as the
final one.

### A model trained on your own songs

`--second-model` also takes a whisper checkpoint fine-tuned on your own
corrected songs, made with the tools in `tools/train/`. This was tried from
2026-11-14 to 2026-12-04, on up to 109 songs, and a stock model does better.
On the 34 songs, runs with `--model large-v3 --second-model large-v2` left 79
regions to re-place, against 91–96 with one of three trained models as the
second model, and more lines were already right (runs of the time, when
`--second-model` kept one draft). A trained model helps only
by failing on different songs; on the songs it was trained on, it did no
better than `large-v3`. The annex of
[docs/how-it-works.md](docs/how-it-works.md#annex-a-model-trained-on-the-singer)
has the record. The steps are kept for completeness; the model file (3 GB) is
not in git.

The songs were kept in separate sets, so that no model was ever scored on a
song it was trained on, except in one last check made on purpose:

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
what the drafts are for.](docs/images/song-sets.svg)

1. One folder per album, with `<name>.wav` (a dry vocal stem) beside
   `<name> - fixed.srt` (the SRT as corrected in player_editor). The stem
   must start where the published song starts: a sync signal cut from the
   song but not from the stem shifts every line, which `stem_check.py`
   reports as one constant offset.
2. Write the lyrics files:
   `uv run python tools/srt_to_lyrics.py <folder>/*" - fixed.srt" --strip-suffix " - fixed"`
3. Check every album, and fix what is reported before training on it. A
   misplaced region only skews a measurement, but in training data it teaches
   the model something false:
   ```sh
   uv run python tools/audit_corpus.py <folder>
   uv run python tools/train/stem_check.py <folder>...
   ```
4. Cut the songs into training windows, then train on the Mac's GPU (about 25
   minutes and 22 GB for 109 songs; keep the laptop plugged in):
   ```sh
   uv run python tools/train/prepare.py <folder>... -o tmp/train/train.npz
   uv run python tools/train/train.py tmp/train/train.npz -o tmp/models/singer.pt
   ```
5. Measure before trusting it, on albums kept out of training:
   `tools/train/evaluate.py` drafts them with a model (single pass, or
   anchored with `--anchor`), and
   `tools/train/score.py` compares the drafts with the corrected SRTs.

Numbers are spelled out for training as they are sung, and words sung
differently from how they are written go in the `SUNG` table of
`tools/train/prepare.py`.

## Seeing what happened (`--debug`)

When a draft is wrong, the SRT only shows the end of the pipeline. `--debug`
writes a self-contained HTML timeline beside it — the voiced audio and every
stage on one time axis, each region hovering to show its index, times and
text, and the lines the aligner failed outright marked in red.

```sh
uv run srt_generator vocals.wav lyrics.txt -o song.srt --debug
```

Open `song.debug.html` in a browser. Where a lane stops lining up with the
voiced lane is where the alignment went wrong, and which lane it happens on
tells you which stage did it.

## Silence trimming

Region edges are snapped back to the actually-voiced audio (RMS gate,
`--trim-db`, default −40 dB; `--no-trim` disables). Edges only ever
shrink — within a region the tool errs on the side of keeping audio:
dragging an edge in in player_editor takes seconds, while a region that
skipped real singing is much harder to spot and repair.

For the same reason `--max-gap SECONDS` (close a region at its first
internal silence longer than that) is **off by default and experimental**:
when the aligner slips on repeated lines it can cut on the wrong side of
a silence and drop covered singing. Prefer the duration cap below, which
cannot silently swallow a whole line.

## Region length cap

Aligners stretch a line's end towards wherever the next line starts, so
a line before an instrumental break comes out tens of seconds long.
`--max-duration` (default **5 s**, about one sung line; `0` disables)
bounds that: a region only looks for singing within the cap and closes
on the last voiced frame it finds there, falling back to a hard cut at
the cap when nothing else bounds it.

Raise it for songs with long held phrases; the cost of a cap that is
too low is a region that ends early and needs its end dragged out again
in player_editor.

## Overlaps

The final pass guarantees the timings player_editor expects: regions are
strictly ordered, never overlap (it reads one flat list of alternating
start/end timings — an overlap scrambles which line is highlighted), and
every region is at least `--min-duration` long. Overlaps are resolved by
shaving the earlier region's end, since that is the side the aligner
stretched; a start is only pushed forward when the end cannot be shaved
without collapsing the region.

## Lyrics file format

Plain text, **one line per SRT entry**, in singing order, **fully expanded**
— write the chorus out at every repetition, no `(chorus)` markers. Blank
lines are ignored.

## Notes for Apple Silicon

`--device auto` (the default) runs everything on CPU. This is deliberate:
htdemucs has a conv layer that exceeds the MPS backend's output-channel
limit (`NotImplementedError: Output channels > 65536`), and torch's
`PYTORCH_ENABLE_MPS_FALLBACK` does not rescue it — the fallback only covers
unimplemented ops, not size limits. The M-series CPU handles both models at
usable speed. `--device mps` exists if a future torch lifts the limit.

## Known limits

Screamed/growled vocals, heavy vocoder or extreme autotune, and dense
overlapping vocals (choirs, call-and-response) will still need real manual
work in player_editor. Typical pop/rock material aligns within a couple
hundred milliseconds per line.
