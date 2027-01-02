/** Takes: which part they belong to, and which one is heard when. Pure. */
import type { Loop, Section, Song, Take } from './types.ts'

export const overlap = (a: Loop, b: Loop) => Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start))

const spanOf = (song: Song, index: number): Loop => ({
  start: song.sections[index].start,
  end: song.sections[index + 1]?.start ?? song.audio.duration,
})

/** The stretch of song a take has sound for, as nudged. */
export const soundOf = (take: Take): Loop => ({
  start: take.start + take.nudge,
  end: take.start + take.nudge + take.duration,
})

/** Where the first sample of its recording belongs, as nudged. */
export const originOf = (take: Take) => take.sound.start + take.nudge

const moved = (loop: Loop, by: number): Loop => ({ start: loop.start + by, end: loop.end + by })

/** What a take sings over a stretch: where it has sound, less what was cut out of it. */
export function piecesOf(take: Take, stretch: Loop): Loop[] {
  const sound = soundOf(take)
  let pieces = [{ start: Math.max(0, sound.start, stretch.start), end: Math.min(sound.end, stretch.end) }]
  for (const cut of cutsOf(take)) pieces = pieces.flatMap((piece) => without(piece, cut))
  return pieces.filter((piece) => piece.end > piece.start)
}

/** What is left of a stretch once another is taken out of it. */
const without = <T extends Loop>(from: T, out: Loop): T[] => [
  ...(from.start < out.start ? [{ ...from, end: Math.min(from.end, out.start) }] : []),
  ...(from.end > out.end ? [{ ...from, start: Math.max(from.start, out.end) }] : []),
]

/** Where the silenced stretches are in the song, as nudged. */
export const cutsOf = (take: Take): Loop[] => take.cuts.map((cut) => moved(cut, take.nudge))

/** The cuts of a take with one more, given in song time; those that touch become one. */
export function withCut(take: Take, stretch: Loop): Loop[] {
  const cuts: Loop[] = []
  for (const cut of [...take.cuts, moved(stretch, -take.nudge)].sort((a, b) => a.start - b.start)) {
    const last = cuts[cuts.length - 1]
    if (last && cut.start <= last.end) cuts[cuts.length - 1] = { start: last.start, end: Math.max(last.end, cut.end) }
    else cuts.push(cut)
  }
  return cuts
}

/** No half of a cut take is shorter. */
const MIN_HALF_S = 0.25
/** What each half has of the other, so that its edge can still be moved. */
const PAST_CUT_S = 1.5

const both = (a: Loop, b: Loop): Loop | null => {
  const shared = { start: Math.max(a.start, b.start), end: Math.min(a.end, b.end) }
  return shared.end > shared.start ? shared : null
}

/**
 * The two takes that one becomes when cut at a moment of the song, which sound
 * the same together; null too close to its edges. They need an id and a number.
 */
export function halvesOf(song: Song, take: Take, at: number): [Take, Take] | null {
  const { range, keep } = take
  if (at - range.start < MIN_HALF_S || range.end - at < MIN_HALF_S) return null
  const sound = soundOf(take)
  const changed = wordsChanged(song, take)
  const half = (side: Loop): Take => {
    const own = { start: Math.max(sound.start, side.start - PAST_CUT_S), end: Math.min(sound.end, side.end + PAST_CUT_S) }
    const part = both(range, side)!
    return {
      ...take,
      start: own.start - take.nudge,
      duration: own.end - own.start,
      range: part,
      keep: keep && both(keep, side),
      cuts: take.cuts.filter((cut) => overlap(moved(cut, take.nudge), own) > 0),
      // Which of the old words were sung where is not known.
      words: changed ? take.words : wordsUnder(song, part),
    }
  }
  return [half({ start: -Infinity, end: at }), half({ start: at, end: Infinity })]
}

/** The part a take belongs to: the one it covers most of. */
export function homeOf(song: Song, take: Take): number {
  let home = 0
  let most = 0
  song.sections.forEach((_, i) => {
    const shared = overlap(spanOf(song, i), take.range)
    if (shared > most + 1e-6) [home, most] = [i, shared]
  })
  return home
}

/** Less than this over the edge of a part is only a word running past it. */
const IN_PART_S = 1
/** How far past the edges of a part its takes are shown and heard. */
const OVER_EDGE_S = 2

/** The parts a stretch covers. */
export const partsUnder = (song: Song, stretch: Loop): number[] =>
  song.sections.map((_, i) => i).filter((i) => overlap(spanOf(song, i), stretch) >= IN_PART_S)

/** Every part a take was sung over; its home, however short the take. */
export function partsOf(song: Song, take: Take): number[] {
  const parts = partsUnder(song, take.range)
  return parts.length ? parts : [homeOf(song, take)]
}

export const takesOf = (song: Song, index: number) =>
  song.takes.filter((take) => !take.deleted && partsOf(song, take).includes(index))

/** A stretch as seen from one part: a little over its edges is let in, more is cut at the edge. */
export function withinPart(song: Song, index: number, stretch: Loop): Loop {
  const { start, end } = spanOf(song, index)
  return {
    start: stretch.start < start - OVER_EDGE_S ? start : stretch.start,
    end: stretch.end > end + OVER_EDGE_S ? end : stretch.end,
  }
}

/** Sung: a kept take belongs here, or one from elsewhere covers half of it. */
export function isSung(song: Song, index: number): boolean {
  const span = spanOf(song, index)
  return song.takes.some(
    (take) =>
      take.keep !== null &&
      !take.deleted &&
      (homeOf(song, take) === index || overlap(span, take.keep) >= (span.end - span.start) / 2)
  )
}

export interface VoiceSegment extends Loop {
  takeId: string
}

/**
 * What is heard of the kept takes, in song order and never two at once: where
 * they overlap, the one kept last covers the others, except where it was cut.
 */
export function voiceSegments(takes: Take[]): VoiceSegment[] {
  let segments: VoiceSegment[] = []
  for (const take of takes.filter((t) => t.keep && !t.deleted).sort((a, b) => a.keptAt - b.keptAt)) {
    for (const piece of piecesOf(take, take.keep!)) {
      segments = segments.flatMap((s) => without(s, piece))
      segments.push({ takeId: take.id, ...piece })
    }
  }
  return segments.sort((a, b) => a.start - b.start)
}

function linesUnder(section: Section, span: Loop, range: Loop): string[] {
  const lines = section.lines.filter((line) => line.text.trim())
  const placed = lines.filter((line) => line.at !== null)
  const covered = overlap(span, range) >= 0.8 * (span.end - span.start)
  if (covered || !placed.length) return lines.map((line) => line.text.trim())
  const starts = placed.map((line) => span.start + line.at!).sort((a, b) => a - b)
  return placed
    .filter((line) => {
      const start = span.start + line.at!
      const end = starts.find((time) => time > start) ?? span.end
      return overlap({ start, end }, range) > (end - start) / 2
    })
    .map((line) => line.text.trim())
}

/** The words there are to sing over a stretch. */
export const wordsUnder = (song: Song, range: Loop): string[] =>
  song.sections.flatMap((section, i) => {
    const span = spanOf(song, i)
    return overlap(span, range) >= Math.min(1, (span.end - span.start) / 2) ? linesUnder(section, span, range) : []
  })

export const wordsChanged = (song: Song, take: Take) =>
  JSON.stringify(wordsUnder(song, take.range)) !== JSON.stringify(take.words)

export const nextNumber = (takes: Take[]) => takes.reduce((most, take) => Math.max(most, take.number), 0) + 1

/** Takes that only this browser has: made since the song was last saved as a file. */
export const unfiledTakes = (song: Song) =>
  song.takes.filter((take) => !take.deleted && take.createdAt > (song.filedAt ?? 0)).length
