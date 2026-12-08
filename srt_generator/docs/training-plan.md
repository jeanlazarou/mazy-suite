# Plan: teach the aligner one singer's voice

Status: **closed, 2026-12-08.** A stock model does better than any trained
one: `large-v2` is the default model since then, with `--second-model
large-v3` for a draft that warns; see [The end: a stock model does
better](#the-end-a-stock-model-does-better). Three runs were measured, on 26,
78 and 109 songs. The better-of-two rule this plan led to ships as
`--second-model` (2026-11-27). Written 2026-11-13.

## The idea

srt_generator aligns lyrics with whisper `large-v3`, a model trained mostly on
speech. Every song it is used on here has the same singer. The corrected SRTs
that come out of player_editor are timed text over audio, which is the format
whisper is trained on. So the corrected songs can be used to fine-tune the
model on this one voice, and the fine-tuned model can then draft the songs
that have no SRT yet.

What exists:

| | albums | songs | use |
|---|---|---|---|
| measured corpus (Chapter 22, 95%, Nothing New) | 3 | 38 | **test set**, baselines already known |
| timed by hand, never trained on (Survive, Confusing Revenge, part of Letter 45) | 3 | 34 | **check set**, added from 2026-11-20 |
| other albums with an SRT | 11 | about 130 | **training set** |
| albums without an SRT | 24 | about 300 | where the gain is spent |

The song counts for the last two rows are estimates at 12 songs per album.

## What it can and cannot fix

It targets the songs the model cannot hear. On "Into Chaos" the free
transcript matched 22 of 32 lines, and on "Still In Debt" anchoring changed
nothing. A model adapted to the voice should do better on both passes.

It will not fix:

- audio that is missing ("Bride");
- digits in the lyrics, which are fixed by spelling them out;
- the rule that the aligner must place every line somewhere. Blocks of lines
  lost at a long silence may survive. This is the main uncertainty, and the
  experiment is how to find out.

## Step 0. Inventory of the 11 albums

Three facts per album decide whether and how it can be used:

1. **Stem or mix.** Is there a clean vocal stem, or only the finished mix?
   Albums with only a mix are separated once with demucs (CPU, cached, an
   overnight job) and marked as such.
2. **How the SRT was timed.** Regions edited to sit on the singing are usable.
   Regions that open early so the line can be read ahead are not, unless the
   offset is constant and can be removed.
3. **Who sings.** Songs with a second voice, or two voices overlapping, are
   left out, as the two-voice song was in the measured corpus.

Also list any song that appears on both a training album and a test album
(a re-recording, a rework). It is removed from training, otherwise the test
is partly a memory test.

## Step 1. Build and audit the training set

- One folder per album: `<name>.wav`, `<name> - fixed.srt`, and `<name>.txt`
  from `tools/srt_to_lyrics.py`.
- Run `tools/audit_corpus.py` on every folder and fix what it reports before
  anything else. A spurious line or a muted track only skews a measurement;
  in training data it teaches the model something false.
- Check each stem is time-aligned with its SRT (first and last region on
  voiced audio).
- Cut each song into windows of at most 30 s, cutting only in the gaps between
  lines, each window paired with its lines and their start and end times.
  Windows that contain long silence are kept: silence with no text is what the
  model most needs to see.

New script: `tools/train/prepare.py`.

## Step 2. A short test run on the Mac

Before the real experiment, a run of a few minutes on one album, to answer
three questions:

1. **Speed and memory** on the M5 Max (48 GB) GPU, to size the full run.
2. **The round trip works.** The trained model must load in stable-ts and
   still produce an alignment. Alignment reads specific attention heads of the
   model; training changes the model around them, so this is checked first,
   on a song that aligns perfectly today ("Cucumber Party", "Dark, Deep,
   Surface"). If the heads stop working after training, the plan stops here
   or changes.
3. **Determinism.** The same song aligned twice with the trained model gives
   the same draft.

Method: LoRA adapters on `large-v3`, trained with Hugging Face transformers on
the GPU, merged and converted to the format stable-ts loads. The training
tools get their own environment under `tools/train/`, so the pipeline's
pinned torch is not touched. Alignment itself keeps running on the CPU.

## Step 3. The experiment

Train on the 11 albums. Test on the 3 measured albums, which the model never
sees. One training run.

If the 11 albums are not ready, a smaller version is possible with the 3
measured albums alone: train on two, test on the third, three times. It has a
quarter of the data, so a negative result there would not settle anything.

### What is measured

Drafts for all 38 test songs are regenerated with the trained model, default
flags, then again with `--anchor`, and compared with
`tools/compare_srt.py --corpus`. Baselines, from how-it-works:

| album | re-placed today | with `--anchor` |
|---|---|---|
| Chapter 22 | 72 of 501 (14%) | not measured |
| 95% | 218 of 593 (37%) | 95 (16%) |
| Nothing New | 142 of 506 (28%) | 123 (24%) |

Per song: regions already right, nudged, dragged, re-placed; collapsed runs;
lines the aligner failed; lines the free transcript matched.

### What counts as success, decided now

Two fitted thresholds in this project already broke on fresh data, so the
criterion is fixed before the run:

- re-placed regions fall on **each** of the three albums, and
- no song that needed 3 re-placements or fewer today needs more than 5 after,
  and
- "already right" does not fall on any album.

The second and third lines matter as much as the first. Silero VAD rescued
"Lost" and destroyed "Visits of Secrets"; a model that does the same is a
trade, not a win.

Two songs are watched separately: "Into Chaos" and "Still In Debt". They are
the ones the current tool cannot do at all. If they improve, the cause of
their failure was the model not hearing the voice. If they do not, it is
something else, and that is worth knowing too.

## Step 4. Depending on the result

**It works.** The trained model becomes an option of the tool (a flag naming
the model file; the file itself stays out of git). Drafts for the 24 untimed
albums are made with it. Each newly corrected album is added to the training
set and the model is retrained from time to time, always keeping the three
test albums out.

**It works on the transcript only.** Possible: fine-tuning is known to improve
recognition more surely than alignment. Then the trained model is used for the
`--anchor` pass only, and the original for alignment.

**It does not work.** It is written up in how-it-works under "Experiments that
did not work", with the numbers, and the cheap alternatives are what remains:
a per-singer `--max-duration` from the line lengths of 14 albums, and the
warning from the failed-line count.

## Updating how-it-works.md

Nothing goes into the document before it is measured, and every figure quoted
comes from drafts regenerated at that moment. With that rule, the places that
will change:

| section | change |
|---|---|
| **Open questions** | Now: add "adapting the model to the singer" with a link to this plan. Later: the answer. If the two hardest songs improve, "What makes the aligner drop a block" gets its first real evidence. |
| **The corpus** | The 11 albums are described as a training set, kept apart from the 38 test songs: how many songs, stems or separated mixes, recording years. |
| **new section, after "The draft its author threw away"** | "A model trained on the singer": method in a few paragraphs, the before and after table per album, the songs that got worse, the two watched songs. |
| **Experiments that did not work** | Receives the result if it fails, or the parts that failed (for example a variant that hurt clean songs). |
| **What to actually do** | A new first step if a trained model exists; step 4 ("stop") rewritten if the hardest songs become possible. |
| **What is not yet measured** | "One artist, all from 2026" changes: the training set covers other years. Still one artist, and now deliberately so. |
| **Forced alignment** | One paragraph: the model can be a fine-tuned one, and what was checked about its attention heads. |
| **README** | The new flag, and how to retrain. |

The claim that will need the most care is generality. A model trained on one
singer says nothing about other singers, and the document should say that the
method transfers (correct your drafts, train on them) while the model does
not.

## Results so far

### Run 1, 2026-11-14: two albums of training

`singer-v1`: LoRA rank 16 on every attention layer, 3 epochs, learning rate
1e-4, trained on "Do U Hear Me" and "Unnamed" (26 songs, 159 windows, 64 min
of audio). 7.3 min on the M5 Max GPU, 22 GB. Tested on the 38 songs of the
three measured albums, with numbers spelled out in the lyrics for both models
(`tools/train/evaluate.py`), drafts regenerated for both.

Practical checks all passed: a model saved and loaded unchanged reproduces
today's drafts byte for byte, a trained model gives the same draft twice,
and the held-out loss fell 28% (text only) and 17% (with timestamps).

Re-placed regions (> 5 s), `compare_srt.py` measure:

| album | today's model | trained | better of the two per song |
|---|---|---|---|
| Chapter 22 | 93 | 98 | 91 |
| 95% | 179 | 200 | 164 |
| Nothing New | 140 | 128 | 108 |
| already right, all 38 | 611 | 592 | 617 |

**The trained model alone fails all three criteria.** It rescued four songs
and wrecked three clean ones:

| rescued | today | trained | | wrecked | today | trained |
|---|---|---|---|---|---|---|
| Still In Debt | 30 | 1 | | Mike on the Floor | 2 | 35 |
| Magazine Her Face | 24 | 4 | | Nightlife | 2 | 22 |
| Wake Up Tired | 17 | 4 | | Walking by Myself | 4 | 21 |
| Glass Door | 15 | 3 | | | | |

This is the shape of the Silero VAD experiment in how-it-works again: a
change that rescues a broken song breaks a correct one. A modest change to the
model reshuffles which songs collapse, which says the block failures are
sensitive to small perturbations rather than tied to something in the song.

**Keeping the better of the two drafts** with the rule `--anchor` already uses
(fewer regions in silence; not fitted here) cuts re-placements from 412 to
363 and hurt one song, "Never Recover" (13 to 23). It missed the "Magazine Her
Face" rescue. It still fails the third criterion on Chapter 22, already
right 227 to 222. And it was chosen after seeing the results, so it needs
confirming on songs that played no part in choosing it.

**Spelling digits out helps on average, and is not free.** Over the 38 songs
re-placements went from 434 to 412 with today's model. "Into Chaos" went from
30 to 11 and "City to City" from 42 to 20. But "Rumors Today" went from 15 to
36 with "6:30" written "six thirty" — which is how it is sung. The spelled
text was right and the draft got worse, so this is not a mismatch between
text and singing. It is the same sensitivity as above: a small, correct change
to the input moved where the aligner loses the song. how-it-works currently
says spelling out "removes the hazard", which is too strong.

**Baseline check.** Every song whose lyrics did not change reproduced its old
draft byte for byte, except "Going Circle" (the old draft predates its
realignment, as how-it-works records) and "Second Debt" (different file, same
score).

Not done, deliberately: tuning the learning rate, epochs or rank against these
38 songs. That would fit the test set, the mistake how-it-works records twice.

### Run 2, 2026-11-18: six albums of training

`singer-v2`: the settings of run 1, unchanged, trained on six albums: "Do U
Hear Me", "Unnamed", "Of No Return", "Couldn't Make", "Shadow Worlds" and
"Subway Conversations" (78 songs, 438 windows, 2658 lines, 175 min of audio).
20 min on the GPU, 22 GB. Since nothing was tuned between the runs, the
difference between them is the data. The held-out loss fell 41% (text only)
and 21% (with timestamps), against 28% and 17% in run 1.

Before training, every album was checked with `audit_corpus.py` and
`tools/train/stem_check.py`, and the singer fixed what they found: a song timed
1.4 s early, leftover regions with no text, voice-overs left in a stem,
missing lines. "A Million Bucks" shares its refrain with the test song "Tender
Face" but is sung to a different melody, so it was kept. "Tender Face" has 2
re-placed regions with every model, so nothing leaked.

Re-placed regions (> 5 s), on the same 38 songs with the same spelled lyrics:

| album | today's model | singer-v1 | singer-v2 | better of today and v2 |
|---|---|---|---|---|
| Chapter 22 | 93 | 98 | 48 | 40 |
| 95% | 179 | 200 | 199 | 161 |
| Nothing New | 140 | 128 | 129 | 102 |
| all 38 | 412 | 426 | 376 | 303 |
| already right, all 38 | 611 | 592 | 582 | 640 |

**The trained model alone still fails all three criteria.** It halves Chapter
22, but 95% gets worse, "already right" falls on all three albums, and four
clean songs collapse: "No Love Guarantee" 2 → 36, "Needless Days" 3 → 29,
"Mike on the Floor" 2 → 28, "Megaphone" 3 → 11.

**The better of the two drafts passes two criteria and misses one by one
song.** Re-placed regions fall on every album (412 → 303, −26%) and "already
right" rises on every album (227 → 238, 185 → 189, 199 → 213). The one clean
song it hurts is "Megaphone", 3 → 11: the trained draft's misplaced lines sit
on other singing, where a count of regions in silence cannot see them. Two
rescues are lost because the drafts tie on silence and the rule then keeps
today's: "Magazine Her Face" (24; the trained draft has 0) and "Glass Door"
(15; 8). Changing the tie-break to catch these two would fit the rule to these
songs.

**Some outcomes repeat across the runs, others flip.**

| song | today | v1 | v2 |
|---|---|---|---|
| Still In Debt | 30 | 1 | 1 |
| Mike on the Floor | 2 | 35 | 28 |
| Into Chaos | 11 | 11 | 11 |
| Rumors Today | 36 | 36 | 3 |
| Lost | 20 | 19 | 2 |
| Nightlife | 2 | 22 | 3 |
| No Love Guarantee | 2 | 1 | 36 |
| Needless Days | 3 | 3 | 29 |

The two watched songs now have answers. "Still In Debt" is rescued by both
trained models, so it failed because the model did not hear the voice. "Into
Chaos" is not helped by either (11 after its digits were spelled out), so what
remains there has another cause. The songs that flip between v1 and v2 confirm
the run 1 finding: most block failures move with any small change to the
model.

Still open: the better-of-two rule was picked after run 1 on these same 38
songs. Run 2 is a new model, so it is partly a check, but the rule still needs
songs that played no part in choosing it.

### Check on fresh songs, 2026-11-20: "Survive" and "Confusing Revenge"

Two albums took no part in training or in choosing the rule: "Survive" (13
songs, 454 regions, timed by hand in 2024) and "Confusing Revenge" (13 songs,
519 regions, timed by hand for this check). Both were audited and stem-checked
like training albums, drafted with today's model and with `singer-v2`, and
scored with `tools/train/score.py`:

| | today's model | singer-v2 | better of the two |
|---|---|---|---|
| re-placed, Survive | 111 | 95 | 93 |
| re-placed, Confusing Revenge | 110 | 128 | 102 |
| re-placed, both | 221 | 223 | 195 (−12%) |
| already right, both | 385 | 363 | 388 |

**The better of the two passes all three criteria on each album:** re-placed
falls, "already right" does not fall, and no clean song gets worse. Across
the 26 songs it never kept a draft worse than today's. It kept the trained
draft in five songs, all improvements: "Tampered Feelings" 11 → 0, "Crazy Boy"
11 → 3, "Brother" 7 → 3, "All Eyes on You" 2 → 0, "Whispered Moments" 1 → 0.
It missed two, where the trained draft had more regions in silence: "Insane"
(25; trained 17) and "Pyramid of Pain" (10; 7).

**`singer-v2` alone is no better than today's model on fresh songs:** 223
re-placed against 221, and "already right" falls on both albums. Its value is
as a second opinion: it fails on different songs from today's model, and the
silence count picks between the two well.

The gain is smaller than on the test set (−12% against −26%), as expected for
a rule that was chosen after seeing the test set. On the test set it hurt one
song ("Megaphone"); on fresh songs it hurt none.

### Check on 34 fresh songs, 2026-11-29: with anchoring

The check set grew by the eight songs of "Letter 45" that were timed by hand:
"3 AM", "Day 7", "Do You Think About Me", "Inside Conversations", "Touch the
Line", "Pictured", "Summer Voice" and "Wall Against My Back". The album's
five songs corrected from drafts go to training instead (see [Data for run
3](#data-for-run-3)).

All 34 check songs were drafted with each model, with and without `--anchor`
(`tools/train/evaluate.py --anchor`), and each pair of drafts was compared by
the same rule:

| re-placed (> 5 s) | today's model | better of the two | today's, anchored | better of the two, anchored |
|---|---|---|---|---|
| Survive | 111 | 93 | 54 | 52 |
| Confusing Revenge | 110 | 102 | 28 | 14 |
| Letter 45 | 49 | 39 | 46 | 30 |
| **all 34** | **270** | **234 (−13%)** | **128 (−53%)** | **96 (−64%)** |
| already right, all 34 | 528 | 549 | 543 | 580 |

Against the three criteria, measured from today's single-pass draft, the
better of the two anchored drafts passes the first two on every album:
re-placed falls on each, and no clean song goes above 5 ("On Love Row", 2 to
14 with `singer-v2` alone, is never kept). It fails the third on one album:
"already right" falls on "Letter 45" by 4 regions, 143 to 139.

One song is made worse, "Touch the Line", from 6 re-placed to 11, by
anchoring with either model: the song is nearly all one repeated line, and
the transcript's lines were matched to the wrong repetitions.
[how-it-works.md](how-it-works.md#both-second-opinions-together-on-fresh-songs)
has the details.

A variant that took control points only from lines sung once was drafted on
the same 34 songs (`tmp/eval/unique`). It was much worse — 271 re-placed
anchored, 221 for the better of the two — and was reverted.

**Result:** anchoring is the default since 2026-11-29 (`--quick` skips it),
and `--second-model` anchors its draft too. So from run 3 on, models are
compared with anchoring on both sides: `singer-v3` is kept only if
`--second-model` with it leaves fewer re-placed regions on the 34 check songs
than with `singer-v2` (96), and no clean song gets worse.

### Data for run 3

- **"Letter 45" for training:** "Dropped From the Top", "Ashes of a Dream",
  "Empty Room", "Mess Again" and "Shadow Love". All five are audited and
  stem-checked, with their texts corrected to what is sung where whisper's
  transcript disagreed.
- **"Ashes of a Dream" shares ten lines of lyrics with "Bride"** on "Nothing
  New", which is in the test set. The vocal line is very different, so it is
  kept in training, as "A Million Bucks" was beside "Tender Face"; watch
  "Bride" when `singer-v3` is scored on the test set.
- **"Shadow Love", entry 64**, is a fade-out at −48 dB. It is sung, and kept.
- **"And in the Meantime" and "Office Cleaner"**, 13 songs each, timed by
  hand in 2023–2024, ready since 2026-12-04:
  - six stems still carried the sync lead-in that was cut from the published
    songs, so their SRT copies were shifted later to match the stem: "Choose
    Lose" +5.24 s, "Healing Melody" +1.08 s, "Hear Them Playing" +0.72 s,
    "The Old School" +2.04 s, "Desk 5" +2.96 s, "Fears Again" +2.38 s. The
    unshifted copies are in `tmp/backups`;
  - removed from the copies: the composer markers `[1]`–`[6]` of "Agreed
    4U", and the lines nobody sings in the stem in "Fears Again", "Inveterate
    Flirt" and "Witness of Happiness". "The Promotion" gained a
    "(vocalizations)" line;
  - "Closed Account", entries 12–15, are whispered, and kept;
  - new `SUNG` entries for the years, "Y2K", "5AM" and "3rd", and a rule
    for "$5" ("five dollar").
- **Four more albums** with hand-made SRTs are waiting for their stems to be
  exported.
- **The check songs of "Letter 45"** are linked from `tmp/checks/Letter 45`,
  so the evaluation tools see them without the training songs beside them.

### Run 3, 2026-12-04: 109 songs of training

`singer-v3`: the settings of runs 1 and 2, unchanged, trained on the six
albums of run 2, the five training songs of "Letter 45", "And in the
Meantime" and "Office Cleaner" (109 songs, 615 windows, 3763 lines, 247 min of
audio). 25 min on the GPU, 22 GB. One line was left out, longer than a
window: the 34 s "(vocalizations)" of "Boys Don't Cry". The held-out loss fell
43% (text only) and 22% (with timestamps), against 41% and 21% for
`singer-v2`.

On the 34 check songs, every draft anchored, as `srt_generator` drafts by
default:

| re-placed (> 5 s) | today's model | singer-v2 alone | singer-v3 alone | better of today's and v2 | better of today's and v3 |
|---|---|---|---|---|---|
| Survive | 54 | 64 | 53 | 52 | 52 |
| Confusing Revenge | 28 | 65 | 27 | 14 | 14 |
| Letter 45 | 46 | 35 | 17 | 30 | 25 |
| **all 34** | **128** | **164** | **97** | **96** | **91** |
| already right, all 34 | 543 | 559 | 578 | 580 | 577 |

**`singer-v3` is kept, by the rule set on 2026-11-29.**
`--second-model` with it leaves 91 re-placed regions against 96 with
`singer-v2`, and no clean song goes above 5. The two checks below show that
a difference this small between two trained models is chance.

The gain is all on "Letter 45", whose other five songs are now in training.
On the two albums the model has never heard, the better of the two drafts is
exactly where it was, 52 and 14.

Alone, it scores better than today's model here, 97 re-placed against 128
(`singer-v2`: 164), but it still breaks clean songs on its own ("Same Name" 2
→ 10, "Paint Your Smile" 2 → 6), and the silence count keeps today's draft on
both. So it stays the second model.

**"Touch the Line" is lost on a tie.** `singer-v3`'s anchored draft has 0
re-placed regions, today's has 11, and both leave 1 region in silence, so the
rule keeps today's. A tie that kept the trained draft would save this song
and "October 10" (2 → 1), and cost "Same Name" (2 → 10, a clean song), "Love
Attack", "On Love Row" and "Know the Time" (one each): 1 region better in
total, and one clean song broken. The tie-break stays.

The test set, single pass as in runs 1 and 2:

| re-placed (> 5 s) | today's model | singer-v2 | singer-v3 | better of today's and v2 | better of today's and v3 |
|---|---|---|---|---|---|
| Chapter 22 | 93 | 48 | 63 | 40 | 39 |
| 95% | 179 | 199 | 184 | 161 | 153 |
| Nothing New | 140 | 129 | 135 | 102 | 97 |
| **all 38** | **412** | **376** | **382** | **303** | **289** |
| already right, all 38 | 611 | 582 | 557 | 640 | 640 |

The better of the two hurts no clean song now: "Megaphone", the one
`singer-v2` broke, has 9 regions in silence in `singer-v3`'s draft and is not
kept. It makes one bad song worse: "Into Chaos", 11 → 28, where the trained
draft's lost lines sit on other singing again.

"Bride" goes from 5 re-placed regions to 0 with `singer-v3` (4 with
`singer-v2`). The four lines it rescues are "Ashes" and "Ashes of a dream",
the words of "Ashes of a Dream", now in training; see the first check below.

### Two checks of run 3, 2026-12-04

**One song fewer.** `singer-v3` was trained again without "Ashes of a Dream"
(108 songs, same settings) and the test set drafted with it:

| re-placed (> 5 s) | singer-v2 | singer-v3 | singer-v3 without "Ashes of a Dream" |
|---|---|---|---|
| alone, all 38 | 376 | 382 | 371 |
| better of today's and it, all 38 | 303 | 289 | 266 |

The two v3 models differ by one song of 109, and 18 of the 38 test songs
change between them: "Feelings for Sale" 27 → 6, "No Love Guarantee" 8 → 36,
"Mike on the Floor" 3 → 12, "Glass Door" 18 → 9. The model trained on one
song fewer gives the best pair of the three. **So the gaps between
`singer-v2`, `singer-v3` and this model are chance from one training run to
the next, on the test set and on the 34 check songs alike.** Telling two
training sets apart would take several runs of each.

"Bride", lines 33–36, are 35 s out again without "Ashes of a Dream", as with
`large-v3`, `singer-v1` and `singer-v2`; only the model trained on that song
places them. The shared lyrics are the likely cause, but with half the songs
moving between two runs, one pair of runs does not prove it. In "Ashes of a
Dream" itself the same lines are right with all three models, `large-v3`
included: those words are hard only in the audio of "Bride".

**The training songs.** Two albums `singer-v3` was trained on, drafted in a
single pass:

| re-placed (> 5 s) | today's model | singer-v3 | better of the two |
|---|---|---|---|
| Office Cleaner | 91 | 101 | 55 |
| Do U Hear Me | 189 | 193 | 139 |
| **both, 26 songs** | **280** | **294** | **194 (−31%)** |
| already right, both | 301 | 279 | 333 |

**On the songs it was trained on, `singer-v3` alone is worse than today's
model**, and it breaks some of them: "First Year" 1 → 28, "Strange World" 6 →
36. The likely reason, not measured: training teaches the model to write a
window's text and line times, while the aligner reads its timings from a few
attention heads chosen for `large-v3`, which training changes without
teaching them anything about timing. What it brings is a different
set of failures, and the silence count picks between the two drafts: −31%
here, as on songs it never heard.

**Result:** a trained model helps as a second opinion, and any of the three
helps about as much. More training data is not, on this evidence, where a
gain will come from.

### The end: a stock model does better

If a trained model helps only by failing on different songs, a different
stock model might do as well. `large-v2` was drafted on the 34 check songs
and the 38 test songs, anchored, and scored like the trained models:

| re-placed (> 5 s) | today's model | better of today's and singer-v3 | better of today's and large-v2 | large-v2 alone | better of large-v2 and today's |
|---|---|---|---|---|---|
| 34 check songs | 128 | 91 | 79 | 82 | 62 |
| already right, 34 check songs | 543 | 577 | 663 | 843 | 793 |
| 38 test songs | 292 | | | 219 | 160 |

As the second model, `large-v2` beats every trained model, and on its own it
beats `large-v3` on both sets. Since 2026-12-08 it is the default model, and
`--second-model large-v3` is the suggestion when a draft warns;
[how-it-works.md](how-it-works.md#a-different-stock-model-large-v2) has the
details. The four albums still waiting are not needed for training.

What the plan bought is still in use: the corrected check songs, the
measuring tools in `tools/train/`, and the better-of-two rule behind
`--second-model`. The trained models stay in `tmp/models`, out of git.

## Risks

- **Too little data.** About 4 hours of singing is small. LoRA limits how far
  the model can move, which protects against overfitting and also caps the
  gain.
- **Training labels are line-level.** Timings inside a line are not taught.
  That matches what the tool outputs, one region per line.
- **Separated stems.** If the training albums are demucs output and the test
  albums are clean stems, the test underestimates the gain, or the model
  learns demucs artefacts. The inventory in step 0 says how big this is.
- **Memorised lyrics.** The trained model may write lines from old songs when
  transcribing a new one. Harmless for alignment, where the words are given;
  it could cost anchoring some control points. Measured by the transcript
  match count.
