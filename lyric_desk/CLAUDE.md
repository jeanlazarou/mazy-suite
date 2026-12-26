# CLAUDE.md

Lyric Desk: writing lyrics over a finished instrumental, and recording ideas. `SPECIFICATION.md` says
what it is for and which milestones are left; `README.md` how it is used.

## Commands

`pnpm dev`, `pnpm test`, `pnpm build` (type-checks first). `pnpm syllables`
rewrites `src/text/exceptions.txt`; run it after any change to `src/text/rule.ts`.

## Layout

- `src/model/`: the song, its bar grid and its takes. Pure functions returning a
  new song.
- `src/audio/`: `player.ts` (playback, loop, click), `clock.ts` (its pure maths),
  `analyse.ts` and its worker. `recorder.ts` (microphone), `passes.ts` (which
  loop pass is which stretch of the recording), `delay.ts` (measuring the delay),
  `sounds.ts` (the open song's takes in memory), `wav.ts`,
  `reverb.ts`. The clock, passes, delay, WAV and reverb files are pure maths,
  tested without a browser.
- `src/storage/`: IndexedDB, autosave, `.desk` files.
- `src/record.ts`: ties the player, the microphone and the store together.
- `src/store.ts`: state and undo. `src/actions.ts`: everything keys and buttons do.

## Rules

- **Words are irreplaceable.** Nothing may overwrite a version of a song it has
  not seen: `writeSong` checks `rev`, and a conflict keeps both. An import never
  replaces a song.
- **Correcting the map never moves words in the song.** Lines are stored from
  their section's start, so whatever moves a start must shift them
  (`withStart`); a test covers every such operation.
- **Voice and song share one clock.** The microphone runs in the player's own
  `AudioContext`; a second context would drift. What is heard at clock time t is
  captured at t + the delay.
- Reverb is for listening only: stored takes and exported WAVs stay dry.
- Takes hold times in the song, not from their section. They are outside undo:
  change them with `changeTakes()`. Only *Empty* erases a sound.
- `writeSong` stores the song and its takes' sounds in one transaction. Hold a
  sound (`holdSound`) before adding its take, or the take is stored without it.
- Anything that moves the playback calls `player.onInterrupt` first, which ends a
  recording and keeps what was sung.
- A change to the stored song needs a new `format` and a step in `upgrade()`:
  songs and `.desk` files from every older version must still open.
- `Section.rough` is where an edge was heard or dropped, before it was pulled to
  a bar. A new grid pulls from `rough`, not from the last result.
- Content changes go through `edit()` (undoable); `amend()` and `setView()` are
  for what is not content. After changing the grid or the sections, call
  `mapChanged()` in `actions.ts`, or the player keeps the old bars and loop.
- `player.position` is what is heard, output delay included. The playhead is not
  in the store: use `usePlayhead` / `useAtPlayhead`.
- No `crypto.randomUUID`: the app may be served over plain http. Use `newId()`.
- The instrumental is never edited, and the app never suggests lyrics.
- `src/audio` imports `../massembler/src/utils/audioAnalysis.ts` on purpose. The
  dev server may read that folder only: the suite root holds personal files.
- Never put real lyrics in tests, docs or commit messages.
