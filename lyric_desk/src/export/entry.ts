/** A song as an entry for lyrics.md: the words as written, without the repeats. */
import { parseLyricsDocument } from '../../../lyrics_book/src/parser/parse.ts'
import type { Song } from '../model/types.ts'

const trimmed = (text: string) => text.trim().replace(/\s+/g, ' ')

/** The words part by part. Shared ones come once; a later part only adds what it sings differently. */
export function stanzasOf(song: Song): string[][] {
  const written = new Map<string, Set<string>>()
  return song.sections
    .map(({ shared, lines }) => {
      const words = lines.map((line) => trimmed(line.text)).filter(Boolean)
      if (!shared) return words
      const known = written.get(shared)
      written.set(shared, new Set([...(known ?? []), ...words]))
      return known ? words.filter((text) => !known.has(text)) : words
    })
    .filter((words) => words.length)
}

export function entryOf(song: Song): string {
  const heading = [
    `## ${trimmed(song.title)}`,
    song.date && `(${song.date})`,
    song.authors.trim() && `by ${trimmed(song.authors)}`,
  ]
  const about = [heading.filter(Boolean).join(' '), song.link.trim(), song.original.trim() && `Original ${trimmed(song.original)}`]
  return [about.filter(Boolean), ...stanzasOf(song)].map((lines) => lines.join('\n')).join('\n\n') + '\n'
}

/** What lyrics_book would not read in an entry as it was meant, or would report as missing. */
export function entryProblems(song: Song): string[] {
  if (!song.title.trim()) return ['The song has no title.']
  const { songs, anomalies } = parseLyricsDocument(`# Album\n\n${entryOf(song)}`)
  const problems: string[] = []
  const [read] = songs
  if (!song.date) problems.push('There is no date.')
  else if (anomalies.some((a) => a.kind === 'date-missing' || a.kind === 'date-partial')) problems.push('The date is not a whole one, like 2026-12-26.')
  const title = [read.title, read.qualifier && `(${read.qualifier})`].filter(Boolean).join(' ')
  if (title !== trimmed(song.title)) problems.push(`The title would be read as “${title}”.`)
  const authors = song.authors.split(/[,/]/).map(trimmed).filter(Boolean)
  if (!authors.length) problems.push('There are no authors.')
  else if (read.authors.join() !== authors.join()) problems.push(`The authors would be read as “${read.authors.join(', ')}”.`)
  if (song.link.trim() && read.url !== song.link.trim()) problems.push('The link is not one: it has to start with https:// and hold no space.')

  const meant = stanzasOf(song).flat()
  const words = songs.flatMap((s) => s.stanzas.flatMap((stanza) => stanza.lines.map((line) => line.text)))
  // The link, when it is not one, comes back among the words.
  const lost = meant.find((text) => !words.includes(text))
  if (lost) problems.push(`The line “${lost}” would not be read as words: it looks like a heading or a note about the song.`)
  if (!meant.length) problems.push('There are no lines yet.')
  return problems
}
