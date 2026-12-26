# Lyric Desk

Write lyrics over a finished instrumental: loop a part, catch the words that
come while listening, build lines around them, and record yourself singing them.
The music is never changed.

![The desk on the demo song Against Myself: its parts as coloured tabs over the waveform, the second one looping and named Verse 1, its lines placed under the bars, the syllables of one line opened word by word, three takes below with one kept whole and a stretch of another kept, and the theme and a loose scrap at the side](docs/screenshots/main-view.png)

Everything stays in the browser: nothing is uploaded, recordings included.

## Writing a song

1. **Drop an instrumental** on the page. The desk listens to it and marks its
   parts, bars and beats. Parts that sound alike share a letter.
2. **Check the bars.** Press `C` for a click on the beats. Under *Fix the map*:
   *Bar starts here*, *Half*, *Double*, a tempo set by hand, *Cut here*, *Join
   with the next*. Drag the edges between parts to move them.
3. **Note the theme** at the side, where it stays in sight.
4. **Click a part**: it loops. Drag on the waveform to loop a shorter stretch.
5. **Catch words.** While it plays, press `Enter`, type, press `Enter`. The music
   goes on, and the words are pinned to the moment you first pressed the key.
   `Shift+Enter` keeps them as a loose scrap instead.
6. **Build lines** from the scraps (*To a line*, or drag one by its grip), or
   write them directly. `Ctrl+Enter` in a line makes it start at the moment being
   heard.
7. **Compare** two verses: each line shows its syllables against the other's.

8. **Sing it.** Press `R`, and `R` again to stop. See below.

`?` shows every key.

The number after a line is its syllable count. Click it to see each word and
correct one; corrections are remembered for every song.

## Recording ideas

Takes are sketches, to hear whether the words sing well. The real vocal is for
the DAW.

**The first time**, `R` opens the *Microphone* panel:

1. Put headphones on, or the microphone records the music too.
2. Choose the input, sing a little, and choose the side that moves: left or right.
3. Hold an earcup against the microphone and press *Measure the delay*. Every
   recording comes in a little late; this is how takes land on the beat. Measure
   again if takes start to sound off.

The desk never plays your voice while you sing, because it would come back late.
Use the direct monitoring of your audio interface.

**Then** `R` plays one bar before the loop and records. Each time round the loop
becomes a take. Pressed while the music plays, it records from that moment. The
takes appear under the words:

- **Play** loops that take alone with the music. *Voice alone* mutes the music.
- **Keep** the take, or drag on it to keep only a stretch.
- **Kept takes play with the song, joined into one voice.** Where two overlap, the
  one kept last is heard. `V` turns them off and on.
- **Reverb** puts the takes in a room while you listen. Only there: the takes and
  the WAV files stay as recorded. Set it to nothing if your microphone already
  comes in with reverb.
- **More** has the timing (10 ms at a time), the words as they were sung, and *Save
  WAV*. That file starts where the song starts, so it lines up in a DAW.
- **Delete** puts a take in a list below, from which it can be brought back. Its
  sound is erased only by *Empty*. `Ctrl+Z` is for words and doesn't touch takes.

A part is marked as sung on the map once one of its takes is kept.

## Where songs are kept

In this browser, with their audio and takes, stored as you work. **Clearing the
browser's site data deletes them.** *Save file* downloads a song as a `.desk`
file, which holds the words, the map and the takes (not the deleted ones), but
not the instrumental. To carry on elsewhere, drop
the `.desk` file on the page there, then the same audio file.

A song open in two tabs never loses words: if both change it, both versions are
kept.

## Good to know

- The map is an estimate. The analysis finds beats but not which one starts a
  bar, and may read a tempo as half or double: check it with the click first.
- Syllables follow the CMU Pronouncing Dictionary (American English). Other words
  are guessed.
- Browsers allow the microphone only on `https` pages and on `localhost`. A DAW
  that is open may keep the audio interface to itself.
- Takes use about 6 MB a minute.
- Not there yet: writing a chorus once for all its places, and exporting to
  `lyrics.md` and SRT. See [SPECIFICATION.md](SPECIFICATION.md).

## Development

```bash
pnpm install
pnpm dev
pnpm test
pnpm build
```

The song analysis is [massembler](../massembler/)'s `audioAnalysis.ts`, imported
from there, so this folder doesn't build on its own.
