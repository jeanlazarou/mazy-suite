/** A song as one downloadable file: a ZIP, so that recordings can join the words later. */
import JSZip from 'jszip'
import type { Song } from '../model/types.ts'
import { countWords, type Corrections } from '../text/syllables.ts'

export const EXTENSION = '.desk'

interface Contents {
  app: 'lyric_desk'
  song: Song
  /** The hand-corrected syllable counts this song uses. */
  corrections: Corrections
}

export async function packSong(song: Song, corrections: Corrections): Promise<Blob> {
  const used: Corrections = {}
  for (const section of song.sections) {
    for (const line of section.lines) {
      for (const { key } of countWords(line.text)) if (Object.hasOwn(corrections, key)) used[key] = corrections[key]
    }
  }
  const zip = new JSZip()
  zip.file('song.json', JSON.stringify({ app: 'lyric_desk', song, corrections: used } satisfies Contents, null, 2))
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' })
}

export async function unpackSong(file: Blob): Promise<{ song: Song; corrections: Corrections }> {
  let contents: Contents
  try {
    const zip = await JSZip.loadAsync(await file.arrayBuffer())
    contents = JSON.parse(await zip.file('song.json')!.async('string'))
  } catch {
    throw new Error('not a Lyric Desk song')
  }
  const { app, song, corrections } = contents
  if (app !== 'lyric_desk' || !Array.isArray(song?.sections) || !song.sections.length || !Array.isArray(song.scraps)) {
    throw new Error('not a Lyric Desk song')
  }
  if (song.format !== 1) throw new Error('made by a newer version of Lyric Desk')
  return { song, corrections: corrections ?? {} }
}

export const fileNameOf = (song: Song) => `${song.title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'song'}${EXTENSION}`

export function download(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}
