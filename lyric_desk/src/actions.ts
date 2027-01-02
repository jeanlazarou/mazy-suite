/** What the buttons and keys do: the store, the player and the storage together. */
import { analyse } from './audio/analyse.ts'
import { audioContext, player } from './audio/player.ts'
import { recorder } from './audio/recorder.ts'
import { heldSounds, holdSound, holdSounds, readVoice, samplesAt, soundBuffer } from './audio/sounds.ts'
import { encodeWav, heardIn, normalized, placeInSong } from './audio/wav.ts'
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
  sectionTitle,
  setGrid,
  splitSection,
} from './model/song.ts'
import { cutsOf, halvesOf, nextNumber, originOf, overlap, partsOf, piecesOf, soundOf, voiceSegments, withinPart, wordsUnder, type VoiceSegment } from './model/takes.ts'
import type { Effects, Grid, Loop, Song, Take } from './model/types.ts'
import { isRecording, refreshVoices, startRecording } from './record.ts'
import { follow, flush } from './storage/autosave.ts'
import { createSong, deleteSong, listSongs, readSong, writeAudio } from './storage/db.ts'
import { download, EXTENSION, fileNameOf, packSong, unpackSong } from './storage/songFile.ts'
import { amend, changeTakes, correctSyllables, edit, endEdit, oldEffects, redo, rememberedEffects, rememberEffects, say, setView, undo, useStore } from './store.ts'

const state = useStore.getState
const set = useStore.setState

/** Loops shorter than this are taken for a slip of the mouse. */
export const MIN_LOOP = 0.25

/* ---------------------------------------------------------------- songs */

export async function showSongs() {
  if (state().song) {
    player.pause()
    endAudition()
    recorder.close()
    setView({ position: player.position })
    await flush()
    // Leaving would drop the only copy of the latest words.
    if (state().saved === 'failed') return say('This song could not be stored in the browser. Save it as a file first.')
    player.load(null)
    holdSounds(new Map())
  }
  opening++
  set({ song: null, buffer: null, playing: false, capture: null, micPanel: false, exporting: false, analysing: null, past: [], future: [] })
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
  const stored = await readSong(id, oldEffects())
  if (mine !== opening) return
  if (!stored) return refreshSongs()
  // A song goes on with its own sound.
  const effects = stored.song.takes.filter((t) => !t.deleted).pop()?.effects ?? rememberedEffects()
  follow(stored.song, stored.rev)
  holdSounds(stored.sounds)
  endEdit()
  player.load(null)
  set({ song: stored.song, effects, buffer: null, audio: 'loading', past: [], future: [], saved: 'saved', capture: null, analysing: null })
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
  refreshVoices()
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
  const { song, corrections, sounds } = await unpackSong(file, oldEffects())
  // Counts corrected here win over the file's.
  correctSyllables({ ...corrections, ...state().corrections })
  // Never over the song already here: it may hold newer words.
  const existing = await readSong(song.id)
  const copy = existing ? { ...song, id: newId(), title: `${song.title} (from file)` } : song
  await createSong(copy, existing?.audio ?? null, sounds)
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
  download(await packSong(filed, corrections, heldSounds()), fileNameOf(filed))
  amend((now) => (now.id === song.id ? { ...now, filedAt: filed.filedAt } : now))
}

/* ------------------------------------------------------------- playback */

export function togglePlay() {
  if (state().audio !== 'ready') return
  if (isRecording()) return stopRecording()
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

/** What goes round: the take being listened to, else what the view asks for. */
export function soundingLoop(song: Song, audition: { loop: Loop } | null): Loop | null {
  return audition?.loop ?? (song.view.looping ? currentLoop(song) : null)
}

export function applyLoop() {
  const { song, audition } = state()
  player.setLoop(song && soundingLoop(song, audition))
}

export function seek(time: number) {
  player.seek(time)
  setView({ position: player.position })
}

export function selectSection(id: string) {
  const { song } = state()
  const loop = song && sectionLoop(song, id)
  if (!loop) return
  endAudition()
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
  endAudition()
  setView({ loop, ...(loop ? { looping: true } : {}) })
  applyLoop()
  if (loop && !player.playing) seek(loop.start)
}

export function toggleLooping() {
  const { song } = state()
  if (!song) return
  endAudition()
  setView({ looping: !song.view.looping })
  applyLoop()
}

/** Clicking a moment goes there; outside the loop, the loop gives way. */
export function goTo(time: number) {
  const { song } = state()
  if (!song) return
  const { audition } = state()
  if (audition && (time < audition.loop.start || time >= audition.loop.end)) endAudition()
  const loop = soundingLoop(song, state().audition)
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
  const loop = soundingLoop(song, state().audition)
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

/* ---------------------------------------------------------------- takes */

export function toggleRecording() {
  if (isRecording()) return stopRecording()
  const { song } = state()
  if (!song) return
  endAudition()
  void startRecording(song.view.looping ? currentLoop(song) : null)
}

/** Stops the music too, and goes back to where the part starts, ready to listen. */
function stopRecording() {
  player.pause()
  set({ playing: false })
  const { song } = state()
  const loop = song?.view.looping ? currentLoop(song) : null
  if (loop) seek(loop.start)
}

/** Listens to one take, round and round in the selected part; again to stop. */
export function toggleAudition(take: Take) {
  const { audition, playing } = state()
  const song = state().song!
  if (isRecording()) stopRecording()
  if (audition?.takeId === take.id && playing) {
    togglePlay()
    endAudition()
    return
  }
  const sound = soundOf(take)
  const start = Math.max(sound.start, Math.min(take.range.start, take.keep?.start ?? Infinity), 0)
  const end = Math.min(sound.end, Math.max(take.range.end, take.keep?.end ?? 0), song.audio.duration)
  const loop = withinPart(song, Math.max(0, indexOfSection(song, song.view.sectionId)), { start, end })
  if (loop.end - loop.start < MIN_LOOP) return
  player.pause()
  set({ audition: { takeId: take.id, loop } })
  applyLoop()
  seek(loop.start)
  player.play()
  set({ playing: player.playing })
}

export function endAudition() {
  if (!state().audition) return
  set({ audition: null })
  applyLoop()
}

export function setVoice(voiceOn: boolean) {
  set({ voiceOn })
}

export function setVoiceVolume(voiceVolume: number) {
  player.setVoiceVolume(voiceVolume)
  set({ voiceVolume })
}

export function setEffectsOn(effectsOn: boolean) {
  set({ effectsOn })
}

/** Gives takes their effects, and the next ones to come the same. */
export function setEffects(ids: string[], effects: Effects) {
  rememberEffects(effects)
  changeTakes((takes) => takes.map((t) => (ids.includes(t.id) ? { ...t, effects } : t)))
}

export function setMusic(musicOn: boolean) {
  player.setMusic(musicOn)
  set({ musicOn })
}

/** Puts takes in the deleted list. */
export function deleteTakes(ids: string[]) {
  if (ids.includes(state().audition?.takeId ?? '')) endAudition()
  changeTakes((takes) => takes.map((t) => (ids.includes(t.id) ? { ...t, deleted: true } : t)))
}

/** Makes two takes of one at the moment being heard, each with its own effects from then on. */
export function cutTake(take: Take) {
  const { song, audition } = state()
  const halves = song && halvesOf(song, take, player.position)
  if (!halves) return say(`Take ${take.number} is not sung at the moment being heard, or only just: go to where it should be cut first.`)
  if (audition?.takeId === take.id) endAudition()
  const number = nextNumber(song.takes)
  const made = halves.map((half, i) => ({ ...half, id: newId(), number: number + i, createdAt: Date.now() }))
  changeTakes((takes) => [...takes.map((t) => (t.id === take.id ? { ...t, deleted: true } : t)), ...made])
  say(`Take ${take.number} is now takes ${number} and ${number + 1}. The whole one is in the deleted takes.`)
}

export const bringBack = (id: string) => changeTakes((takes) => takes.map((t) => (t.id === id ? { ...t, deleted: false } : t)))

/** For good: the storage lets go of their sound with the next save. */
export const emptyDeleted = () => changeTakes((takes) => takes.filter((t) => !t.deleted))

/** The kept stretch of a take, or all it was recorded over, for a DAW. */
export const saveTake = (take: Take) =>
  saveVoice(piecesOf(take, take.keep ?? take.range).map((piece) => ({ takeId: take.id, ...piece })), `take ${take.number}`)

/** The kept takes as they are heard, joined in one file. */
export const saveKept = () => saveVoice(voiceSegments(state().song?.takes ?? []), 'voice')

async function saveVoice(segments: VoiceSegment[], name: string) {
  const { song } = state()
  if (!song) return
  if (!segments.length) return say('There is nothing to save: all of it is silenced.')
  const takeOf = (id: string) => song.takes.find((t) => t.id === id)!
  const buffers = new Map<string, AudioBuffer>()
  for (const { takeId } of segments) {
    const { sound, number } = takeOf(takeId)
    const buffer = await soundBuffer(sound.id)
    if (!buffer) return say(`Nothing was saved: the sound of take ${number} is missing.`)
    buffers.set(sound.id, buffer)
  }
  const rate = Math.max(...[...buffers.values()].map((buffer) => buffer.sampleRate))
  const samples = new Map<string, Float32Array>()
  for (const [id, buffer] of buffers) samples.set(id, await samplesAt(buffer, rate))
  const pieces = segments.map(({ takeId, start, end }) => ({
    start,
    end,
    samples: samples.get(takeOf(takeId).sound.id)!,
    offset: originOf(takeOf(takeId)),
  }))
  download(encodeWav(placeInSong(pieces, rate), rate), fileNameOf(song).replace(EXTENSION, ` - ${name}.wav`))
}

/**
 * Makes a take from a file that starts at the song's zero, as the saved WAVs
 * do. With `replaced`, it takes the place of that take, which goes to the
 * deleted list.
 */
export async function addVoice(file: File, replaced?: Take) {
  const songId = state().song?.id
  let voice: Awaited<ReturnType<typeof readVoice>>
  try {
    voice = await readVoice(file)
  } catch {
    return say(`Could not open ${file.name}: this browser cannot read it as audio.`)
  }
  const { song, audition } = state()
  if (!song || song.id !== songId) return
  const { samples, rate } = voice
  const heard = heardIn(samples, rate)
  if (!heard) return say(`${file.name} is silent.`)
  // As it is now: it may have been changed while the file was read.
  const old = replaced && song.takes.find((t) => t.id === replaced.id && !t.deleted)
  if (replaced && !old) return
  const place = old ? (old.keep ?? old.range) : { start: 0, end: song.audio.duration }
  if (!overlap(heard, place)) {
    return say(
      old
        ? `${file.name} has no voice where take ${old.number} is. It must start where the song starts, as the files of Save WAV do.`
        : `${file.name} has no voice before the end of the song. It must start where the song starts.`
    )
  }
  const first = Math.round(heard.start * rate)
  const sound = samples.slice(first, Math.round(heard.end * rate))
  const range = { start: heard.start, end: Math.min(heard.end, song.audio.duration) }
  const now = Date.now()
  const id = newId()
  const take: Take = {
    ...(old ?? { range, keep: range, keptAt: now, effects: state().effects, measured: true, words: wordsUnder(song, range) }),
    id,
    number: nextNumber(song.takes),
    sound: { id, start: first / rate },
    start: first / rate,
    duration: sound.length / rate,
    nudge: 0,
    cuts: old ? cutsOf(old) : [],
    createdAt: now,
    deleted: false,
  }
  if (old && audition?.takeId === old.id) endAudition()
  // The sound first: the song is stored with whatever is held here.
  holdSound(take.sound.id, encodeWav(normalized(sound), rate))
  changeTakes((takes) => [...takes.map((t) => (t.id === old?.id ? { ...t, deleted: true } : t)), take])
  const parts = partsOf(state().song!, take)
  const where = parts.length > 1 ? `shown in the ${parts.length} parts it covers` : `in ${sectionTitle(song, parts[0])}`
  say(
    old
      ? `Take ${take.number} now stands in for take ${old.number}, which is in the deleted takes.`
      : `${file.name} is take ${take.number}, ${where}. It is kept, so it is heard instead of the takes it covers.`
  )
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
  sayIfSeparated(song)
  setView({ sectionId: cut.id, loop: null })
  mapChanged()
}

/** Cutting or joining parts gives them words of their own, which is not seen from here. */
function sayIfSeparated(before: Song) {
  const shared = (song: Song) => song.sections.filter((s) => s.shared).length
  if (shared(state().song!) < shared(before)) say('This part shared its words with another one. They are now separate.')
}

export function joinNext(id: string) {
  const before = state().song!
  edit((song) => joinWithNext(song, id))
  sayIfSeparated(before)
  setView({ sectionId: id, loop: null })
  mapChanged()
}

/** Closes the export and puts the caret in one of the lines it named. */
export function goToLine(sectionId: string, lineId: string) {
  set({ exporting: false })
  selectSection(sectionId)
  requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-line="${lineId}"]`)?.focus())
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
