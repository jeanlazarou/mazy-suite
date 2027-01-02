# Lyric Desk

Write lyrics over a finished instrumental: loop a part, catch the words that
come while listening, build lines around them, record yourself singing them, and
take the words out as text or as subtitles. The music is never changed.

![The desk on the demo song Against Myself: its parts as coloured tabs over the waveform, two of them a chorus with the same words, the first one looping with its lines placed under the bars, another version of one line shown below it, three takes with one kept whole and a stretch of another kept, and the theme and a loose scrap at the side](docs/screenshots/main-view.png)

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
   heard, then goes on to the next line if that one has no time yet: one listen
   can time a whole part.
7. **Compare** two verses: each line shows its syllables against the other's.

8. **Write a chorus once.** Where it comes back, choose *Same words as*. See below.
9. **Sing it.** Press `R`, and `R` again to stop. See below.

`?` shows every key.

The number after a line is its syllable count. Click it to see each word and
correct one; corrections are remembered for every song.

## A chorus in several places

*Same words as* makes a part sing the words of another one. From then on a change
in one place is a change in all of them, but **each place keeps its own timing**:
it starts with the times of the first one, to be adjusted. The map shows how many
times the words are sung (`×2`). Words the part had before become scraps.

- *Only here* on a line lets it differ in this part, or stay empty where it is not
  sung. Press it again to sing the shared words; the others stay as a version.
- *Same words as: no other part* makes the part independent again. So does
  cutting it, or joining it with the next one.

## Other versions of a line

`Alt+Enter` keeps the line and lets you write another version of it. *2 versions*
then lists them: click one to use it, also while the loop plays. Only the version
in use is exported.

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
- **Silence a stretch** with `Shift`+drag: a cough, a word gone wrong. The sound
  stays, and *Put back* under *More* brings it back. If an older kept take has that
  moment, it is heard there instead.
- **Kept takes play with the song, joined into one voice.** Where two overlap, the
  one kept last is heard. `V` turns them off and on.
- **Save voice** makes one WAV of all the kept takes of the song, joined as you hear
  them, but dry and at full level. It starts where the song starts.
- Each take is **normalized**, as you would in a DAW: a quiet voice comes out as
  loud as a strong one. *Voice volume* sets it against the music.
- **Effects** opens the reverb and the echo of that take. See below.
- **More** has the timing (10 ms at a time), the words as they were sung, and *Save
  WAV* for this take alone. That file starts where the song starts too, so it lines
  up in a DAW.
- **Cut in two here**, under *More*, makes two takes of one at the moment being heard, to
  give a verse and a chorus sung in one go their own effects. Nothing moves and the cut
  is not heard. The red line on the take shows the moment; to choose it exactly, stop the
  music and click on the waveform of the part. The whole take goes to the deleted ones.
- **Replace…**, under *More*, puts a file in the place of a take: save its WAV, clean
  it in [vox_noise_gate](../vox_noise_gate/), and bring it back. The old take goes to
  the deleted ones. **Add a WAV…** makes a new, kept take from a file instead, such as
  a cleaned *Save voice*. Both need a file that starts where the song starts.
- A take that runs through several parts shows in each of them, and *Play* loops the
  part you are in. It is still one take: *Keep*, *Delete* and the kept stretch are for
  all of it. To hear it whole, keep it and play the song with the loop off.
- **Delete** puts a take in a list below, from which it can be brought back. Its
  sound is erased only by *Empty*. `Ctrl+Z` is for words and doesn't touch takes.

A part is marked as sung on the map once one of its takes is kept.

### Reverb and echo

Each take has its own, so a verse can be close and dry and a chorus wide. Turn them
while the take plays: the voice goes on, and you hear the change at once.

- **Sound** starts from a ready-made one, from *Small room* to *Dub*, or takes over the
  effects of another take. *None* is for a microphone that already comes in with reverb.
- **Reverb:** amount, length, pre-delay (more keeps the words clear), brightness, and a
  low cut that keeps it from muddying the song.
- **Echo:** its time is a note, which follows the tempo of the song, or set by hand. Then
  how much of it repeats, how dark it gets, and how far it goes from side to side.
- **Use on all takes** of the part or of the song copies the effects there.
- **A new take starts with the effects you set last**, so you hear the next try the same way.
- `E`, or *Effects* above the takes, turns them all off and on to compare.

You hear them on the takes, not while you sing. They are never in the WAV files, which
stay dry for the DAW: the panel shows seconds, milliseconds and hertz to set there.

## Taking the words out

*Export* has two pages:

- **Lyrics entry**, to paste under an album in `lyrics.md`: the words with their
  title, date, authors, link and original title. Repeated words are there once,
  and a later chorus only adds the lines it sings differently. The entry is read
  back the way [lyrics_book](../lyrics_book/) will read it, and anything it would
  get wrong is shown below. Lyric Desk never writes to `lyrics.md` itself.
- **Draft SRT**, to finish in the [player_editor](../player_editor/): every line at
  its moment, each time it is sung. Where a line ends is a guess from its
  syllables. Lines without a time are left out and listed; click one to go to it.

## Where songs are kept

In this browser, with their audio and takes, stored as you work. **Clearing the
browser's site data deletes them.** *Save file* downloads a song as a `.desk`
file, which holds the words, the map and the takes (not the deleted ones), but
not the instrumental. The desk says how many takes are in no file yet. To carry on elsewhere, drop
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
- What it is for, and what it leaves out on purpose:
  [SPECIFICATION.md](SPECIFICATION.md).

## Development

```bash
pnpm install
pnpm dev
pnpm test
pnpm build
```

The song analysis is [massembler](../massembler/)'s `audioAnalysis.ts`, and the
`lyrics.md` parser is [lyrics_book](../lyrics_book/)'s. Both are imported from
there, so this folder doesn't build on its own. The tests also use
[player_editor](../player_editor/)'s SRT parser.
