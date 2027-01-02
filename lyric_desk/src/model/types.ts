import type { Note } from './effects.ts'

/** Beats of a song, and which of them start a bar. */
export interface Grid {
  /** Beat times in seconds, rising. */
  beats: number[]
  beatsPerBar: number
  /**
   * Times where a bar is known to start. Bars are counted from the last anchor
   * before them, and backwards from the first one.
   */
  anchors: number[]
}

export interface Line {
  id: string
  text: string
  /** Where it starts, in seconds from its section's start; null until placed. */
  at: number | null
  /** Its other versions, not chosen. */
  others: string[]
  /** Its words are for this place only, in a section that shares them. */
  own: boolean
}

/** Sections follow each other without gaps: each ends where the next starts. */
export interface Section {
  id: string
  start: number
  /** Where the start was before it was pulled to a bar, so a corrected grid can pull it again. */
  rough: number
  /** Sections that sound alike share a letter. */
  letter: string
  name: string
  /**
   * Sections with the same value here share their words: their lines have the
   * same ids in the same order. Each keeps its own times.
   */
  shared: string | null
  lines: Line[]
}

/** Words with no place in a line yet. */
export interface Scrap {
  id: string
  text: string
  /** The moment in the song it came to mind; null for a loose one. */
  at: number | null
}

export interface Loop {
  start: number
  end: number
}

/** Where the work stopped, to reopen there. Not part of the undo history. */
export interface View {
  sectionId: string | null
  loop: Loop | null
  looping: boolean
  position: number
}

/** How a take is heard; never part of its sound. Levels are against the voice, 1 being as loud. */
export interface Effects {
  /** `decay` and `preDelay` in seconds, `tone` and `lowCut` in Hz. */
  reverb: { level: number; decay: number; preDelay: number; tone: number; lowCut: number }
  /**
   * `note` follows the tempo; null for `time`, in seconds. `feedback` is what is
   * left of one echo in the next, `width` how far they go from side to side.
   */
  echo: { level: number; note: Note | null; time: number; feedback: number; tone: number; width: number }
}

/**
 * A recording of the voice over a stretch of the song. All its times are song
 * times, so correcting the map never moves it.
 */
export interface Take {
  id: string
  /** Counted from 1 within the song, and never given twice. */
  number: number
  /** The recording it plays, which the halves of a cut take share, and where that one's first sample belongs. */
  sound: { id: string; start: number }
  /** The stretch of it that is this take's: a little more than `range` on both sides. */
  start: number
  duration: number
  /** What was recorded over. */
  range: Loop
  /** The stretch worth keeping, and when that was decided; null until it is. */
  keep: Loop | null
  keptAt: number
  /** Stretches silenced by hand, in order. They mark the sound, so `nudge` moves them too. */
  cuts: Loop[]
  /** Moved by hand against the song, in seconds; positive is later. */
  nudge: number
  effects: Effects
  /** Whether the recording delay had been measured, or was only estimated. */
  measured: boolean
  /** The lines as they were when it was sung. */
  words: string[]
  createdAt: number
  /** Out of the way, but there until the deleted takes are emptied. */
  deleted: boolean
}

export interface Song {
  format: 6
  id: string
  title: string
  authors: string
  /** The day it was started, as YYYY-MM-DD. */
  date: string
  /** Where the instrumental comes from: its page, and the title its composer gave it. */
  link: string
  original: string
  notes: string
  audio: { name: string; duration: number }
  /** Null until the song has been listened to. */
  grid: Grid | null
  sections: Section[]
  scraps: Scrap[]
  takes: Take[]
  view: View
  createdAt: number
  /** Last change to the content. */
  updatedAt: number
  /** When it was last downloaded as a file. */
  filedAt: number | null
}
