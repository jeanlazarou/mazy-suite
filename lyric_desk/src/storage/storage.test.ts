import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { DEFAULT_EFFECTS } from '../model/effects.ts'
import { insertLines, newLine, newSong } from '../model/song.ts'
import type { Song, Take } from '../model/types.ts'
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

const take = (id: string, deleted = false): Take => ({
  id, number: 1, sound: { id, start: 0 }, start: 0, duration: 2, range: { start: 0, end: 2 }, keep: null, keptAt: 0, cuts: [], effects: DEFAULT_EFFECTS, nudge: 0,
  measured: true, words: [], createdAt: 1, deleted,
})
const sounds = new Map(['a', 'b'].map((id) => [id, new Blob([id])]))
const soundsOf = async (id: string) => [...(await readSong(id))!.sounds.keys()]

describe('takes', () => {
  it('go in and out with the song that holds them, and touch no other', async () => {
    const [one, other]: Song[] = ['One.mp3', 'Other.mp3'].map((name) => ({ ...newSong(name, 60), takes: [take('a')] }))
    await createSong(one, audio, sounds)
    await createSong(other, audio, sounds)
    const both = { ...one, takes: [take('a', true), take('b')] }
    await writeSong(both, 1, sounds)
    expect(await soundsOf(one.id)).toEqual(['a', 'b'])
    await writeSong({ ...both, takes: [take('b')] }, 2, sounds)
    expect(await soundsOf(one.id)).toEqual(['b'])
    await deleteSong(one.id)
    expect(await soundsOf(other.id)).toEqual(['a'])
  })
  it('share a sound, which stays as long as one of them plays it', async () => {
    const half = (id: string): Take => ({ ...take(id), sound: { id: 'a', start: 0 } })
    const song: Song = { ...newSong('One.mp3', 60), takes: [take('a', true), half('x'), half('y')] }
    await createSong(song, audio, sounds)
    await writeSong({ ...song, takes: [half('x'), half('y')] }, 1, sounds)
    expect(await soundsOf(song.id)).toEqual(['a'])
    const back = await unpackSong(await packSong(song, {}, sounds))
    expect(back.song.takes.map((t) => t.id)).toEqual(['x', 'y'])
    expect([...back.sounds.keys()]).toEqual(['a'])
    await writeSong({ ...song, takes: [] }, 2, sounds)
    expect(await soundsOf(song.id)).toEqual([])
  })
  it('are not lost to a tab that has not seen them', async () => {
    const song = newSong('One.mp3', 60)
    await createSong(song, audio)
    await writeSong({ ...song, takes: [take('a')] }, 1, sounds)
    await expect(writeSong({ ...song, notes: 'old tab' }, 1)).rejects.toBeInstanceOf(ConflictError)
    expect(await soundsOf(song.id)).toEqual(['a'])
  })
})

describe('songs as files', () => {
  it('carry the takes not deleted, with their sound', async () => {
    const song = { ...newSong('One.mp3', 60), takes: [take('a', true), take('b')] }
    const back = await unpackSong(await packSong(song, {}, sounds))
    expect(back.song.takes.map((t) => t.id)).toEqual(['b'])
    expect(await back.sounds.get('b')!.text()).toBe('b')
    expect(back.sounds.size).toBe(1)
  })
  it('come back the same, with the counts they use', async () => {
    const blank = newSong('Paper Boats.mp3', 60)
    const song = insertLines(blank, blank.sections[0].id, 0, [newLine('Fire on the water', 2)])
    const back = await unpackSong(await packSong(song, { fire: 1, unused: 9 }, new Map()))
    expect(back).toEqual({ song, corrections: { fire: 1 }, sounds: new Map() })
  })
  it('refuse anything else', async () => {
    await expect(unpackSong(new Blob(['not a zip']))).rejects.toThrow('not a Lyric Desk song')
  })
  it('get a name every system accepts', () => {
    expect(fileNameOf({ ...newSong('x', 1), title: 'Who / What: "Me"?' })).toBe('Who   What   Me.desk')
  })
})
