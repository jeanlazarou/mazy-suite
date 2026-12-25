/**
 * The songs in progress, in the browser's IndexedDB. A song's audio is written
 * once, in a store of its own, so saving the words stays quick.
 */
import type { Song } from '../model/types.ts'

/** A stored song. `rev` goes up on every write, to notice another tab writing too. */
interface Stored {
  rev: number
  song: Song
}

export class ConflictError extends Error {}

let opening: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('lyric_desk', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('songs')
      request.result.createObjectStore('audio')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  }).catch((error) => {
    opening = null
    throw error
  })
  return opening
}

/** One transaction; what `work` returns is given back once it is safely stored. */
async function transact<T>(mode: IDBTransactionMode, work: (songs: IDBObjectStore, audio: IDBObjectStore) => Promise<T> | T): Promise<T> {
  const db = await open()
  const tx = db.transaction(['songs', 'audio'], mode)
  const stored = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error ?? new Error('Not stored'))
  })
  stored.catch(() => {})
  let result: T
  try {
    result = await work(tx.objectStore('songs'), tx.objectStore('audio'))
  } catch (error) {
    try {
      tx.abort()
    } catch {
      // already over
    }
    throw error
  }
  await stored
  return result
}

const answer = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

export const listSongs = () =>
  transact('readonly', async (songs) => ((await answer(songs.getAll())) as Stored[]).map((s) => s.song))

export const readSong = (id: string) =>
  transact('readonly', async (songs, audio) => {
    const stored = (await answer(songs.get(id))) as Stored | undefined
    const blob = (await answer(audio.get(id))) as Blob | undefined
    return stored ? { ...stored, audio: blob ?? null } : null
  })

export const createSong = (song: Song, blob: Blob | null) =>
  transact('readwrite', (songs, audio) => {
    songs.add({ rev: 1, song } satisfies Stored, song.id)
    if (blob) audio.put(blob, song.id)
  })

/** Writes a song read at `rev`, and gives its new one. */
export const writeSong = (song: Song, rev: number) =>
  transact('readwrite', async (songs) => {
    const stored = (await answer(songs.get(song.id))) as Stored | undefined
    if (stored?.rev !== rev) throw new ConflictError('Changed elsewhere')
    songs.put({ rev: rev + 1, song } satisfies Stored, song.id)
    return rev + 1
  })

export const writeAudio = (id: string, blob: Blob) =>
  transact('readwrite', (_, audio) => {
    audio.put(blob, id)
  })

export const deleteSong = (id: string) =>
  transact('readwrite', (songs, audio) => {
    songs.delete(id)
    audio.delete(id)
  })
