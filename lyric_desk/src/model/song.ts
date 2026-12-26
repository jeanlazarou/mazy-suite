/** What can be done to a song. Every function returns a new song and changes nothing. */
import { barTimes, completeBeats, snapTo } from './grid.ts'
import { isSung } from './takes.ts'
import type { Grid, Line, Loop, Scrap, Section, Song } from './types.ts'

/** Not crypto.randomUUID, which browsers only offer on https pages. */
export const newId = () =>
  Date.now().toString(36) + Array.from({ length: 10 }, () => Math.floor(Math.random() * 36).toString(36)).join('')

/** No section gets shorter than this, in seconds. */
export const MIN_SECTION = 1

const newSection = (start: number, letter = '', rough = start): Section => ({
  id: newId(),
  start,
  rough,
  letter,
  name: '',
  lines: [],
})

export const newLine = (text = '', at: number | null = null): Line => ({ id: newId(), text, at })

export function newSong(fileName: string, duration: number, now = Date.now()): Song {
  const section = newSection(0)
  return {
    format: 2,
    id: newId(),
    title: fileName.replace(/\.[^.]+$/, ''),
    authors: '',
    notes: '',
    audio: { name: fileName, duration },
    grid: null,
    sections: [section],
    scraps: [],
    takes: [],
    view: { sectionId: section.id, loop: null, looping: true, position: 0 },
    createdAt: now,
    updatedAt: now,
    filedAt: null,
  }
}

/** A song as any version stored it, in today's shape. */
export function upgrade(song: Omit<Song, 'format' | 'takes'> & { format: number; takes?: Song['takes'] }): Song {
  return { ...song, format: 2, takes: song.takes ?? [] }
}

/* -------------------------------------------------------------- reading */

export const sectionEnd = (song: Song, index: number) => song.sections[index + 1]?.start ?? song.audio.duration

export function sectionIndexAt(song: Song, time: number): number {
  let index = 0
  while (index + 1 < song.sections.length && song.sections[index + 1].start <= time) index++
  return index
}

export const indexOfSection = (song: Song, id: string | null) => song.sections.findIndex((s) => s.id === id)

export function sectionLoop(song: Song, id: string): Loop | null {
  const index = indexOfSection(song, id)
  return index < 0 ? null : { start: song.sections[index].start, end: sectionEnd(song, index) }
}

/** What a section is called where it has no name: its letter, or its number. */
export const sectionTitle = (song: Song, index: number) =>
  song.sections[index].name.trim() || song.sections[index].letter || `Part ${index + 1}`

export type Progress = 'empty' | 'scraps' | 'words' | 'sung'

export function progressOf(song: Song, index: number): Progress {
  const section = song.sections[index]
  if (isSung(song, index)) return 'sung'
  if (section.lines.some((line) => line.text.trim())) return 'words'
  const end = index + 1 < song.sections.length ? sectionEnd(song, index) : Infinity
  return song.scraps.some((s) => s.at !== null && s.at >= section.start && s.at < end) ? 'scraps' : 'empty'
}

/* ------------------------------------------------------------- sections */

const changeSection = (song: Song, id: string, change: (section: Section) => Section): Song => ({
  ...song,
  sections: song.sections.map((s) => (s.id === id ? change(s) : s)),
})

/** Moves a section's start and leaves its words where they are in the song. */
function withStart(section: Section, start: number, rough: number): Section {
  const shift = section.start - start
  return {
    ...section,
    start,
    rough,
    lines: shift === 0 ? section.lines : section.lines.map((l) => (l.at === null ? l : { ...l, at: Math.max(0, l.at + shift) })),
  }
}

export const renameSection = (song: Song, id: string, name: string) => changeSection(song, id, (s) => ({ ...s, name }))

/** Moves the boundary at a section's start, kept clear of its neighbours. */
export function moveSectionStart(song: Song, id: string, time: number, free = false): Song {
  const index = indexOfSection(song, id)
  if (index <= 0) return song
  const low = song.sections[index - 1].start + MIN_SECTION
  const high = sectionEnd(song, index) - MIN_SECTION
  if (high < low) return song
  const rough = Math.min(high, Math.max(low, time))
  const snapped = free || !song.grid ? rough : snapTo(barTimes(song.grid), rough)
  const start = snapped < low || snapped > high ? rough : snapped
  return changeSection(song, id, (s) => withStart(s, start, start === rough ? rough : time))
}

/**
 * Cuts a section in two at the bar nearest to `time`. The lines from the first
 * one placed after the cut go with the second part.
 */
export function splitSection(song: Song, time: number): { song: Song; id: string } | null {
  const at = song.grid ? snapTo(barTimes(song.grid), time) : time
  const index = sectionIndexAt(song, at)
  const section = song.sections[index]
  if (at - section.start < MIN_SECTION || sectionEnd(song, index) - at < MIN_SECTION) return null
  const cut = section.lines.findIndex((l) => l.at !== null && section.start + l.at >= at - 0.01)
  const kept = cut < 0 ? section.lines : section.lines.slice(0, cut)
  const moved = cut < 0 ? [] : section.lines.slice(cut)
  const second: Section = {
    ...newSection(at, section.letter, time),
    lines: moved.map((l) => (l.at === null ? l : { ...l, at: Math.max(0, l.at + section.start - at) })),
  }
  const sections = [...song.sections]
  sections.splice(index, 1, { ...section, lines: kept }, second)
  return { song: { ...song, sections }, id: second.id }
}

/** Joins a section with the one after it; the first one's name wins. */
export function joinWithNext(song: Song, id: string): Song {
  const index = indexOfSection(song, id)
  const next = song.sections[index + 1]
  if (index < 0 || !next) return song
  const section = song.sections[index]
  const joined: Section = {
    ...section,
    name: section.name || next.name,
    lines: [
      ...section.lines,
      ...next.lines.map((l) => (l.at === null ? l : { ...l, at: l.at + next.start - section.start })),
    ],
  }
  const sections = [...song.sections]
  sections.splice(index, 2, joined)
  return { ...song, sections }
}

/** A corrected grid, with every section start pulled to its bars again. */
export function setGrid(song: Song, grid: Grid): Song {
  const bars = barTimes(grid)
  const sections: Section[] = []
  song.sections.forEach((section, i) => {
    if (i === 0) {
      sections.push(section)
      return
    }
    const low = sections[i - 1].start + MIN_SECTION
    const high = (song.sections[i + 1]?.rough ?? song.audio.duration) - MIN_SECTION
    const start = snapTo(bars, section.rough)
    if (start >= low && start <= high) sections.push(withStart(section, start, section.rough))
    else sections.push(section.start >= low ? section : withStart(section, low, section.rough))
  })
  return { ...song, grid, sections }
}

export interface Heard {
  beats: number[]
  sections: { start: number; label: string }[]
}

/** The song map as the analysis hears it. Words already written keep their moment. */
export function applyAnalysis(song: Song, heard: Heard): Song {
  const { duration } = song.audio
  const beats = completeBeats(heard.beats, duration)
  const grid: Grid = { beats, beatsPerBar: 4, anchors: beats.slice(0, 1) }
  // Only a song still in one piece: cuts made by hand are not thrown away.
  if (song.sections.length > 1 || heard.sections.length < 2) return setGrid(song, grid)

  const bars = barTimes(grid)
  const old = song.sections[0]
  const sections: Section[] = [{ ...old, letter: heard.sections[0].label, lines: [] }]
  for (const { start: rough, label } of heard.sections.slice(1)) {
    const start = snapTo(bars, rough)
    if (start - sections[sections.length - 1].start < MIN_SECTION || duration - start < MIN_SECTION) continue
    sections.push(newSection(start, label, rough))
  }
  const mapped: Song = { ...song, grid, sections }
  for (const line of old.lines) {
    const time = line.at === null ? 0 : old.start + line.at
    const home = sections[sectionIndexAt(mapped, time)]
    home.lines.push(line.at === null ? line : { ...line, at: time - home.start })
  }
  return mapped
}

/* ---------------------------------------------------------------- lines */

const changeLines = (song: Song, sectionId: string, change: (lines: Line[]) => Line[]) =>
  changeSection(song, sectionId, (s) => ({ ...s, lines: change(s.lines) }))

export const insertLines = (song: Song, sectionId: string, index: number, lines: Line[]) =>
  changeLines(song, sectionId, (all) => [...all.slice(0, index), ...lines, ...all.slice(index)])

export const changeLine = (song: Song, sectionId: string, lineId: string, change: Partial<Line>) =>
  changeLines(song, sectionId, (all) => all.map((l) => (l.id === lineId ? { ...l, ...change } : l)))

export function removeLine(song: Song, sectionId: string, lineId: string): Song {
  // The same song when it is already gone, so that leaving its field is no undo step.
  if (!song.sections.some((s) => s.id === sectionId && s.lines.some((l) => l.id === lineId))) return song
  return changeLines(song, sectionId, (all) => all.filter((l) => l.id !== lineId))
}

export function moveLine(song: Song, sectionId: string, lineId: string, by: -1 | 1): Song {
  return changeLines(song, sectionId, (all) => {
    const from = all.findIndex((l) => l.id === lineId)
    const to = from + by
    if (from < 0 || to < 0 || to >= all.length) return all
    const lines = [...all]
    ;[lines[from], lines[to]] = [lines[to], lines[from]]
    return lines
  })
}

/** Sets where a line starts, given in song time and held inside its section. */
export function placeLine(song: Song, sectionId: string, lineId: string, time: number): Song {
  const index = indexOfSection(song, sectionId)
  if (index < 0) return song
  const { start } = song.sections[index]
  const at = Math.min(sectionEnd(song, index) - start, Math.max(0, time - start))
  return changeLine(song, sectionId, lineId, { at })
}

/** The line being sung at a moment: the last one placed before it. */
export function lineAt(section: Section, time: number): Line | null {
  let current: Line | null = null
  for (const line of section.lines) {
    if (line.at === null || section.start + line.at > time + 0.01) continue
    if (!current || line.at >= current.at!) current = line
  }
  return current
}

/* --------------------------------------------------------------- scraps */

export const addScrap = (song: Song, text: string, at: number | null): Song => ({
  ...song,
  scraps: [...song.scraps, { id: newId(), text, at }],
})

export const changeScrap = (song: Song, id: string, change: Partial<Scrap>): Song => ({
  ...song,
  scraps: song.scraps.map((s) => (s.id === id ? { ...s, ...change } : s)),
})

export const removeScrap = (song: Song, id: string): Song => ({
  ...song,
  scraps: song.scraps.filter((s) => s.id !== id),
})

/**
 * Turns a scrap into a line. Dropped at an `index` it goes there; else a pinned
 * one goes among the lines by its moment, and a loose one goes last.
 */
export function scrapToLine(song: Song, scrapId: string, sectionId: string, index?: number): { song: Song; line: Line } | null {
  const scrap = song.scraps.find((s) => s.id === scrapId)
  const at = indexOfSection(song, sectionId)
  if (!scrap || at < 0) return null
  const section = song.sections[at]
  const inside = scrap.at !== null && scrap.at >= section.start && scrap.at <= sectionEnd(song, at)
  const line = newLine(scrap.text, inside ? scrap.at! - section.start : null)
  let place = index
  if (place === undefined) {
    const later = line.at === null ? -1 : section.lines.findIndex((l) => l.at !== null && l.at > line.at!)
    place = later < 0 ? section.lines.length : later
  }
  return { song: insertLines(removeScrap(song, scrapId), sectionId, place, [line]), line }
}

/** Takes a line out without losing its words. */
export function lineToScrap(song: Song, sectionId: string, lineId: string): Song {
  const section = song.sections.find((s) => s.id === sectionId)
  const line = section?.lines.find((l) => l.id === lineId)
  if (!section || !line) return song
  return addScrap(removeLine(song, sectionId, lineId), line.text, line.at === null ? null : section.start + line.at)
}
