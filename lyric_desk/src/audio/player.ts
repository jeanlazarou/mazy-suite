/**
 * Plays one song, looping without a gap, with a click on the beats.
 *
 * The loop is the browser's own, so it is exact. What has to be timed besides
 * it - the clicks, the takes, and a short dip hiding the jump back - is
 * scheduled a little ahead of the audio clock.
 */
import { beatPlaces } from '../model/grid.ts'
import type { Effects, Grid, Loop } from '../model/types.ts'
import { positionAt, stretchesBetween, type Run } from './clock.ts'
import { EffectsChain, matchChains } from './effects.ts'

/** Longer than the one second a hidden tab may sleep between two timers. */
const AHEAD_S = 1.3
const TICK_MS = 100
const FADE_S = 0.006
/** Room for a voice on top of a song that is already as loud as it can be. */
const HEADROOM = 0.7

/** A stretch of song with a voice over it. */
export interface Voice {
  start: number
  end: number
  buffer: AudioBuffer
  /** Song time of the buffer's first sample. */
  offset: number
  /** With the echo in seconds, not in notes. */
  effects: Effects
}

let context: AudioContext | null = null
export const audioContext = () => (context ??= new AudioContext())

export class Player {
  onEnded: () => void = () => {}
  /** Just before the playing run is cut short, by a pause, a jump or another loop. */
  onInterrupt: (run: Run) => void = () => {}

  private buffer: AudioBuffer | null = null
  private mix: GainNode | null = null
  private output: GainNode | null = null
  private clickOutput: GainNode | null = null
  private source: AudioBufferSourceNode | null = null
  private sourceGain: GainNode | null = null
  private clicks: AudioNode | null = null
  private countIn: AudioNode | null = null
  private voiceOutput: GainNode | null = null
  /** One for each of the settings in use, which many takes may share. */
  private chains: { key: string; chain: EffectsChain }[] = []
  /** What each voice goes through. */
  private routes = new Map<Voice, EffectsChain>()
  private voiceBuses = new Map<EffectsChain, GainNode>()
  private voices: Voice[] = []
  private run: Run | null = null
  private resting = 0
  private loop: Loop | null = null
  private beats: { time: number; first: boolean }[] = []
  private scheduledUntil = 0
  private timer: ReturnType<typeof setInterval> | undefined
  private volume = 1
  private clickOn = false
  private voiceVolume = 1
  private musicOn = true

  get currentRun(): Run | null {
    return this.run
  }

  get playing() {
    return this.run !== null
  }

  /** The moment of the song being heard: what is computed now sounds a little later. */
  get position(): number {
    if (!this.run || !context) return this.resting
    const late = context.outputLatency || context.baseLatency || 0
    return positionAt(this.run, context.currentTime - late)
  }

  load(buffer: AudioBuffer | null) {
    this.pause()
    this.buffer = buffer
    this.resting = 0
    this.loop = null
    this.beats = []
    this.setVoices([])
  }

  play() {
    this.begin(() => this.start(this.resting))
  }

  /**
   * Plays towards `target`, starting `lead` seconds before it, even when that
   * is outside the loop. Where the song has no room for it, clicks a `beat`
   * apart are heard first instead.
   */
  playInto(target: number, lead: number, beat: number) {
    this.begin(() => {
      if (target - lead > -0.05) return this.start(Math.max(0, target - lead), 0, true)
      const count = Math.max(1, Math.round(lead / beat))
      const now = audioContext().currentTime + 0.1
      const early = audioContext().createGain()
      early.gain.value = 0.5
      early.connect(this.mix!)
      this.start(target, 0.1 + count * beat, true)
      this.countIn = early
      for (let i = 0; i < count; i++) this.click(now + i * beat, i === 0, early)
    })
  }

  private begin(start: () => void) {
    if (!this.buffer || this.run) return
    const ctx = audioContext()
    void ctx.resume()
    if (!this.output || !this.clickOutput) {
      const mix = ctx.createGain()
      mix.gain.value = HEADROOM
      mix.connect(ctx.destination)
      this.mix = mix
      this.output = ctx.createGain()
      this.output.connect(mix)
      this.clickOutput = ctx.createGain()
      this.clickOutput.connect(mix)
      this.voiceOutput = ctx.createGain()
      this.voiceOutput.connect(mix)
      this.setVolume(this.volume)
      this.setClick(this.clickOn)
      this.setVoiceVolume(this.voiceVolume)
      this.route()
    }
    start()
    this.timer = setInterval(() => this.schedule(), TICK_MS)
  }

  pause() {
    if (!this.run) return
    this.onInterrupt(this.run)
    this.resting = this.position
    this.silence()
    this.run = null
    clearInterval(this.timer)
  }

  seek(time: number) {
    const position = Math.min(Math.max(0, time), this.buffer?.duration ?? 0)
    if (this.run) {
      this.onInterrupt(this.run)
      this.silence()
      this.start(position)
    } else {
      this.resting = position
    }
  }

  /** Playing outside a loop when it is set moves to its start. */
  setLoop(loop: Loop | null) {
    if (loop?.start === this.loop?.start && loop?.end === this.loop?.end) return
    if (this.run) this.onInterrupt(this.run)
    this.loop = loop
    if (!this.run) return
    const position = this.position
    this.silence()
    this.start(position)
  }

  setGrid(grid: Grid | null) {
    const places = grid ? beatPlaces(grid) : []
    this.beats = grid ? grid.beats.map((time, i) => ({ time, first: places[i] === 0 })) : []
    if (!this.run) return
    this.newClicks()
    this.plan(audioContext().currentTime, this.scheduledUntil, { clicks: true })
  }

  /** What is to be sung over the song, never two at once. */
  setVoices(voices: Voice[]) {
    const before = this.voices.map((voice) => ({ voice, chain: this.routes.get(voice) }))
    this.voices = voices
    this.route()
    if (!this.run) return
    // A slider being moved must not interrupt the voice it is heard on.
    const goesOn =
      voices.length === before.length &&
      voices.every((voice, i) => {
        const old = before[i]
        return (
          voice.buffer === old.voice.buffer &&
          voice.start === old.voice.start &&
          voice.end === old.voice.end &&
          voice.offset === old.voice.offset &&
          this.routes.get(voice) === old.chain
        )
      })
    if (goesOn) return
    this.newVoices()
    this.plan(audioContext().currentTime + 0.01, this.scheduledUntil, { voices: true, begins: true })
  }

  setVoiceVolume(volume: number) {
    this.voiceVolume = volume
    if (this.voiceOutput) this.voiceOutput.gain.value = volume
  }

  /** Finds each voice the effects it asks for, and lets go of those not in use. */
  private route() {
    const output = this.voiceOutput
    if (!output) return
    const wanted = new Map(this.voices.map(({ effects }) => [JSON.stringify(effects), effects]))
    const keys = [...wanted.keys()]
    const found = matchChains(this.chains.map(({ key }) => key), keys)
    const chains = keys.map((key, i) => {
      const there = this.chains[found[i]]
      if (!there) return { key, chain: new EffectsChain(audioContext(), output, wanted.get(key)!) }
      if (there.key !== key) there.chain.set(wanted.get(key)!)
      return { key, chain: there.chain }
    })
    this.chains.filter((_, i) => !found.includes(i)).forEach(({ chain }) => chain.close())
    this.chains = chains
    this.routes = new Map(this.voices.map((voice) => [voice, chains[keys.indexOf(JSON.stringify(voice.effects))].chain]))
  }

  setMusic(on: boolean) {
    this.musicOn = on
    this.setVolume(this.volume)
  }

  setVolume(volume: number) {
    this.volume = volume
    if (this.output) this.output.gain.value = this.musicOn ? volume : 0
  }

  setClick(on: boolean) {
    this.clickOn = on
    if (this.clickOutput) this.clickOutput.gain.value = on ? 0.5 : 0
  }

  /** `asIs` starts there even when the loop is elsewhere ahead. */
  private start(from: number, wait = 0.02, asIs = false) {
    const ctx = audioContext()
    const loop = this.loop
    const position = loop && !asIs && (from < loop.start || from >= loop.end - 0.01) ? loop.start : from
    const at = ctx.currentTime + wait

    const source = ctx.createBufferSource()
    source.buffer = this.buffer
    if (loop) {
      source.loop = true
      source.loopStart = loop.start
      source.loopEnd = loop.end
    }
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(1, at + FADE_S)
    source.connect(gain).connect(this.output!)
    source.onended = () => {
      if (this.source !== source) return
      this.pause()
      this.resting = 0
      this.onEnded()
    }
    source.start(at, position)

    this.source = source
    this.sourceGain = gain
    this.run = { startedAt: at, from: position, loop }
    this.newClicks()
    this.newVoices()
    this.scheduledUntil = at
    this.schedule()
  }

  private silence() {
    const ctx = audioContext()
    const { source, sourceGain } = this
    this.source = null
    this.sourceGain = null
    this.clicks?.disconnect()
    this.clicks = null
    this.countIn?.disconnect()
    this.countIn = null
    this.dropVoices()
    if (!source || !sourceGain) return
    const now = ctx.currentTime
    sourceGain.gain.cancelScheduledValues(now)
    sourceGain.gain.setTargetAtTime(0, now, FADE_S / 2)
    source.stop(now + FADE_S * 4)
  }

  private newClicks() {
    this.clicks?.disconnect()
    this.clicks = audioContext().createGain()
    this.clicks.connect(this.clickOutput!)
  }

  private newVoices() {
    this.dropVoices()
    for (const { chain } of this.chains) {
      const bus = audioContext().createGain()
      bus.connect(chain.input)
      this.voiceBuses.set(chain, bus)
    }
  }

  private dropVoices() {
    for (const bus of this.voiceBuses.values()) {
      bus.gain.setTargetAtTime(0, audioContext().currentTime, FADE_S / 2)
      setTimeout(() => bus.disconnect(), 100)
    }
    this.voiceBuses.clear()
  }

  private schedule() {
    if (!this.run) return
    const until = audioContext().currentTime + AHEAD_S
    if (until <= this.scheduledUntil) return
    // Not a parameter: after a long count-in the start is only planned later.
    const begins = this.scheduledUntil <= this.run.startedAt
    this.plan(this.scheduledUntil, until, { jumps: true, clicks: true, voices: true, begins })
    this.scheduledUntil = until
  }

  /** Schedules between two audio-clock times; `begins` when no voice is sounding yet. */
  private plan(from: number, until: number, what: { jumps?: boolean; clicks?: boolean; voices?: boolean; begins?: boolean }) {
    if (!this.run || !this.sourceGain) return
    stretchesBetween(this.run, from, until).forEach((stretch, i) => {
      if (what.jumps && stretch.jumped) this.hideJump(stretch.at)
      const isIn = (time: number) => time >= stretch.from - 1e-6 && time < stretch.to - 1e-6
      if (what.clicks) {
        for (const beat of this.beats) {
          if (isIn(beat.time)) this.click(stretch.at + beat.time - stretch.from, beat.first, this.clicks!)
        }
      }
      if (!what.voices) return
      const fresh = stretch.jumped || (what.begins && i === 0)
      const last = this.run!.loop?.end ?? Infinity
      for (const voice of this.voices) {
        if (isIn(voice.start)) this.sing(voice, voice.start, Math.min(voice.end, last), stretch.at + voice.start - stretch.from)
        else if (fresh && voice.start < stretch.from && voice.end > stretch.from) {
          this.sing(voice, stretch.from, Math.min(voice.end, last), stretch.at)
        }
      }
    })
  }

  private sing(voice: Voice, from: number, to: number, at: number) {
    if (to - from < 2 * FADE_S) return
    // Where the same sound goes on in another voice, one fades out as the other fades in.
    const goesOn = to === voice.end && this.voices.some((v) => v.start === to && v.buffer === voice.buffer && v.offset === voice.offset)
    const length = to - from + (goesOn ? FADE_S : 0)
    const ctx = audioContext()
    const source = ctx.createBufferSource()
    source.buffer = voice.buffer
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(1, at + FADE_S)
    gain.gain.setValueAtTime(1, at + length - FADE_S)
    gain.gain.linearRampToValueAtTime(0, at + length)
    source.connect(gain).connect(this.voiceBuses.get(this.routes.get(voice)!)!)
    source.start(at, Math.max(0, from - voice.offset), length)
  }

  private hideJump(at: number) {
    const { gain } = this.sourceGain!
    if (at - FADE_S <= audioContext().currentTime) return
    gain.setValueAtTime(1, at - FADE_S)
    gain.linearRampToValueAtTime(0, at)
    gain.linearRampToValueAtTime(1, at + FADE_S)
  }

  private click(at: number, first: boolean, output: AudioNode) {
    const ctx = audioContext()
    const tone = ctx.createOscillator()
    const gain = ctx.createGain()
    tone.frequency.value = first ? 1760 : 1100
    gain.gain.setValueAtTime(first ? 1 : 0.6, at)
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.05)
    tone.connect(gain).connect(output)
    tone.start(at)
    tone.stop(at + 0.06)
  }
}

export const player = new Player()
