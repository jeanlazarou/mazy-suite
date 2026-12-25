/** What the buttons and keys do: the store, the player and the storage together. */
import { analyse } from './audio/analyse.ts'
import { audioContext, player } from './audio/player.ts'
import { barTimes, snapTo } from './model/grid.ts'
import {
  addScrap,
  applyAnalysis,
  indexOfSection,
  joinWithNext,
  moveSectionStart,
  newId,
  newSong,
  sectionIndexAt,
  sectionLoop,
  setGrid,
  splitSection,
} from './model/song.ts'
import type { Grid, Loop, Song } from './model/types.ts'
import { follow, flush } from './storage/autosave.ts'
import { createSong, deleteSong, listSongs, readSong, writeAudio } from './storage/db.ts'
import { download, EXTENSION, fileNameOf, packSong, unpackSong } from './storage/songFile.ts'
import { amend, correctSyllables, edit, endEdit, redo, say, setView, undo, useStore } from './store.ts'

const state = useStore.getState
const set = useStore.setState

/** Loops shorter than this are taken for a slip of the mouse. */
export const MIN_LOOP = 0.25

/* ---------------------------------------------------------------- songs */

export async function showSongs() {
  if (state().song) {
    player.pause()
    setView({ position: player.position })
    await flush()
    // Leaving would drop the only copy of the latest words.
    if (state().saved === 'failed') return say('This song could not be stored in the browser. Save it as a file first.')
    player.load(null)
  }
  opening++
  set({ song: null, buffer: null, playing: false, capture: null, analysing: null, past: [], future: [] })
  await refreshSongs()
}

async function refreshSongs() {
  try {
    const songs = await listSongs()
    set({ songs: songs.sort((a, b) => b.updatedAt - a.updatedAt) })
  } catch (error) {
    console.error(error)
    set({ songs: [] })
    say('This browser would not open its storage, so songs cannot be kept here.')
  }
}

/** Goes up whenever another song is opened, so late answers for the old one are dropped. */
let opening = 0

export async function openSong(id: string) {
  const mine = ++opening
  const stored = await readSong(id)
  if (mine !== opening) return
  if (!stored) return refreshSongs()
  follow(stored.song, stored.rev)
  endEdit()
  player.load(null)
  set({ song: stored.song, buffer: null, audio: 'loading', past: [], future: [], saved: 'saved', capture: null, analysing: null })
  if (!stored.audio) return set({ audio: 'missing' })
  await loadAudio(stored.audio, mine)
}

async function loadAudio(blob: Blob, mine: number) {
  let buffer: AudioBuffer
  try {
    buffer = await audioContext().decodeAudioData(await blob.arrayBuffer())
  } catch {
    if (mine === opening) set({ audio: 'missing' })
    return
  }
  const { song } = state()
  if (mine !== opening || !song) return
  player.load(buffer)
  player.setGrid(song.grid)
  applyLoop()
  player.seek(song.view.position)
  set({ buffer, audio: 'ready' })
  if (!song.grid) await listen(buffer, mine)
}

async function listen(buffer: AudioBuffer, mine: number) {
  set({ analysing: 0 })
  try {
    const heard = await analyse(buffer, (analysing) => mine === opening && set({ analysing }))
    if (mine !== opening) return
    amend((song) => applyAnalysis(song, heard))
    // Undoing past this point would bring back a song without its map.
    set({ past: [], future: [] })
    mapChanged()
    selectSection(state().song!.sections[sectionIndexAt(state().song!, player.position)].id)
  } catch (error) {
    console.error(error)
    if (mine === opening) say('The song could not be analysed. You can still cut it by hand and set a tempo.')
  }
  if (mine === opening) set({ analysing: null })
}

/** Files dropped on the window or picked: instrumentals and saved songs. */
export async function addFiles(files: File[]) {
  const { song, audio } = state()
  const isSong = (file: File) => file.name.toLowerCase().endsWith(EXTENSION)
  if (song && audio === 'missing' && files.length === 1 && !isSong(files[0])) return attachAudio(files[0])
  if (song) await showSongs()
  if (state().song) return

  const added: string[] = []
  const failed: string[] = []
  for (const file of files) {
    try {
      added.push(isSong(file) ? await importSong(file) : await importAudio(file))
    } catch (error) {
      console.error(error)
      failed.push(`${file.name}: ${error instanceof Error ? error.message : error}`)
    }
  }
  if (failed.length) say(`Could not open ${failed.join('; ')}`)
  if (added.length) void navigator.storage?.persist?.().catch(() => {})
  if (added.length === 1) await openSong(added[0])
  else await refreshSongs()
}

async function decode(file: File): Promise<AudioBuffer> {
  try {
    return await audioContext().decodeAudioData(await file.arrayBuffer())
  } catch {
    throw new Error('this browser cannot read it as audio')
  }
}

async function importAudio(file: File) {
  const song = newSong(file.name, (await decode(file)).duration)
  await createSong(song, file)
  return song.id
}

async function importSong(file: File) {
  const { song, corrections } = await unpackSong(file)
  // Counts corrected here win over the file's.
  correctSyllables({ ...corrections, ...state().corrections })
  // Never over the song already here: it may hold newer words.
  const existing = await readSong(song.id)
  const copy = existing ? { ...song, id: newId(), title: `${song.title} (from file)` } : song
  await createSong(copy, existing?.audio ?? null)
  return copy.id
}

async function attachAudio(file: File) {
  const { song } = state()
  if (!song) return
  try {
    const { duration } = await decode(file)
    if (Math.abs(duration - song.audio.duration) > 0.5) {
      say(`${file.name} is not as long as ${song.audio.name}, which these words were written on. Drop the same recording.`)
      return
    }
    await writeAudio(song.id, file)
    await loadAudio(file, opening)
  } catch (error) {
    say(`Could not open ${file.name}: ${error instanceof Error ? error.message : error}`)
  }
}

export async function removeSong(id: string) {
  await deleteSong(id)
  await refreshSongs()
}

export async function saveFile() {
  const { song, corrections } = state()
  if (!song) return
  const filed = { ...song, filedAt: Date.now() }
  download(await packSong(filed, corrections), fileNameOf(filed))
  amend((now) => (now.id === song.id ? { ...now, filedAt: filed.filedAt } : now))
}

/* ------------------------------------------------------------- playback */

export function togglePlay() {
  if (state().audio !== 'ready') return
  if (player.playing) {
    player.pause()
    setView({ position: player.position })
  } else {
    player.play()
  }
  set({ playing: player.playing })
}

player.onEnded = () => {
  set({ playing: false })
  setView({ position: 0 })
}

/** The stretch chosen by hand, else the selected section. */
export function currentLoop(song: Song): Loop | null {
  return song.view.loop ?? (song.view.sectionId ? sectionLoop(song, song.view.sectionId) : null)
}

/** Gives the player the loop the view asks for. */
export function applyLoop() {
  const { song } = state()
  player.setLoop(song?.view.looping ? currentLoop(song) : null)
}

export function seek(time: number) {
  player.seek(time)
  setView({ position: player.position })
}

export function selectSection(id: string) {
  const { song } = state()
  const loop = song && sectionLoop(song, id)
  if (!loop) return
  setView({ sectionId: id, loop: null })
  applyLoop()
  if (player.position < loop.start || player.position >= loop.end) seek(loop.start)
}

/** To the section before or after the selected one. */
export function stepSection(by: -1 | 1) {
  const { song } = state()
  const next = song?.sections[indexOfSection(song, song.view.sectionId) + by]
  if (next) selectSection(next.id)
}

export function loopStretch(loop: Loop | null) {
  if (loop && loop.end - loop.start < MIN_LOOP) return
  setView({ loop, ...(loop ? { looping: true } : {}) })
  applyLoop()
  if (loop && !player.playing) seek(loop.start)
}

export function toggleLooping() {
  const { song } = state()
  if (!song) return
  setView({ looping: !song.view.looping })
  applyLoop()
}

/** Clicking a moment goes there; outside the loop, the loop gives way. */
export function goTo(time: number) {
  const { song } = state()
  if (!song) return
  const loop = song.view.looping ? currentLoop(song) : null
  if (loop && (time < loop.start || time >= loop.end)) {
    setView({ looping: false })
    applyLoop()
  }
  seek(time)
}

export function stepBar(by: -1 | 1) {
  const { song } = state()
  if (!song) return
  const bars = song.grid ? barTimes(song.grid) : []
  const now = player.position
  // Just after a bar has started, "back" means the bar before it.
  const target =
    by > 0
      ? (bars.find((t) => t > now + 0.05) ?? song.audio.duration)
      : (bars.filter((t) => t < now - 0.4).pop() ?? 0)
  const loop = song.view.looping ? currentLoop(song) : null
  seek(loop ? Math.min(Math.max(target, loop.start), loop.end - 0.05) : target)
}

export function setClick(clickOn: boolean) {
  player.setClick(clickOn)
  set({ clickOn })
}

export function setVolume(volume: number) {
  player.setVolume(volume)
  set({ volume })
}

/* ------------------------------------------------------------- song map */

/** After the grid or the sections changed, by hand or by undo. */
function mapChanged() {
  const { song } = state()
  player.setGrid(song?.grid ?? null)
  applyLoop()
}

export function changeGrid(change: (grid: Grid, now: number) => Grid) {
  const now = player.position
  edit((song) => {
    const grid = song.grid ?? { beats: [], beatsPerBar: 4, anchors: [] }
    const changed = change(grid, now)
    return changed === grid ? song : setGrid(song, changed)
  })
  mapChanged()
}

export function splitHere() {
  const { song } = state()
  const cut = song && splitSection(song, player.position)
  if (!cut) return say('Too close to the edge of this part to cut it here.')
  edit(() => cut.song)
  setView({ sectionId: cut.id, loop: null })
  mapChanged()
}

export function joinNext(id: string) {
  edit((song) => joinWithNext(song, id))
  setView({ sectionId: id, loop: null })
  mapChanged()
}

export function dragSectionStart(id: string, time: number, free: boolean) {
  edit((song) => moveSectionStart(song, id, time, free), `edge ${id}`)
}

export function dropSectionStart() {
  endEdit()
  mapChanged()
}

export function undoEdit() {
  undo()
  mapChanged()
}

export function redoEdit() {
  redo()
  mapChanged()
}

/** A moment pulled to the nearest beat, unless it is asked for as it is. */
export const toBeat = (time: number, free: boolean) => {
  const { song } = state()
  return free || !song?.grid ? time : snapTo(song.grid.beats, time, 0.5)
}

/* --------------------------------------------------------------- scraps */

/** Opens the scrap field, holding on to the moment being heard now. */
export function startCapture() {
  if (state().song) set({ capture: { at: player.position } })
}

export function endCapture(text: string, loose: boolean) {
  const { capture } = state()
  set({ capture: null })
  if (capture && text.trim()) edit((song) => addScrap(song, text.trim(), loose ? null : capture.at))
}
