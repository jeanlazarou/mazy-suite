# CLAUDE.md

Guidance for Claude Code when working in this folder.

## What this is

**Album Studio** — a Vite + React 19 app (plain JS, no UI library) for choosing
an album's description theme and checking an album's files. See
[README.md](README.md) for what the user sees.

```bash
pnpm dev     # http://localhost:3100; needs the player's dev server (port 3000)
pnpm test    # vitest: test/*.test.js, the pure modules only
pnpm build
```

## Key design decisions (do not re-litigate without asking)

- **The player draws, the studio drives.** Every preview is an iframe of the
  player's `?preview=description` mode (`player/src/DescriptionPreview.js`).
  The studio never renders markdown and never copies theme CSS; if a preview
  needs something new, it goes into the player's preview mode.
- **A frame's address is set once** (`PreviewFrame` keeps `src` in state).
  Theme and switches change by `description-preview:view` messages, so a frame
  keeps its scroll position and nothing reloads; a new album, player address or
  **reload** makes new frames through their `key`. The thumbnails load three at
  a time, because each frame is a whole player.
- **Shared code is imported from the player's sources** through
  [src/player.js](src/player.js): the theme list, `themeMarker`, `colorMarker`
  and the message names. Vite's `server.fs.allow: ['..']` makes that work in dev.
- **The checks mirror the player's parsing** (`preProcessDescription` in
  `player/src/api.js`) quirks included: a `<style>` line is dropped whole and
  `</style>` is only looked for on later lines; `$T:` is `/\$T:(.*)/` with only
  the first `\*` unescaped; the lyrics file drops only the first `+`/`*`. When
  the player's parsing changes, change [src/description.js](src/description.js)
  and its tests with it.
- **Saving is a download** of `<album>.md`, which the user moves into the data
  folder and uploads by hand. Their choice (2026-12-05): no write bridge, no
  File System Access.
- **No frame before the player answers.** `App` probes the player's address
  (`answers` in `src/preview.js`: a `no-cors` fetch, which only rejects when
  nothing listens) every 2 s until it does, and the album view shows how to
  start the player instead of the previews. Without it, each frame showed the
  browser's own connection error page.
- **A missing file is detected by content type**, not status: the dev server
  answers a missing file with `index.html` and a 200.
- **Scope**: themes and checks. Live editing of the markdown, colours taken from
  the cover and the player's own settings were proposed and not chosen
  (2026-12-05); don't add them unprompted.

## Layout

- `src/description.js` — pure: reading a description as the player does, the
  file's theme, `withTheme`, `checkDescription`, `checkAlbum`.
- `src/audit.js` — one album: fetches its files, runs the checks, looks for the
  covers, images and lyrics files.
- `src/store.js` — pure state updates and `localStorage` (`album-studio`);
  `pendingDownload`: the last download while the file has another theme.
- `src/when.js` — a time today, a date otherwise.
- `src/preview.js` — preview addresses and the default player address.
- `src/components/` — `AlbumView` (overview, trail, A and B, keys), `Slot`,
  `Overview`, `PreviewFrame`, `ChecksView`, `AlbumList`, `Header`, `Issues`.
