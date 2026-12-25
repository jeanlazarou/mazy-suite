# Lyric Desk

Write lyrics over a finished instrumental: loop a part, catch the words that
come while listening, and build lines around them. The music is never changed.

![The desk on the demo song Against Myself: its parts as coloured tabs over the waveform, the second one looping and named Verse 1, two lines placed under its bars, the syllable count of one line opened word by word, and the theme and a loose scrap at the side](docs/screenshots/main-view.png)

Everything stays in the browser: nothing is uploaded.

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

`?` shows every key.

The number after a line is its syllable count. Click it to see each word and
correct one; corrections are remembered for every song.

## Where songs are kept

In this browser, with their audio, stored as you type. **Clearing the browser's
site data deletes them.** *Save file* downloads a song as a `.desk` file, which
holds the words and the map but not the instrumental. To carry on elsewhere, drop
the `.desk` file on the page there, then the same audio file.

A song open in two tabs never loses words: if both change it, both versions are
kept.

## Good to know

- The map is an estimate. The analysis finds beats but not which one starts a
  bar, and may read a tempo as half or double: check it with the click first.
- Syllables follow the CMU Pronouncing Dictionary (American English). Other words
  are guessed.
- Not there yet: recording takes, writing a chorus once for all its places, and
  exporting to `lyrics.md` and SRT. See [SPECIFICATION.md](SPECIFICATION.md).

## Development

```bash
pnpm install
pnpm dev
pnpm test
pnpm build
```

The song analysis is [massembler](../massembler/)'s `audioAnalysis.ts`, imported
from there, so this folder doesn't build on its own.
