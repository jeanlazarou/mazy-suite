/** Takes: which part they belong to, and which one is heard when. Pure. */
import type { Loop, Section, Song, Take } from './types.ts'

const overlap = (a: Loop, b: Loop) => Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start))

const spanOf = (song: Song, index: number): Loop => ({
  start: song.sections[index].start,
  end: song.sections[index + 1]?.start ?? song.audio.duration,
})

/** The stretch of song a take has sound for, as nudged. */
export const soundOf = (take: Take): Loop => ({
  start: take.start + take.nudge,
  end: take.start + take.nudge + take.duration,
})

/** The part a take shows in: the one it covers most of. */
export function homeOf(song: Song, take: Take): number {
  let home = 0
  let most = 0
  song.sections.forEach((_, i) => {
    const shared = overlap(spanOf(song, i), take.range)
    if (shared > most + 1e-6) [home, most] = [i, shared]
  })
  return home
}

export const takesOf = (song: Song, index: number) =>
  song.takes.filter((take) => !take.deleted && homeOf(song, take) === index)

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
 * they overlap, the one kept last covers the others.
 */
export function voiceSegments(takes: Take[]): VoiceSegment[] {
  let segments: VoiceSegment[] = []
  for (const take of takes.filter((t) => t.keep && !t.deleted).sort((a, b) => a.keptAt - b.keptAt)) {
    const sound = soundOf(take)
    const start = Math.max(0, sound.start, take.keep!.start)
    const end = Math.min(sound.end, take.keep!.end)
    if (end <= start) continue
    segments = segments.flatMap((s) => [
      ...(s.start < start ? [{ ...s, end: Math.min(s.end, start) }] : []),
      ...(s.end > end ? [{ ...s, start: Math.max(s.start, end) }] : []),
    ])
    segments.push({ takeId: take.id, start, end })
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
