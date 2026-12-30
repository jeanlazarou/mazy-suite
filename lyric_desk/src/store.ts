import { create } from 'zustand'
import { DEFAULT_EFFECTS } from './model/effects.ts'
import type { Effects, Loop, Song, Take, View } from './model/types.ts'
import type { Corrections } from './text/syllables.ts'

const UNDO_STEPS = 200
/** Edits to the same thing closer together than this are one undo step. */
const SAME_EDIT_MS = 1500
const CORRECTIONS_KEY = 'lyric_desk.syllables'
/** The one amount there was before each take had its effects: read, never written. */
const REVERB_KEY = 'lyric_desk.reverb'
const EFFECTS_KEY = 'lyric_desk.effects'
const AUTHORS_KEY = 'lyric_desk.authors'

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
  /** Kept takes are heard with the song. */
  voiceOn: boolean
  voiceVolume: number
  /** Off to hear the takes as recorded. */
  effectsOn: boolean
  /** Those the next take will have: the last ones set. */
  effects: Effects
  /** Off to hear the voice alone. */
  musicOn: boolean
  /** The one take being listened to, and the stretch it goes round. */
  audition: { takeId: string; loop: Loop } | null
  /** `lead` until the music reaches the part to record. */
  recording: { phase: 'lead' | 'on'; takes: number } | null
  micPanel: boolean
  exporting: boolean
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

/** What takes were heard with before they had their own effects. */
export function oldEffects(): Effects {
  try {
    const level = Number(localStorage.getItem(REVERB_KEY) ?? NaN)
    if (level >= 0 && level <= 1) return { ...DEFAULT_EFFECTS, reverb: { ...DEFAULT_EFFECTS.reverb, level } }
  } catch {
    // no storage: there was nothing to remember
  }
  return DEFAULT_EFFECTS
}

/** The last ones set in any song. */
export function rememberedEffects(): Effects {
  try {
    const { reverb, echo } = JSON.parse(localStorage.getItem(EFFECTS_KEY) ?? '')
    return { reverb: { ...DEFAULT_EFFECTS.reverb, ...reverb }, echo: { ...DEFAULT_EFFECTS.echo, ...echo } }
  } catch {
    return oldEffects()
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
  voiceOn: true,
  voiceVolume: 1,
  effectsOn: true,
  effects: rememberedEffects(),
  musicOn: true,
  audition: null,
  recording: null,
  micPanel: false,
  exporting: false,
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

/**
 * Changes the takes, outside the undo history: undoing a word must not take a
 * recording away. Deleted takes have their own way back.
 */
export const changeTakes = (change: (takes: Take[]) => Take[]) =>
  amend((song) => {
    const takes = change(song.takes)
    return takes === song.takes ? song : { ...song, takes, updatedAt: Date.now() }
  })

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
      takes: state.song.takes,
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

export function rememberEffects(effects: Effects) {
  useStore.setState({ effects })
  try {
    localStorage.setItem(EFFECTS_KEY, JSON.stringify(effects))
  } catch {
    // no storage: they last until the page closes
  }
}

/** The authors last written, for the next song. */
export function rememberedAuthors(): string {
  try {
    return localStorage.getItem(AUTHORS_KEY) ?? ''
  } catch {
    return ''
  }
}
export function rememberAuthors(authors: string) {
  try {
    localStorage.setItem(AUTHORS_KEY, authors)
  } catch {
    // no storage: they have to be written again
  }
}

export const say = (message: string | null) => useStore.setState({ message })
