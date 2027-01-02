/**
 * The songs in progress, in the browser's IndexedDB. A song's audio is written
 * once, in a store of its own, so saving the words stays quick; so is the
 * sound of each take.
 */
import { upgrade } from '../model/song.ts'
import type { Effects, Song } from '../model/types.ts'

/** A stored song. `rev` goes up on every write, to notice another tab writing too. */
interface Stored {
  rev: number
  song: Song
}

export class ConflictError extends Error {}

/** An older tab holds the storage in its old shape; set by the page to say so. */
export const waiting = { onBlocked: () => {} }

const takesOfSong = (id: string) => IDBKeyRange.bound([id], [id, []])

let opening: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('lyric_desk', 4)
    request.onupgradeneeded = () => {
      const db = request.result
      // Version 1 had no takes. Versions 3 and 4 have nothing new here: they make
      // older tabs close, which would change shared words in one place only, or
      // erase a sound that the halves of a cut take still play.
      for (const name of ['songs', 'audio', 'takes']) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name)
      }
    }
    request.onblocked = () => waiting.onBlocked()
    request.onsuccess = () => {
      // Never in the way of a newer version opening in another tab.
      request.result.onversionchange = () => {
        request.result.close()
        opening = null
      }
      resolve(request.result)
    }
    request.onerror = () => reject(request.error)
  }).catch((error) => {
    opening = null
    throw error
  })
  return opening
}

/** One transaction; what `work` returns is given back once it is safely stored. */
async function transact<T>(
  mode: IDBTransactionMode,
  work: (songs: IDBObjectStore, audio: IDBObjectStore, takes: IDBObjectStore) => Promise<T> | T
): Promise<T> {
  const db = await open()
  const tx = db.transaction(['songs', 'audio', 'takes'], mode)
  const stored = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error ?? new Error('Not stored'))
  })
  stored.catch(() => {})
  let result: T
  try {
    result = await work(tx.objectStore('songs'), tx.objectStore('audio'), tx.objectStore('takes'))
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
  transact('readonly', async (songs) => ((await answer(songs.getAll())) as Stored[]).map((s) => upgrade(s.song)))

/** `effects` is for takes from before they had their own. */
export const readSong = (id: string, effects?: Effects) =>
  transact('readonly', async (songs, audio, takes) => {
    const stored = (await answer(songs.get(id))) as Stored | undefined
    const blob = (await answer(audio.get(id))) as Blob | undefined
    const keys = (await answer(takes.getAllKeys(takesOfSong(id)))) as [string, string][]
    const blobs = (await answer(takes.getAll(takesOfSong(id)))) as Blob[]
    if (!stored) return null
    const sounds = new Map(keys.map(([, soundId], i) => [soundId, blobs[i]]))
    return { rev: stored.rev, song: upgrade(stored.song, effects), audio: blob ?? null, sounds }
  })

type Sounds = ReadonlyMap<string, Blob>

/** Once each: takes may share one. */
const soundIds = (song: Song) => new Set(song.takes.map((take) => take.sound.id))

export const createSong = (song: Song, blob: Blob | null, sounds: Sounds = new Map()) =>
  transact('readwrite', (songs, audio, takes) => {
    songs.add({ rev: 1, song } satisfies Stored, song.id)
    if (blob) audio.put(blob, song.id)
    for (const id of soundIds(song)) if (sounds.has(id)) takes.put(sounds.get(id)!, [song.id, id])
  })

/**
 * Writes a song read at `rev`, and gives its new one. The sound of new takes
 * goes in with it, and one that no take plays any more goes out, all or
 * nothing: a take is never left without its sound.
 */
export const writeSong = (song: Song, rev: number, sounds: Sounds = new Map()) =>
  transact('readwrite', async (songs, _, takes) => {
    const stored = (await answer(songs.get(song.id))) as Stored | undefined
    if (stored?.rev !== rev) throw new ConflictError('Changed elsewhere')
    const there = new Set(((await answer(takes.getAllKeys(takesOfSong(song.id)))) as [string, string][]).map(([, id]) => id))
    for (const id of soundIds(song)) {
      if (!there.delete(id) && sounds.has(id)) takes.put(sounds.get(id)!, [song.id, id])
    }
    for (const id of there) takes.delete([song.id, id])
    songs.put({ rev: rev + 1, song } satisfies Stored, song.id)
    return rev + 1
  })

export const writeAudio = (id: string, blob: Blob) =>
  transact('readwrite', (_, audio) => {
    audio.put(blob, id)
  })

export const deleteSong = (id: string) =>
  transact('readwrite', (songs, audio, takes) => {
    songs.delete(id)
    audio.delete(id)
    takes.delete(takesOfSong(id))
  })
