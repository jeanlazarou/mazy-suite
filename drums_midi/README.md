# drums_midi

Turns a song into a **MIDI file of its drum part**: kick, snare, toms, hi-hat
and cymbals, each hit with a velocity, on a **tempo map and time signatures that
follow the song**. Import it into a DAW and its bars line up with the audio, so
the drums can be edited, played with another kit, or studied bar by bar.

Part of the mazy_suite.

![From the song to drums.mid: demucs separates the drums, ADTOF finds every hit, Beat This! finds the beats and bars, and the hits are written on that tempo map](docs/pipeline.svg)

*Four bars of "Against Myself" from the [demo album](../examples/), as the tool
saw them. Every figure on this page is drawn from a real run (see
[Redrawing the figures](#redrawing-the-figures)).*

## Setup

Requires [uv](https://docs.astral.sh/uv/) and ffmpeg (both via Homebrew).

```sh
uv sync
```

This creates `.venv` with Python 3.12 and all dependencies (torch is large).
The first run downloads htdemucs and the Beat This! checkpoint into
`~/.cache/torch`; the ADTOF weights come with its package.

## Usage

```sh
# one song: writes "song - drums.mid" next to it
uv run drums_midi song.mp3

# also a file to check it by ear, and the separated drums
uv run drums_midi song.mp3 --compare --keep-stems

# a whole folder, the files written elsewhere
uv run drums_midi ~/Music/album/ -o ~/Music/album/drums
```

For each song the terminal sums up what it found, and says where something
unusual happens:

```
Against Myself.mp3
  separating the drums with demucs (htdemucs, device=cpu)...
  finding the drum hits (ADTOF)...
  following the beat (Beat This!)...
  120.2 BPM, 4/4, 864 hits: kick 119, snare 110, toms 0, hi-hat 635, cymbals 0
  the beat jumps at 1:28.8: 1.53 beats to the next one, written as 2 beats at a faster tempo
  -> .../Against Myself - drums.mid
```

### What it writes

Everything goes **next to the song**, or into the folder given with `-o`:

| File | When | What it is |
|---|---|---|
| `<song> - drums.mid` | always | the drum part, with the song's tempo map and time signatures |
| `<song> - compare L original R MIDI.mp3` | `--compare` | the song's own drums in the left ear, the MIDI played by a plain kit in the right |
| `<song> - drums.wav` | `--keep-stems` | the drums demucs separated from the song |
| `<song> - no drums.wav` | `--keep-stems` | the rest of the song |

Nothing else is left behind: demucs works in a temporary folder that is
deleted after each song. Running a folder again skips these files, so they are
never taken for songs.

On Apple Silicon everything runs on the CPU (htdemucs exceeds the MPS
limits): about a minute per song for the separation, under a minute for the
rest. `--device cuda` uses an NVIDIA GPU.

## How it works

### 1. demucs separates the drums

demucs (the htdemucs model) splits the song into its drums and the rest. It
runs with `--shifts 0`: by default demucs shifts the song by a random amount
before separating, so two runs on the same song differ slightly. Without the
shift, a song always gives the same stems, and the same MIDI file.

### 2. ADTOF finds every hit

ADTOF, a drum transcription model, reads the drums stem and marks each hit as
one of five drums: kick, snare, toms, hi-hat or cymbals. Each hit then gets a
**velocity** from how loud the stem is in that drum's frequency band at that
moment (below 120 Hz for the kick, 7–14 kHz for the hi-hat, ...): 2.5
velocity steps per dB, the loud hits of each drum at 120.

The hits keep their exact timing. Nothing is quantized: on programmed or
quantized drums they land within a few milliseconds of the grid anyway, and a
played part keeps its feel.

### 3. Beat This! finds the beats, and one tempo is fitted

Beat This! listens to the whole song (not just the drums) and marks every beat
and every downbeat. Its beats can't go straight into the MIDI file, though:

![Beat This! places beats on 20 ms frames, so the tool fits one tempo through them; a held beat starts a new run, written so the bars stay whole](docs/tempo.svg)

- **One tempo per run.** Beat This! works on 20 ms frames, so on a song at a
  steady 120 BPM the gaps between beats read 480, 500 or 520 ms. Written as
  they are, the tempo would wobble at every beat. The tool fits a straight line
  through the beats instead: one tempo, the frames averaged out.
- **A beat that moves for good starts a new run.** A held beat, a cut, a pause:
  the beats after it follow a new line. The gap is spread over whole beats at a
  slightly different tempo, chosen so the bars stay whole, and the terminal
  says where it happened.
- **Slips are ignored.** In busy fills Beat This! sometimes slips onto the
  off-beat for a few bars. When the beats come back on the old line within 16
  beats, that stretch is dropped and the line carries on.
- **Extra beats are dropped.** A beat detected between two beats of the line
  (a half-beat in a fill) is left out.
- **The grid is set on the drums.** Last, the whole grid moves by the median
  distance from the kick and snare hits to the nearest 8th note: a few
  milliseconds, so the bar lines fall where the drums actually hit.

### 4. The bars follow the downbeats

![Beat This! marks downbeats; bar lines follow them, and a single stray downbeat is ignored](docs/bars.svg)

The most common distance between downbeats gives the meter (4/4 here). A bar
line moves only when **three downbeats in a row** agree on a new place, so a
single stray downbeat changes nothing. When the downbeats do move for good, the
bar before the move gets its real length (3/4, 5/4, ...) and becomes a time
signature change in the file. A first bar shorter than the others is a pickup.

### 5. The MIDI file

A type 1 MIDI file: the first track holds the tempo map and the time
signatures, the second the drums on channel 10, the General MIDI drum channel.

| Drum | Note |
|---|---|
| kick | 36 |
| snare | 38 |
| toms | 47 |
| hi-hat | 42 |
| cymbals | 49 |

MIDI time 0 is the start of the song: the first beat starts there, a little
longer or shorter than the others, so that from bar 2 on the bars match the
song's.

## In a DAW (Waveform)

- Import `<song> - drums.mid` and say **yes** when Waveform asks to import the
  tempo and time signature. The bars then follow the song; without them, the
  notes drift away from the audio.
- **One drums MIDI per edit.** Importing a second file's tempo replaces the
  first one's, which breaks its alignment.
- Put the song on another track at 0 s. With `--keep-stems`, put
  `<song> - drums.wav` on its own track and solo it or the MIDI in turn to
  compare them, and play the MIDI over `<song> - no drums.wav` to hear it in
  the song.
- If the MIDI sounds a hair early against an mp3: most mp3s start with a 25 ms
  encoder delay that ffmpeg removes and some decoders don't. The two stems
  were decoded by ffmpeg, so they line up with the MIDI.

## Checking by ear (`--compare`)

The compare file plays the two drum parts side by side, at the same loudness:
the song's own drums on the left, the MIDI on the right. With headphones, a
hit that is missing, extra or on the wrong drum stands out at once. The kit
is deliberately plain: judge the timing and the pattern, not the sound.

## Known limits

- **Five drums.** All toms come out as one note (47), crash and ride as one
  (49), and the hi-hat is always closed (42).
- **Velocities are approximate**, and soft ghost notes can be missed.
- **Steady tempo.** The grid suits songs with a click track or programmed
  drums. A tempo that drifts freely (live, no click) is followed only in steps.
- **How the beat is counted.** In fast songs and in compound feels (6/8,
  12/8), Beat This! may count every 8th note as a beat, or count differently
  from one section to the next. On the demo album, Beat This! hears the intro
  of "Born to Die" at 58 BPM and the rest at 170 BPM, three times faster, and
  the MIDI file comes out at 170 BPM in 2/4. The notes still play in the right
  place, since the tempo map follows what was counted; only the bar numbering
  is off.
- **Quarter-note meters.** Time signatures are written in quarter notes, so a
  6/8 song would come out as 3/4 or 6/4.

## Redrawing the figures

The three figures above are drawn by [docs/figures.py](docs/figures.py) from a
real run, by default on "Against Myself" from the demo album:

```sh
uv run python docs/figures.py                    # separates the song first
uv run python docs/figures.py song.mp3 --drums "song - drums.wav"
```

They animate with CSS only (GitHub shows README images without scripts),
follow the viewer's light or dark scheme, and stand still on their last frame
for viewers who ask their system for reduced motion.

## Credits

- [demucs](https://github.com/facebookresearch/demucs) (htdemucs) separates the drums.
- [ADTOF](https://github.com/MZehren/ADTOF) (Zehren, Alunno, Bientinesi) transcribes
  them, through the PyTorch port
  [xavriley/ADTOF-pytorch](https://github.com/xavriley/ADTOF-pytorch). That repo has
  no license file, so it is installed from GitHub at a pinned commit and none of
  its code is copied here.
- [Beat This!](https://github.com/CPJKU/beat_this) (Foscarin, Schlüter, Widmer,
  ISMIR 2024) tracks the beat.

Both models' weights are loaded tensors only (`weights_only=True`): the
packages' own loaders would unpickle them freely.
