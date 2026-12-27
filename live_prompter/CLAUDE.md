# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Live Prompter is a web-based lyric prompter for live concerts. It displays lyrics synchronized with audio playback, with waveform visualization and lyric region highlighting.

## Commands

- `pnpm dev` — Start Vite dev server
- `pnpm build` — Production build (output to `dist/`)
- `pnpm lint` — Run ESLint
- `pnpm preview` — Preview production build
- `pnpm test` — Vitest, on the pure modules in `src/utils`

## Architecture

**Stack:** React 18 + TypeScript + Vite + Tailwind CSS + wavesurfer.js

**Data flow:**
1. App loads `/data/albums.json` → list of albums
2. Album selection loads `/data/{albumName}.json` → track metadata (playlist, hidden tracks)
3. Track selection loads audio from `track.url` and lyrics from `/data/lyrics/{trackTitle}.srt`
4. SRT files are parsed into timed `LyricLine` objects (`srtParser.ts`)
5. WaveSurfer renders waveform with lyric regions; `LyricDisplay` shows current + upcoming lyrics

Data URLs go through `DATA = '../data'` (`utils/paths.ts`), never a literal `/data`: the app is also deployed on the portal site under `/mazy-suite/live_prompter/`, with the shared data one level up (see `docs/deploying-to-portal.md` at the suite root). Album covers are `{albumName}.{image}`, `image` from `albums.json`, `jpg` by default.

**Two lists, kept apart:** `selectedAlbum`/`albumData` is what the sidebar shows, `playingSet` (`utils/playingSet.ts`) is what's being played. Previous and Next follow the playing set only, so one can look at another album during a song. Its items have ids, because a song can be in the custom playlist twice, and it keeps its place when the playing song is removed. The last song is saved as `live-prompter-last-song` and comes back paused after a reload.

**Key hooks:**
- `useAudioPlayer` — Wraps WaveSurfer instance, manages playback state, volume, regions. Loading a song aborts the load before it: it fetches and decodes the file itself, as wavesurfer's own `load(url)` can't be cancelled and lets the slower of two loads win
- `useLyrics` — Fetches/parses SRT files, also one load at a time, provides `getCurrentLyric()` and `getUpcomingLyrics()`
- `useWaveform` — Initializes WaveSurfer in a container element
- `useGigAnimLink` — Optional WebRTC link to gig_anim; sends a `PrompterState` (track url/title, playing) on linking and on every change, then a `PrompterTime` (position in the song) after each state and every second while playing, for gig_anim's synced `spotlight` animation

**Component hierarchy:**
```
App (state: albums, selected album/track, playback)
├── Sidebar (collapsible album/track navigation)
├── Waveform (audio visualization with click-to-seek)
├── PlayerControls (play/pause/stop/prev/next, volume slider, "Link gig_anim" button)
├── LyricDisplay (current lyric + upcoming queue with countdown timers)
└── GigAnimLinkDialog (invite QR/text out, gig_anim's reply in, by paste or QrScanner)
```

**Keyboard shortcuts** (defined in `App.tsx`): Space = play/pause, ← = previous track, → = next track. They also work with the focus on the volume slider (`utils/keyboard.ts`).

**gig_anim link:** no server — `utils/peerLink.ts` makes the invite (offer) and takes the reply (answer); codes carry only the SDP fields that change (kind, mid, ICE ufrag/pwd, sha-256 fingerprint, UDP host candidates), ~175 characters, and the other side rebuilds the SDP. No STUN/TURN: same-network only. `utils/peerLink.ts` and `utils/qrCode.ts` are shared with gig_anim and must stay identical in both apps. The full design is in `docs/peer-link.md` at the suite root.

## Data Files

Public data is symlinked: `/public/data` → the suite's shared `data/` folder. Audio files are in `/public/music`. Vite serves these with `fs.strict: false`.

**Album JSON format:**
```json
{
  "title": "Album Title",
  "playlist": [
    { "url": "/music/file.mp3", "title": "Song", "authors": ["Artist"], "volume": 85, "rating": 3 }
  ],
  "hidden": []
}
```

**Lyrics:** Standard SRT subtitle format (`HH:MM:SS,mmm --> HH:MM:SS,mmm`), stored as `/data/lyrics/{trackTitle}.srt`. Track titles with trailing `*` or `+` are stripped before filename lookup.

## State Management

React hooks only (useState, useEffect, useCallback, useRef). No external state library. App.tsx holds global state; hooks encapsulate domain logic.
