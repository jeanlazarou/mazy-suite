/** A draft SRT for player_editor: every line that has a time, repeats included. */
import type { Song } from '../model/types.ts'
import { countLine, type Corrections } from '../text/syllables.ts'

/** How long a line stays, as measured on the lyrics already timed by hand. */
const LINE_MS = 1000
const SYLLABLE_MS = 210
const GAP_MS = 50
/** Lines closer than this cannot both be shown. */
const CLOSEST_MS = 100

export interface SungLine {
  sectionId: string
  lineId: string
  text: string
}

export interface Draft {
  srt: string
  count: number
  /** Lines without a time, left out. */
  untimed: SungLine[]
  /** Lines starting with the one before them, or almost, and put just after it. */
  together: SungLine[]
}

function timecode(ms: number) {
  const pad = (n: number, width = 2) => String(Math.floor(n)).padStart(width, '0')
  return `${pad(ms / 3_600_000)}:${pad((ms / 60_000) % 60)}:${pad((ms / 1000) % 60)},${pad(ms % 1000, 3)}`
}

export function draftOf(song: Song, corrections: Corrections): Draft {
  const untimed: SungLine[] = []
  const together: SungLine[] = []
  const sung: (SungLine & { start: number })[] = []
  for (const section of song.sections) {
    for (const line of section.lines) {
      const text = line.text.trim().replace(/\s+/g, ' ')
      if (!text) continue
      const at = { sectionId: section.id, lineId: line.id, text }
      if (line.at === null) untimed.push(at)
      else sung.push({ ...at, start: Math.round((section.start + line.at) * 1000) })
    }
  }
  sung.sort((a, b) => a.start - b.start)
  sung.forEach((line, i) => {
    const soonest = i ? sung[i - 1].start + CLOSEST_MS : 0
    if (line.start >= soonest) return
    line.start = soonest
    together.push({ sectionId: line.sectionId, lineId: line.lineId, text: line.text })
  })
  const srt = sung
    .map(({ text, start }, i) => {
      const next = sung[i + 1]?.start ?? Infinity
      const end = Math.min(start + LINE_MS + SYLLABLE_MS * countLine(text, corrections), next - GAP_MS)
      return `${i + 1}\n${timecode(start)} --> ${timecode(end)}\n${text}\n`
    })
    .join('\n')
  return { srt, count: sung.length, untimed, together }
}

/** Named after the title as the player looks for it, which leaves the mark of a variant out. */
export const srtName = (title: string) => `${title.trim().replace(/[*+]$/, '').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'song'}.srt`
