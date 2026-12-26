/** Stores the open song a moment after every change. */
import { heldSounds } from '../audio/sounds.ts'
import { newId } from '../model/song.ts'
import type { Song } from '../model/types.ts'
import { amend, say, useStore } from '../store.ts'
import { ConflictError, createSong, readSong, writeSong } from './db.ts'

const DELAY_MS = 500

let rev = 0
let written: Song | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let writing: Promise<void> = Promise.resolve()

/** Call with a song just read or created, before it goes in the store. */
export function follow(song: Song, itsRev: number) {
  written = song
  rev = itsRev
}

async function write() {
  const { song } = useStore.getState()
  if (!song || song === written) return
  try {
    rev = await writeSong(song, rev, heldSounds())
    written = song
    if (useStore.getState().song === song) useStore.setState({ saved: 'saved' })
  } catch (error) {
    if (error instanceof ConflictError) await keepBoth(song)
    else {
      console.error('Autosave failed:', error)
      useStore.setState({ saved: 'failed' })
    }
  }
}

/** Another tab wrote this song, or deleted it: neither version may overwrite the other. */
async function keepBoth(song: Song) {
  const stored = await readSong(song.id)
  const copy = { ...song, id: newId(), title: stored ? `${song.title} (other tab)` : song.title }
  await createSong(copy, stored?.audio ?? null, heldSounds())
  follow(copy, 1)
  amend((now) => ({ ...now, id: copy.id, title: now.title === song.title ? copy.title : now.title }))
  if (stored) say('This song was also changed in another tab. Both versions are kept: this one is now a song of its own.')
}

/** Writes what is not written yet; writes never overlap. */
export function flush(): Promise<void> {
  clearTimeout(timer)
  timer = undefined
  writing = writing.then(write).catch((error) => {
    console.error('Autosave failed:', error)
    useStore.setState({ saved: 'failed' })
  })
  return writing
}

export function startAutosave() {
  useStore.subscribe((state, before) => {
    if (state.song === before.song || !state.song || state.song === written) return
    if (state.saved === 'saved') useStore.setState({ saved: 'saving' })
    clearTimeout(timer)
    timer = setTimeout(flush, DELAY_MS)
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flush()
  })
  window.addEventListener('beforeunload', (event) => {
    const { song } = useStore.getState()
    if (!song || song === written) return
    void flush()
    // Where the work stopped is not worth holding the page for; words are.
    if (song.updatedAt !== written?.updatedAt) event.preventDefault()
  })
}
