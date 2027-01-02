# Lyric Desk

Status: M1 (v0.1.0), M2 (v0.2.0) and M3 (v0.3.0) are built.

## What it is

A place to write and try out lyrics over a finished instrumental. You loop a
part of the song, catch the words that come while listening, build lines around
them, and record yourself singing them to hear whether they are worth keeping.

The music is fixed. Lyric Desk never edits it, and never suggests changes to it.

```
instrumental → lyric_desk → lyrics.md entry + draft SRT → player_editor → player
```

## The way of working it serves

- A song starts from a theme, such as "Mike meets Nina for the first time", and
  often one sentence.
- Other words turn up while listening. A word or two come first, and the line
  grows around them.
- Work goes part by part: one part on a loop, then another part, maybe days
  later.
- Ideas are sung and recorded, listened to, thrown away or kept in part, then
  sung again better.

## Ideas it is built on

**Song map.** The sections, bars and beats of the instrumental. Detected first,
then corrected by hand.

**Scrap.** A word, a few words or a sentence with no place in a line yet. It is
either pinned to the moment it came to mind, or loose.

**Line.** One sung line. It may be given a start in the song, and lasts until the
next one.

**Shared words.** Sections can sing the same words, such as a chorus. Changing
them in one place changes them everywhere. This matches `lyrics.md`, which keeps
words without the repeats, while the SRT needs every repeat. Each place keeps its
own timing: in the songs already timed by hand, repeats differ by half a second. A
line may also have other words in one place only, or not be sung there.

**Take.** A recording of your voice over a part. It remembers where it belongs
in the song, and the words as they were when it was sung.

## How a song gets written

1. **Open** an instrumental: drop an audio file on the window.
2. **Write the theme** in the notes: the scene, the characters, the constraints,
   the first sentence.
3. **Check the map.** Listen with a click on the beats. Fix it if needed: *Bar
   starts here*, *Half / double tempo*, move or rename a section.
4. **Loop a part:** a section, or any stretch dragged on the waveform.
5. **Catch words.** While the loop plays, press Enter, type, press Enter. The
   scrap is pinned to the moment you first pressed the key, and the music never
   stops.
6. **Build lines.** Turn a scrap into a line and write around it. Loose scraps
   wait at the side, to be dragged in.
7. **Sing it.** Press R to record over the loop, after one bar of lead-in. Each
   pass becomes a take, so you can sing it five times and choose afterwards.
8. **Listen back,** with or without the instrumental. Delete a take, keep it, or
   keep only the stretch that works. Kept takes play with the song, joined.
9. **Rework.** Loop just the weak stretch and record that again. Older takes stay
   beside it to compare.
10. **Leave, and come back days later.** The song reopens where you stopped, and
    the map shows how far each part has got.

## The screen

```
[ title · play · loop · click · record · save · export ]
[ sections   A verse | B chorus | A verse | C bridge | B chorus ...... ]
[ progress   sung    | words    | scraps  | empty    | words    ...... ]
[ waveform, with bars, and scraps pinned on it ....................... ]
+----------------------------------------------------+-----------------+
| Verse 1 (looping)                                  | Notes           |
|   She counts us in without a word              9   | Mike meets Nina |
|   (scrap) left hand                                |                 |
|                                                    | Loose scraps    |
| Takes                                              |  · first chord  |
|   ★ 3   [====kept====]------      play   delete    |  · late again   |
|     2   --------------------      play   delete    |                 |
+----------------------------------------------------+-----------------+
```

- **Progress** per section is worked out, not set by hand: empty, scraps, words,
  or sung once a take is kept.
- **The number** at the end of a line is its syllable count. When two sections
  share a letter, their verses can be shown side by side to compare counts.
- **Alternatives:** a line can hold several versions of its words. The unused
  ones stay with the song.
- If the words changed after a take was sung, the take says so and can show the
  words it was sung with.

## Recording

- Takes are sketches for judging an idea. The real vocal is still recorded in
  the DAW.
- **Lead-in:** the bar of the song before the part, or a bar of clicks at the very
  start of the song. If the music is already playing, recording starts at once.
- **What becomes a take:** each pass of the loop. A last pass under a second is
  dropped. Changing the loop, the part or the position stops the recording and
  keeps what was sung. A take is stored with up to 1.5 s before and after, so a
  word running past the loop's end can still be kept.
- **Kept takes play joined,** as one voice. Where two overlap, the one kept last
  is heard. They are silent while recording.
- **Silenced stretches:** part of a take can be taken out, and put back. It is only
  marked, never erased, and an older kept take is heard there if there is one.
- **Cut in two:** a take sung over several parts can become two, each with its own
  effects. Effects belong to takes only, never to parts: there is one place to look.
- **Files from elsewhere:** a WAV starting at the song's zero can take the place of a
  take, after cleaning it for instance, or become a new one. The take it replaces goes
  to the deleted ones.
- **Normalized:** every take is brought to the same peak level, in the exported WAV
  too, because a microphone through an ordinary Windows driver often comes in very
  low.
- **Reverb and echo on listening:** each take has its own, because how a voice sounds
  changes how one sings. The echo can follow the song's tempo. A new take starts with
  the ones set last. They are never part of the stored sound or the exported WAV, so the
  DAW gets the voice as it was sung.
- **A take belongs to a moment of the song,** so correcting the map never moves it.
- **Deleting is not final:** deleted takes wait in a list, to be brought back or
  emptied for good. Undo is for words and leaves takes alone.
- **Headphones** are needed, or the microphone picks up the instrumental. The
  app says so before the first recording.
- **Choosing the input:** the app lists the microphones and interfaces the
  browser sees, then the channel to record: left, right or both. A microphone in
  the first input of an interface usually arrives on the left channel only; it is
  recorded as mono, so it plays back in both ears. The choice is remembered.
- **Choosing the output,** so the song plays in the headphones plugged into the
  interface.
- **An input level** shows before and during recording, and warns when it clips.
- The app never plays your voice live, because it would come back late. Hearing
  yourself while singing is left to the interface's own direct monitoring.
- The browser's echo cancelling, noise reduction and automatic level are
  switched off, because they damage singing.
- **Timing:** a recording arrives slightly late. One calibration per input and
  output pair measures the delay, and each take is shifted by it. With an earcup
  against the microphone, the app plays 8 short sounds and finds them in the
  recording; if they are missing or disagree, it says so and stores nothing.
  Until then the browser's own estimate is used, and the take says so. A take can
  also be nudged by hand. Not known yet: whether the delay stays the same from
  one day to the next on Windows. If not, it has to be measured each time.
- **The setup to test with:** a Shure SM58 into a Cakewalk by Roland UA-101 (USB,
  10 inputs, two of them XLR on the front, 8 outputs and a master), headphones on
  the interface, on a Windows laptop. Browsers use the ordinary Windows driver,
  not ASIO, and a DAW that is open may keep the interface to itself.
- Browsers only allow the microphone on `https` pages and on `localhost`.
- Recorded in mono without compression, about 6 MB per minute. Takes that
  are not kept can be deleted in one go.

## Counting syllables

- English, using the CMU Pronouncing Dictionary. Words it lacks are counted by
  rule.
- Any word can be corrected by hand: click the count. The correction is
  remembered. This also covers Greek or invented words.
- A count is information. It never blocks anything.

## Files

- **Song file:** one download (a ZIP, like massembler's `.mass`) with the notes,
  map, scraps, words and takes. It names the instrumental but doesn't contain
  it.
- **Autosave** in the browser, takes included. Several songs can be in progress,
  and the start screen lists them. Clearing the browser's site data deletes them
  all, so the app says how many takes are in no song file yet.
- **Export, `lyrics.md` entry:** shared words once, under a
  `## <title> (<date>) by <authors>` heading with the link and the original title,
  copied to the clipboard. The date starts as the day the song was opened. A later
  section adds only the lines it sings differently. The entry is read back with
  lyrics_book's own parser, and what it would misread is shown. Lyric Desk never
  writes to `lyrics.md`.
- **Export, draft SRT:** every placed line in song order, repeats included, in
  the strict form player_editor expects, to be finished there. A line lasts 1 s
  plus 0.21 s per syllable, as in the lyrics already timed by hand, and stops
  before the next one. Lines without a time are left out and listed.
- **Export, the voice:** a WAV that starts at the song's zero, so it lines up with
  the instrumental in a DAW: one take, or all the kept ones joined as they are heard.

## Technical choices

- Static web app with no server: Vite, React and TypeScript. The instrumental
  and the takes stay in the browser.
- Made for a computer with a keyboard.
- Sections, tempo and beats come from massembler's `audioAnalysis.ts`, reused
  rather than rewritten.
- That analysis finds beats but not the first beat of a bar, and may read a
  tempo as half or double. Its sections are estimates, at least 6 seconds long.
  That is why step 3 exists. Section edges snap to the nearest bar.
- Bars assume 4/4 at first, with the number of beats adjustable per song.

## Milestones

Each one can be used on a real song.

- **M1, write over a loop:** open, notes, song map with corrections, looping,
  scraps, lines and blocks, syllable counts, progress, several songs, autosave
  and song file.
- **M2, record ideas:** takes over a loop, calibration, listening back, keeping a
  stretch, comparing takes, WAV export.
- **M3, hand over:** words shared by several sections, alternatives, both text
  exports.
- **Later, if missed:** tapping a rhythm on the keyboard to get syllable slots
  before the words exist; bars from the optional massembler_server, which does
  find the first beat.

## Not included

- Writing or suggesting lyrics
- Suggesting a melody or detecting pitch
- A rhyme dictionary
- Effects on the takes other than reverb and echo, tuning, or mixing
- Changing, cutting or mixing the instrumental

## Done when

- One of the funk instrumentals can be opened, mapped and looped, and its map
  corrected in under two minutes.
- A word that comes to mind is written down without stopping the music or
  touching the mouse.
- A take plays back in time with the instrumental, on the headphones it was sung
  with.
- A song left for days reopens at the same part, with its scraps, words and
  takes.
- The exported SRT opens in player_editor without errors, and the exported entry
  is read by lyrics_book without a new problem in its report.
