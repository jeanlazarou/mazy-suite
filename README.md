# Mazy Suite

**Mazy** comes from the Greek word *μαζί* (mazí) — "together". The Mazy Suite is a
set of tools built by a musician, for musicians, that work **together** around the
same music library: play your albums, time your lyrics, prompt them on stage,
animate them, mix your stems, master your tracks.

Everything is self-hosted and works on your own files — no accounts, no cloud,
no tracking. Bring your MP3s, get synchronized lyrics, live visuals and polished
mixes out.

**Live demo:** <https://jeanlazarou.github.io/mazy-suite/> — the portal and the
player, loaded with the demo album.

## The tools

### Web apps (Vite + React unless noted)

| Tool | What it does |
|---|---|
| [player](player/) | Album/playlist player: covers wall, waveforms, synchronized lyrics, custom playlists, metadata cache support |
| [player_editor](player_editor/) | Lyrics timing editor: align SRT lyrics on the audio waveform with region editing and extensive keyboard shortcuts |
| [live_prompter](live_prompter/) | Lyric prompter for live concerts: shows the verse coming up and the next ones, with waveform and lyric regions |
| [gig_anim](gig_anim/) | Renders animations from track lyrics, driven by a performance definition file — for gigs and videos |
| [track_mixer](track_mixer/) | Mixes a song's stems into a stereo mixdown by drawing level lines directly on the waveforms — no faders; a mix can be shared by link, for others to propose variations |
| [groove_lab](groove_lab/) | Drum + bass composition tool (TypeScript + Tone.js): generate a groove, fix it on a grid, chain sections, export MIDI |
| [massembler](massembler/) | Multi-track audio sequencer: cut clips from audio files, helped by an analysis that marks sections, loudness, tempo and key, arrange them across tracks, play back and export |
| [sequence-builder](sequence-builder/) | Track transition tester for playlist curation: listen to endings against beginnings without loading whole files |
| [lyrics-cards](lyrics-cards/) | Browse albums and read each track's lyrics presented as cards (TypeScript) |
| [lyrics_book](lyrics_book/) | Reads a master lyrics file — every lyric of every album, as written rather than as sung — and pages it like a book: search across words, titles and authors, and a trail of which lines were reused where (TypeScript) |
| [mix-mastering](mix-mastering/) | Audio mastering studio in Go: DSP chain (EQ, compression, limiting, stereo), CLI **and** a React/WebAssembly web UI |
| [twin_diff](twin_diff/) | Two recordings of one song side by side, the way a text diff shows two versions of a file: vertical waveforms, time downward, with what stayed, changed, was added or dropped marked and lined up |
| [vox_noise_gate](vox_noise_gate/) | Noise gate for vocal takes: finds the silences between the phrases, lets you check and adjust them on the waveform, and exports a clean WAV, bit-exact everywhere else |
| [album_studio](album_studio/) | Chooses how an album's description looks: every theme at once, drawn by the player itself, two side by side with timeline, dark and phone switches, a memory of what you tried, and a check of the album's files |
| [lyric_desk](lyric_desk/) | Writes lyrics over a finished instrumental: loop a part, catch words as they come without stopping the music, build lines around them, compare the verses' syllables, record yourself singing each part, and export the words for `lyrics.md` or as a draft SRT (TypeScript) |

### Desktop & command line

| Tool | What it does |
|---|---|
| [cover_ed](cover_ed/) | Desktop app (Tauri + React) to edit the tags of MP3 files: title, artist, album, year, cover |
| [srt_generator](srt_generator/) | Python CLI that drafts an SRT lyrics file from a song (Demucs vocal separation + forced alignment), to be finished in player_editor |
| [drums_midi](drums_midi/) | Python CLI that turns a song into a MIDI file of its drum part (Demucs drum separation + ADTOF transcription + Beat This! beat tracking), with a tempo map that follows the song |
| [massembler_server](massembler_server/) | Optional helper for massembler, on your own computer: finds where the vocals, drums, bass and other instruments of a song play, and its beats and bars (Demucs + Beat This!) |
| [music_cache_updater](music_cache_updater/) | Python CLI that maintains the JSON metadata cache (id, duration, last modified) the player uses to start fast |
| [finish_album](finish_album/) | Python CLI that takes an album from its last song to the site: checks its files, orders its songs, makes the MP3s from the mastered WAV files, completes their tags, lists what to upload and brings the metadata cache up to date |
| [mp3-playlist-manager](mp3-playlist-manager/) | Python CLI that writes the playlist JSON metadata into the MP3 files themselves — titles, authors, and embedded cover art |
| [song_finder](song_finder/) | Python TUI + CLI that finds a song by any name it answers to — song title, original collaboration file, author, kompoz id or lyrics — then copies the results out, renamed to the song title |

## How the tools work together

The suite revolves around a shared **data folder** and simple, open formats:

- **audio**: your own MP3/WAV files, served under each app's `public/music/`
- **playlists/albums**: plain JSON files describing albums, tracks and covers
- **lyrics**: standard SRT subtitle files, one per track
- **metadata cache**: a JSON file with per-track id/duration/modification time

Alongside them sits **`lyrics.md`**, a single hand-written document holding the
words of every song as they were *written* rather than as they are sung —
without the repeats, and often before any recording exists. For most albums it
is the only place the words live at all. **lyrics_book** is its reader.

A typical flow: rip or record a song → tag it with **cover_ed** → draft its lyric
timings with **srt_generator** → fine-tune them in **player_editor** → enjoy it in
**player**, prompt it live with **live_prompter**, or turn it into visuals with
**gig_anim**. When the album has all its songs, find their order in
**sequence-builder** and let **finish_album** take it to your site. Months later, when the song title is all you remember and the file
is still called whatever the collaboration was named, **song_finder** takes you
back to it.

All formats are documented in [docs/data-formats.md](docs/data-formats.md); how
the lyric timings get drafted in the first place is written up in
[srt_generator/docs/how-it-works.md](srt_generator/docs/how-it-works.md). And
a real **demo album** ships in [examples/](examples/) — three original songs
("Back to Normal", © Jean Lazarou, published here on purpose) with covers,
playlist JSON, metadata cache and synchronized SRT lyrics — plus
[`examples/lyrics.md`](examples/lyrics.md), that same album's twelve songs as
written, which is the book the published lyrics_book opens on.

Every web app reads its albums from `public/data/` and its audio from
`public/music/files/`. [scripts/link_data.sh](scripts/link_data.sh) makes those
two symlinks and points them at either the demo album or your own collection:

```bash
./scripts/link_data.sh demo       # every app plays the demo album
./scripts/link_data.sh library    # every app plays your collection
./scripts/link_data.sh            # show what each app points at

cd player && pnpm install && pnpm dev
```

Nothing is moved or copied, so switching back and forth cannot lose anything,
and either mode can be set one app at a time (`link_data.sh demo player`).
Your collection is found the way [song_finder](song_finder/) finds it:
`$MAZY_DATA_DIR` and `$MAZY_MUSIC_DIR`, else `~/.config/mazy/song_finder.json`,
else `data/` here and `~/Music/projects`.

**No other music is included** (and none can be committed by accident — the
root `.gitignore` blocks audio, lyrics, the data folder and those links).

## Getting started

Each project is self-contained with its own README. In general:

```bash
# Web apps
cd player          # or player_editor, live_prompter, ...
pnpm install
pnpm dev

# Python tools
cd srt_generator   # or drums_midi, music_cache_updater
uv sync
uv run srt_generator --help

# Go mastering tool
cd mix-mastering
./build.sh         # builds CLI + WASM + web UI
```

## The portal

[portal/index.html](portal/index.html) is a static launcher page for the web
apps. [scripts/build_site.sh](scripts/build_site.sh) assembles it together with
the app builds and the demo data into `_site/`, ready to serve with any static
file server — locally, from a USB key, or on your own site:

```bash
APPS="player" ./scripts/build_site.sh   # add more apps as you build them
```

On every push, a [GitHub Actions workflow](.github/workflows/pages.yml) runs
the same script and deploys the result to GitHub Pages — that's the live demo.

## Built with Claude

The two oldest tools, **player** and **player_editor**, were written by hand and
later fully modernized with [Claude](https://claude.com/claude-code) (React 19,
Vite, Jotai, MUI — and no more dead dependencies). All the other tools were
developed with Claude AI from the start, guided, reviewed and battle-tested on
real gigs by a human musician.

## License

[MIT](LICENSE) — © 2026 Jean Lazarou
