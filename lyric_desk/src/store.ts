import { create } from 'zustand'
import type { Song, View } from './model/types.ts'
import type { Corrections } from './text/syllables.ts'

const UNDO_STEPS = 200
/** Edits to the same thing closer together than this are one undo step. */
const SAME_EDIT_MS = 1500
const CORRECTIONS_KEY = 'lyric_desk.syllables'

export interface State {
  /** The songs in this browser, newest work first; null until read. */
  songs: Song[] | null
  song: Song | null
  buffer: AudioBuffer | null
  audio: 'loading' | 'missing' | 'ready'
  /** 0 to 1 while the song is being listened to. */
  analysing: number | null
  playing: boolean
  clickOn: boolean
  volume: number
  /** A scrap being typed, with the moment it belongs to. */
  capture: { at: number } | null
  saved: 'saved' | 'saving' | 'failed'
  message: string | null
  corrections: Corrections
  past: Song[]
  future: Song[]
}

function readCorrections(): Corrections {
  try {
    return JSON.parse(localStorage.getItem(CORRECTIONS_KEY) ?? '{}')
  } catch {
    return {}
  }
}

export const useStore = create<State>()(() => ({
  songs: null,
  song: null,
  buffer: null,
  audio: 'loading',
  analysing: null,
  playing: false,
  clickOn: false,
  volume: 1,
  capture: null,
  saved: 'saved',
  message: null,
  corrections: readCorrections(),
  past: [],
  future: [],
}))

let lastEdit = { key: '', at: 0 }

/**
 * Changes the open song's content as an undoable step. Edits sharing a `key`
 * in quick succession, like typing in one line, are one step.
 */
export function edit(change: (song: Song) => Song, key = '') {
  const { song, past } = useStore.getState()
  if (!song) return
  const changed = change(song)
  if (changed === song) return
  const now = Date.now()
  const same = key !== '' && key === lastEdit.key && now - lastEdit.at < SAME_EDIT_MS && past.length > 0
  lastEdit = { key, at: now }
  useStore.setState({
    song: { ...changed, updatedAt: now },
    past: same ? past : [...past.slice(1 - UNDO_STEPS), song],
    future: [],
  })
}

/** Ends the current run of same-key edits, so the next one is a step of its own. */
export const endEdit = () => {
  lastEdit = { key: '', at: 0 }
}

/** Changes the song outside the history: what the analysis found, or when it was filed. */
export function amend(change: (song: Song) => Song) {
  const { song } = useStore.getState()
  if (song) useStore.setState({ song: change(song) })
}

export const setView = (view: Partial<View>) => amend((song) => ({ ...song, view: { ...song.view, ...view } }))

function travel(from: 'past' | 'future', to: 'past' | 'future') {
  const state = useStore.getState()
  const target = state[from][state[from].length - 1]
  if (!state.song || !target) return
  endEdit()
  const { view, filedAt } = state.song
  const known = target.sections.some((s) => s.id === view.sectionId)
  useStore.setState({
    song: {
      ...target,
      view: known ? view : { ...view, sectionId: target.sections[0].id, loop: null },
      filedAt,
      updatedAt: Date.now(),
    },
    [from]: state[from].slice(0, -1),
    [to]: [...state[to], state.song],
  })
}

export const undo = () => travel('past', 'future')
export const redo = () => travel('future', 'past')

export function correctSyllables(corrections: Corrections) {
  const all = { ...useStore.getState().corrections, ...corrections }
  useStore.setState({ corrections: all })
  try {
    localStorage.setItem(CORRECTIONS_KEY, JSON.stringify(all))
  } catch {
    // no storage: they last until the page closes
  }
}

export const say = (message: string | null) => useStore.setState({ message })
