/** Recording takes, and hearing them: the player, the microphone and the store together. */
import { barTimes, tempoOf } from './model/grid.ts'
import { inSong, muted } from './model/effects.ts'
import { indexOfSection, newId } from './model/song.ts'
import { nextNumber, originOf, partsUnder, piecesOf, soundOf, voiceSegments, withCut, wordsUnder } from './model/takes.ts'
import type { Loop, Song, Take } from './model/types.ts'
import type { Run } from './audio/clock.ts'
import { audioContext, player, type Voice } from './audio/player.ts'
import { MARGIN_S, passesOf, sliceOf, worthKeeping, type Pass } from './audio/passes.ts'
import { recorder } from './audio/recorder.ts'
import { holdSound, soundBuffer } from './audio/sounds.ts'
import { encodeWav, normalized } from './audio/wav.ts'
import { changeTakes, say, useStore } from './store.ts'

const state = useStore.getState
const set = useStore.setState

const TICK_MS = 150

interface Session {
  run: Run
  /** Audio-clock time from which what is sung counts. */
  from: number
  delay: number
  measured: boolean
  /** Passes already made into takes. */
  done: number
  timer: ReturnType<typeof setInterval>
}

let session: Session | null = null

/** A bar's length at a moment of the song, and a beat's. */
function pulseAt(song: Song, time: number): { bar: number; beat: number } {
  const tempo = song.grid && tempoOf(song.grid)
  if (!song.grid || !tempo) return { bar: 2, beat: 0.5 }
  const bars = barTimes(song.grid)
  const next = bars.findIndex((t) => t >= time - 0.05)
  const bar = next > 0 ? bars[next] - bars[next - 1] : (60 / tempo) * song.grid.beatsPerBar
  return { bar, beat: bar / song.grid.beatsPerBar }
}

export async function startRecording(loop: Loop | null) {
  const { song, audio } = state()
  if (!song || session || audio !== 'ready') return
  if (!recorder.settings.ready) return set({ micPanel: true })
  if (!recorder.isOpen) {
    try {
      await recorder.open()
    } catch (error) {
      say(error instanceof Error ? error.message : String(error))
      return
    }
    if (!recorder.isOpen || state().song?.id !== song.id || session) return
  }

  // The old voice would be sung along to, and hide what is wrong with it.
  set({ recording: { phase: 'lead', takes: 0 } })
  refreshVoices()
  let from: number
  if (player.playing) {
    // From the moment being heard, which the clock passed a little earlier.
    from = audioContext().currentTime - recorder.delay
  } else {
    const target = loop?.start ?? player.position
    const { bar, beat } = pulseAt(song, target)
    player.playInto(target, bar, beat)
    from = player.currentRun!.startedAt + target - player.currentRun!.from
  }
  const run = player.currentRun!
  set({ playing: true })
  recorder.hold(true)
  session = {
    run,
    from: Math.max(from, run.startedAt),
    delay: recorder.delay,
    measured: recorder.measuredDelay !== null,
    done: 0,
    timer: setInterval(tick, TICK_MS),
  }
  tick()
}

function tick() {
  if (!session) return
  const { run, from, delay } = session
  const { recording } = state()
  if (recording?.phase === 'lead' && audioContext().currentTime >= from) set({ recording: { ...recording, phase: 'on' } })

  const sungUntil = recorder.capturedUntil - delay
  const passes = passesOf(run, from, sungUntil)
  // The last one is still being sung; one before it may still lack its margin.
  while (session.done < passes.length - 1) {
    const pass = passes[session.done]
    if (pass.at + pass.range.end - pass.range.start + MARGIN_S > sungUntil) break
    keepPass(pass)
    session.done++
    // The next pass starts where this one ends, less its own margin.
    recorder.forget(passes[session.done].at + delay - MARGIN_S - 0.5)
  }
}

/** Ends the recording with what was sung so far. */
function finish() {
  if (!session) return
  const { run, from, delay, done, timer } = session
  clearInterval(timer)
  passesOf(run, from, recorder.capturedUntil - delay).slice(done).forEach(keepPass)
  session = null
  recorder.hold(false)
  const taken = state().recording?.takes ?? 0
  set({ recording: null })
  refreshVoices()
  if (!taken) say('Nothing was kept: a take needs at least a second.')
}

player.onInterrupt = finish
recorder.onLost = () => {
  if (session) player.pause()
  set({ playing: player.playing })
  say('The microphone was disconnected. What was sung until then is kept.')
}

function keepPass(pass: Pass) {
  const { song, recording } = state()
  if (!session || !song || !worthKeeping(pass, session.run)) return
  const slice = sliceOf(pass, session.delay, recorder.capturedUntil)
  const samples = recorder.read(slice.from, slice.to)
  const { sampleRate } = audioContext()
  const id = newId()
  const take: Take = {
    id,
    number: nextNumber(song.takes),
    sound: { id, start: slice.start },
    start: slice.start,
    duration: samples.length / sampleRate,
    range: pass.range,
    keep: null,
    keptAt: 0,
    cuts: [],
    effects: state().effects,
    nudge: 0,
    measured: session.measured,
    words: wordsUnder(song, pass.range),
    createdAt: Date.now(),
    deleted: false,
  }
  // The sound first: the song is stored with whatever is held here.
  holdSound(take.sound.id, encodeWav(normalized(samples), sampleRate))
  changeTakes((takes) => [...takes, take])
  if (recording) set({ recording: { phase: 'on', takes: recording.takes + 1 } })
}

export const isRecording = () => session !== null

export function changeTake(id: string, change: (take: Take) => Partial<Take>) {
  changeTakes((takes) => takes.map((t) => (t.id === id ? { ...t, ...change(t) } : t)))
}

export function keepStretch(id: string, keep: Loop | null) {
  const { song } = state()
  const before = song?.takes.find((t) => t.id === id)
  // Trimming a kept take leaves it where it was among the others.
  changeTake(id, (take) => ({ keep, keptAt: keep && take.keep ? take.keptAt : Date.now() }))
  if (!song || !keep || !before?.keep) return
  // The other parts are out of sight.
  const here = indexOfSection(song, song.view.sectionId)
  const still = partsUnder(song, keep)
  if (partsUnder(song, before.keep).some((part) => part !== here && !still.includes(part))) {
    say(`Only this stretch of take ${before.number} is kept now, and nothing in the other parts. To have it all again, press Kept, then Keep.`)
  }
}

/** Silences a stretch; the sound itself stays, so it can be put back. */
export const cutOut = (id: string, stretch: Loop) => changeTake(id, (take) => ({ cuts: withCut(take, stretch) }))

export const putBack = (id: string, index: number) =>
  changeTake(id, (take) => ({ cuts: take.cuts.filter((_, i) => i !== index) }))

/* -------------------------------------------------------------- hearing */

/** What to sing: the take being listened to, else the kept ones. */
function wanted(): { takeId: string; start: number; end: number }[] {
  const { song, audition, recording, voiceOn } = state()
  if (!song || recording) return []
  if (audition) {
    const { takeId, loop } = audition
    const take = song.takes.find((t) => t.id === takeId)
    return take ? piecesOf(take, loop).map((piece) => ({ takeId, ...piece })) : []
  }
  return voiceOn ? voiceSegments(song.takes) : []
}

let refreshing = 0

/** Gives the player the voices the store asks for; the last call wins. */
export function refreshVoices() {
  const mine = ++refreshing
  const segments = wanted()
  if (!segments.length) return player.setVoices([])
  void Promise.all(
    segments.map(async ({ takeId, start, end }): Promise<Voice | null> => {
      const find = () => state().song?.takes.find((t) => t.id === takeId)
      const buffer = await soundBuffer(find()?.sound.id ?? '')
      const take = find()
      if (!buffer || !take) return null
      const sound = soundOf(take)
      const { song, effectsOn } = state()
      const effects = inSong(effectsOn ? take.effects : muted(take.effects), song?.grid ? tempoOf(song.grid) : null)
      return { buffer, offset: originOf(take), start: Math.max(start, sound.start), end: Math.min(end, sound.end), effects }
    })
  ).then((voices) => {
    if (mine === refreshing) player.setVoices(voices.filter((voice) => voice !== null))
  })
}

useStore.subscribe((now, before) => {
  if (
    now.song?.takes !== before.song?.takes ||
    // The echo may follow the tempo.
    now.song?.grid !== before.song?.grid ||
    now.voiceOn !== before.voiceOn ||
    now.effectsOn !== before.effectsOn ||
    now.audition !== before.audition
  ) {
    refreshVoices()
  }
})

window.addEventListener('beforeunload', (event) => {
  if (!session) return
  player.pause()
  event.preventDefault()
})
