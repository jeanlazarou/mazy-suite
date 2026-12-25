import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { insertLines, newLine, newSong } from '../model/song.ts'
import { ConflictError, createSong, deleteSong, listSongs, readSong, writeSong } from './db.ts'
import { fileNameOf, packSong, unpackSong } from './songFile.ts'

const audio = new Blob(['sound'])

describe('songs in the browser', () => {
  it('come back with their audio, and go away with it', async () => {
    const song = newSong('Paper Boats.mp3', 60)
    await createSong(song, audio)
    expect(await readSong(song.id)).toMatchObject({ rev: 1, song })
    expect((await readSong(song.id))!.audio).not.toBeNull()
    expect((await listSongs()).map((s) => s.id)).toContain(song.id)
    await deleteSong(song.id)
    expect(await readSong(song.id)).toBeNull()
  })
  it('are never written over by a tab that has not seen the latest words', async () => {
    const song = newSong('Paper Boats.mp3', 60)
    await createSong(song, audio)
    const rev = await writeSong({ ...song, notes: 'first tab' }, 1)
    await expect(writeSong({ ...song, notes: 'second tab' }, 1)).rejects.toBeInstanceOf(ConflictError)
    expect((await readSong(song.id))!.song.notes).toBe('first tab')
    expect(await writeSong({ ...song, notes: 'first tab again' }, rev)).toBe(rev + 1)
  })
  it('are not brought back by a tab still open on a deleted one', async () => {
    const song = newSong('Paper Boats.mp3', 60)
    await createSong(song, audio)
    await deleteSong(song.id)
    await expect(writeSong(song, 1)).rejects.toBeInstanceOf(ConflictError)
  })
})

describe('songs as files', () => {
  it('come back the same, with the counts they use', async () => {
    const blank = newSong('Paper Boats.mp3', 60)
    const song = insertLines(blank, blank.sections[0].id, 0, [newLine('Fire on the water', 2)])
    const back = await unpackSong(await packSong(song, { fire: 1, unused: 9 }))
    expect(back).toEqual({ song, corrections: { fire: 1 } })
  })
  it('refuse anything else', async () => {
    await expect(unpackSong(new Blob(['not a zip']))).rejects.toThrow('not a Lyric Desk song')
  })
  it('get a name every system accepts', () => {
    expect(fileNameOf({ ...newSong('x', 1), title: 'Who / What: "Me"?' })).toBe('Who   What   Me.desk')
  })
})
