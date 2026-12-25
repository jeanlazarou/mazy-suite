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

export interface Song {
  format: 1
  id: string
  title: string
  authors: string
  notes: string
  audio: { name: string; duration: number }
  /** Null until the song has been listened to. */
  grid: Grid | null
  sections: Section[]
  scraps: Scrap[]
  view: View
  createdAt: number
  /** Last change to the content. */
  updatedAt: number
  /** When it was last downloaded as a file. */
  filedAt: number | null
}
