/** A song as one downloadable file: a ZIP of the words, the map and the takes. */
import JSZip from 'jszip'
import { upgrade } from '../model/song.ts'
import type { Effects, Song } from '../model/types.ts'
import { countWords, type Corrections } from '../text/syllables.ts'

export const EXTENSION = '.desk'

interface Contents {
  app: 'lyric_desk'
  song: Song
  /** The hand-corrected syllable counts this song uses. */
  corrections: Corrections
}

/** `sounds` holds the takes' recordings. Deleted takes stay behind. */
export async function packSong(all: Song, corrections: Corrections, sounds: ReadonlyMap<string, Blob>): Promise<Blob> {
  const song = { ...all, takes: all.takes.filter((take) => !take.deleted) }
  const used: Corrections = {}
  for (const section of song.sections) {
    for (const line of section.lines) {
      for (const { key } of [line.text, ...line.others].flatMap((text) => countWords(text))) {
        if (Object.hasOwn(corrections, key)) used[key] = corrections[key]
      }
    }
  }
  const zip = new JSZip()
  zip.file('song.json', JSON.stringify({ app: 'lyric_desk', song, corrections: used } satisfies Contents, null, 2))
  for (const id of new Set(song.takes.map((take) => take.sound.id))) {
    const sound = sounds.get(id)
    if (sound) zip.file(`takes/${id}.wav`, await sound.arrayBuffer())
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' })
}

/** `effects` is for takes from before they had their own. */
export async function unpackSong(
  file: Blob,
  effects?: Effects
): Promise<{ song: Song; corrections: Corrections; sounds: Map<string, Blob> }> {
  let contents: Contents
  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(await file.arrayBuffer())
    contents = JSON.parse(await zip.file('song.json')!.async('string'))
  } catch {
    throw new Error('not a Lyric Desk song')
  }
  const { app, song, corrections } = contents
  if (app !== 'lyric_desk' || !Array.isArray(song?.sections) || !song.sections.length || !Array.isArray(song.scraps)) {
    throw new Error('not a Lyric Desk song')
  }
  if (song.format > 6) throw new Error('made by a newer version of Lyric Desk')
  const upgraded = upgrade(song, effects)
  const sounds = new Map<string, Blob>()
  for (const id of new Set(upgraded.takes.map((take) => take.sound.id))) {
    const sound = await zip.file(`takes/${id}.wav`)?.async('arraybuffer')
    if (sound) sounds.set(id, new Blob([sound], { type: 'audio/wav' }))
  }
  return { song: upgraded, corrections: corrections ?? {}, sounds }
}

export const fileNameOf = (song: Song) => `${song.title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'song'}${EXTENSION}`

export function download(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}
