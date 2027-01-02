/** What can be done to a song. Every function returns a new song and changes nothing. */
import { barTimes, completeBeats, snapTo } from './grid.ts'
import { DEFAULT_EFFECTS } from './effects.ts'
import { isSung } from './takes.ts'
import type { Effects, Grid, Line, Loop, Scrap, Section, Song, Take } from './types.ts'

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
  shared: null,
  lines: [],
})

export const newLine = (text = '', at: number | null = null): Line => ({ id: newId(), text, at, others: [], own: false })

/** A day as the lyrics file writes it, in the time zone here. */
export function dayOf(time: number): string {
  const date = new Date(time)
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
}

export function newSong(fileName: string, duration: number, now = Date.now()): Song {
  const section = newSection(0)
  return {
    format: 6,
    id: newId(),
    title: fileName.replace(/\.[^.]+$/, ''),
    authors: '',
    date: dayOf(now),
    link: '',
    original: '',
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

type OldLine = Pick<Line, 'id' | 'text' | 'at'> & Partial<Line>
type OldSection = Omit<Section, 'shared' | 'lines'> & { shared?: string | null; lines: OldLine[] }
type Since = 'cuts' | 'effects' | 'sound'
type OldTake = Omit<Take, Since> & Partial<Pick<Take, Since>>
type Added = 'date' | 'link' | 'original'
type OldSong = Omit<Song, 'format' | 'sections' | 'takes' | Added> & {
  format: number
  sections: OldSection[]
  takes?: OldTake[]
} & Partial<Pick<Song, Added>>

/** A song as any version stored it, in today's shape. `effects` is for takes from before they had their own. */
export const upgrade = (song: OldSong, effects: Effects = DEFAULT_EFFECTS): Song => ({
  ...song,
  format: 6,
  takes: (song.takes ?? []).map((t) => ({
    ...t,
    cuts: t.cuts ?? [],
    effects: t.effects ?? effects,
    sound: t.sound ?? { id: t.id, start: t.start },
  })),
  date: song.date ?? dayOf(song.createdAt),
  link: song.link ?? '',
  original: song.original ?? '',
  sections: song.sections.map((s) => ({
    ...s,
    shared: s.shared ?? null,
    lines: s.lines.map((l) => ({ ...l, others: l.others ?? [], own: l.own ?? false })),
  })),
})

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
export function splitSection(whole: Song, time: number): { song: Song; id: string } | null {
  const at = whole.grid ? snapTo(barTimes(whole.grid), time) : time
  const index = sectionIndexAt(whole, at)
  const song = separate(whole, whole.sections[index].id)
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
export function joinWithNext(whole: Song, id: string): Song {
  const index = indexOfSection(whole, id)
  if (index < 0 || !whole.sections[index + 1]) return whole
  const song = separate(separate(whole, id), whole.sections[index + 1].id)
  const next = song.sections[index + 1]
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

const lineOf = (song: Song, sectionId: string, lineId: string) =>
  song.sections.find((s) => s.id === sectionId)?.lines.find((l) => l.id === lineId)

/** Changes a section's lines, and in the same way those of the sections sharing its words. */
function changeLines(song: Song, sectionId: string, change: (lines: Line[], here: boolean) => Line[]): Song {
  const shared = song.sections.find((s) => s.id === sectionId)?.shared
  return {
    ...song,
    sections: song.sections.map((s) =>
      s.id === sectionId || (shared && s.shared === shared) ? { ...s, lines: change(s.lines, s.id === sectionId) } : s
    ),
  }
}

/** The times of new lines are those of this place; the others are still to be sung through. */
export const insertLines = (song: Song, sectionId: string, index: number, lines: Line[]) =>
  changeLines(song, sectionId, (all, here) => [
    ...all.slice(0, index),
    ...(here ? lines : lines.map((l) => ({ ...l, at: null }))),
    ...all.slice(index),
  ])

/** New words go everywhere the line is shared; a time, or the words of a line of its own, stay here. */
export function changeLine(song: Song, sectionId: string, lineId: string, change: Partial<Omit<Line, 'id' | 'own'>>): Song {
  const { at: _, ...words } = change
  const alone = lineOf(song, sectionId, lineId)?.own ?? false
  return changeLines(song, sectionId, (all, here) =>
    all.map((l) => {
      if (l.id !== lineId) return l
      if (here) return { ...l, ...change }
      return alone || l.own ? l : { ...l, ...words }
    })
  )
}

/** Takes a line out everywhere it is shared. Words it had in one of the other places only become scraps. */
export function removeLine(song: Song, sectionId: string, lineId: string): Song {
  // The same song when it is already gone, so that leaving its field is no undo step.
  if (!lineOf(song, sectionId, lineId)) return song
  const without = changeLines(song, sectionId, (all) => all.filter((l) => l.id !== lineId))
  const { shared } = song.sections.find((s) => s.id === sectionId)!
  if (!shared) return without
  return song.sections
    .filter((s) => s.shared === shared && s.id !== sectionId)
    .flatMap((s) => s.lines.filter((l) => l.id === lineId && l.own).map((l) => ({ s, l })))
    .reduce((now, { s, l }) => keepWords(now, s, l), without)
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

/** Every version of a line, as scraps at its moment. */
const keepWords = (song: Song, section: Section, line: Line): Song =>
  [...new Set([line.text, ...line.others].map((text) => text.trim()))]
    .filter(Boolean)
    .reduce((now, text) => addScrap(now, text, line.at === null ? null : section.start + line.at), song)

/** Takes a line out without losing its words. */
export function lineToScrap(song: Song, sectionId: string, lineId: string): Song {
  const section = song.sections.find((s) => s.id === sectionId)
  const line = lineOf(song, sectionId, lineId)
  if (!section || !line) return song
  const without = line.own ? changeLine(song, sectionId, lineId, { text: '', others: [] }) : removeLine(song, sectionId, lineId)
  return keepWords(without, section, line)
}

/* --------------------------------------------------------- shared words */

/** The sections singing the same words as this one, itself included. */
export function sharing(song: Song, id: string): number[] {
  const shared = song.sections.find((s) => s.id === id)?.shared
  return shared ? song.sections.flatMap((s, i) => (s.shared === shared ? [i] : [])) : []
}

/** Words shared by one section only are not shared. */
function tidy(song: Song): Song {
  const count = new Map<string, number>()
  for (const { shared } of song.sections) if (shared) count.set(shared, (count.get(shared) ?? 0) + 1)
  if (![...count.values()].includes(1)) return song
  return {
    ...song,
    sections: song.sections.map((s) =>
      s.shared && count.get(s.shared) === 1 ? { ...s, shared: null, lines: s.lines.filter((l) => l.text.trim()).map((l) => ({ ...l, own: false })) } : s
    ),
  }
}

/** Gives a section words of its own again, the same for now. */
export function separate(song: Song, id: string): Song {
  if (!song.sections.find((s) => s.id === id)?.shared) return song
  return tidy(
    changeSection(song, id, (s) => ({
      ...s,
      shared: null,
      // Not sung here means no line at all once it stands alone.
      lines: s.lines.filter((l) => l.text.trim()).map((l) => ({ ...l, id: newId(), own: false })),
    }))
  )
}

/**
 * Makes a section sing the words of another one, starting from its times.
 * The words it had become scraps.
 */
export function useWordsOf(song: Song, id: string, sourceId: string): Song {
  const source = song.sections.find((s) => s.id === sourceId)
  const index = indexOfSection(song, id)
  if (!source || index < 0 || id === sourceId || (source.shared && source.shared === song.sections[index].shared)) return song
  const target = song.sections[index]
  const length = sectionEnd(song, index) - target.start
  const shared = source.shared ?? newId()
  const lines = source.lines.map((l) => ({ ...l, own: false, at: l.at !== null && l.at < length ? l.at : null }))
  // Where the source has a line of its own, the words are those of the other places.
  const common = song.sections.filter((s) => s.shared === shared && s.id !== sourceId).flatMap((s) => s.lines.filter((l) => !l.own))
  const joined = {
    ...song,
    sections: song.sections.map((s) => {
      if (s.id === sourceId) return { ...s, shared }
      if (s.id !== id) return s
      return {
        ...s,
        name: s.name || source.name,
        shared,
        lines: lines.map((l) => {
          const same = source.lines.find((o) => o.id === l.id)!.own ? common.find((o) => o.id === l.id) : undefined
          return same ? { ...l, text: same.text, others: same.others } : l
        }),
      }
    }),
  }
  // Words it shared are still sung elsewhere.
  const lost = target.shared ? target.lines.filter((l) => l.own) : target.lines
  return tidy(lost.reduce((now, l) => keepWords(now, target, l), joined))
}

/** Lets a shared line have other words in this place, or takes the shared ones again. */
export function setOwn(song: Song, sectionId: string, lineId: string, own: boolean): Song {
  const section = song.sections.find((s) => s.id === sectionId)
  const line = lineOf(song, sectionId, lineId)
  if (!section?.shared || !line || line.own === own) return song
  const change = (to: Partial<Line>) =>
    changeSection(song, sectionId, (s) => ({ ...s, lines: s.lines.map((l) => (l.id === lineId ? { ...l, ...to } : l)) }))
  if (own) return change({ own })
  const places = song.sections
    .filter((s) => s.shared === section.shared && s.id !== sectionId)
    .flatMap((s) => s.lines.filter((l) => l.id === lineId))
  const common = places.find((l) => !l.own) ?? places[0]
  const back = change({ own, text: common.text, others: common.others })
  // The words given up stay with the line, as versions of it.
  const given = [line.text, ...line.others].filter((text) => text.trim() && text !== common.text && !common.others.includes(text))
  return given.length ? changeLine(back, sectionId, lineId, { others: [...common.others, ...new Set(given)] }) : back
}

/* ------------------------------------------------------------- versions */

/** Keeps the words of a line and starts another version from them. */
export function addVersion(song: Song, sectionId: string, lineId: string): Song {
  const line = lineOf(song, sectionId, lineId)
  if (!line?.text.trim() || line.others.includes(line.text)) return song
  return changeLine(song, sectionId, lineId, { others: [...line.others, line.text] })
}

/** Another version takes the line's place, and the line takes its. */
export function chooseVersion(song: Song, sectionId: string, lineId: string, text: string): Song {
  const line = lineOf(song, sectionId, lineId)
  if (!line?.others.includes(text)) return song
  const others = line.others.flatMap((other) => (other !== text ? [other] : line.text.trim() ? [line.text] : []))
  return changeLine(song, sectionId, lineId, { text, others })
}

export function dropVersion(song: Song, sectionId: string, lineId: string, text: string): Song {
  const line = lineOf(song, sectionId, lineId)
  return line ? changeLine(song, sectionId, lineId, { others: line.others.filter((other) => other !== text) }) : song
}

/**
 * Once a line is left: an unfinished version goes away, and so does a line
 * without words, unless being empty is what it is for.
 */
export function settleLine(song: Song, sectionId: string, lineId: string): Song {
  const line = lineOf(song, sectionId, lineId)
  if (!line) return song
  if (line.text.trim()) return line.others.includes(line.text) ? dropVersion(song, sectionId, lineId, line.text) : song
  if (line.others.length) return changeLine(song, sectionId, lineId, { text: line.others.at(-1)!, others: line.others.slice(0, -1) })
  return line.own ? song : removeLine(song, sectionId, lineId)
}
