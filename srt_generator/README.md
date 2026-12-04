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
  transcription of the same audio and re-warped onto the lines it recognises,
  when that leaves fewer lines in silence. `--quick` skips it.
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
(whisper large-v3 ~3 GB, htdemucs ~300 MB) into `~/.cache`.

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
  Re-running with --second-model (a model trained on your own songs) repairs some of these; see docs/how-it-works.md
```

Read it as *look here*, not as a verdict — a draft with no warning can still
have lines a second or two out, and that is normal nudging work. The last line
suggests whatever the run did not try.

## Anchoring, and `--quick`

With a lyrics file, every run makes a second pass. The audio is also
transcribed freely, the transcript is matched against your lyrics, and the
lines it recognises become control points the alignment is re-warped onto —
independent evidence of *when*, from a pass that is not bound to the lyrics.
Both drafts are then compared, and the one leaving fewer regions in silence is
kept, so a song the first pass got right is left alone.

On 34 songs from three albums, it cut regions needing to be re-placed from
scratch by 53% (270 → 128). Single songs went from 44 re-placed regions to 4,
and from 25 to 1. It is uneven: on one of the three albums it gained almost
nothing. And it made one song worse, a song built almost entirely on one
repeated line: the transcript's lines were matched to the wrong repetitions.
On a song like that, compare with a `--quick` draft.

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

## A second model, trained on your voice (`--second-model`)

`--second-model` makes a second draft with a whisper model fine-tuned on your
own corrected songs, anchored like the first, and keeps whichever draft leaves
fewer regions in silence — the rule anchoring uses. A tie keeps the `--model`
draft.

```sh
uv run srt_generator vocals.wav lyrics.txt -o song.srt \
    --second-model tmp/models/singer-v3.pt
```

The trained model fails on different songs from `large-v3`, and on its own it
still breaks some songs `large-v3` gets right. That is what makes it a useful
second opinion, and it helps on different songs from anchoring. On the same
34 songs, none of them used in training, `singer-v3` cut re-placed regions
from 128 to 91 on top of anchoring — 66% fewer than a single `--quick` pass
(270); `singer-v2` gave 96, a difference that is chance from one training
run to the next. It needs a lyrics file and doubles the time again, to about
four minutes a song. With `--debug`, the draft that was not kept shows as its own
lane.

### Training the model

The model file (3 GB) is not in git. It is made from your own corrected songs
with the tools in `tools/train/`; [docs/training-plan.md](docs/training-plan.md)
has the method and the measurements.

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
