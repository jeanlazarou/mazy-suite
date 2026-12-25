/**
 * Plays one song, looping without a gap, with a click on the beats.
 *
 * The loop is the browser's own, so it is exact. What has to be timed besides
 * it - the clicks, and a short dip hiding the jump back - is scheduled a
 * little ahead of the audio clock.
 */
import { beatPlaces } from '../model/grid.ts'
import type { Grid, Loop } from '../model/types.ts'
import { positionAt, stretchesBetween, type Run } from './clock.ts'

/** Longer than the one second a hidden tab may sleep between two timers. */
const AHEAD_S = 1.3
const TICK_MS = 100
const FADE_S = 0.006

let context: AudioContext | null = null
export const audioContext = () => (context ??= new AudioContext())

export class Player {
  onEnded: () => void = () => {}

  private buffer: AudioBuffer | null = null
  private output: GainNode | null = null
  private clickOutput: GainNode | null = null
  private source: AudioBufferSourceNode | null = null
  private sourceGain: GainNode | null = null
  private clicks: AudioNode | null = null
  private run: Run | null = null
  private resting = 0
  private loop: Loop | null = null
  private beats: { time: number; first: boolean }[] = []
  private scheduledUntil = 0
  private timer: ReturnType<typeof setInterval> | undefined
  private volume = 1
  private clickOn = false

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
  }

  play() {
    if (!this.buffer || this.run) return
    const ctx = audioContext()
    void ctx.resume()
    if (!this.output || !this.clickOutput) {
      this.output = ctx.createGain()
      this.output.connect(ctx.destination)
      this.clickOutput = ctx.createGain()
      this.clickOutput.connect(ctx.destination)
      this.setVolume(this.volume)
      this.setClick(this.clickOn)
    }
    this.start(this.resting)
    this.timer = setInterval(() => this.schedule(), TICK_MS)
  }

  pause() {
    if (!this.run) return
    this.resting = this.position
    this.silence()
    this.run = null
    clearInterval(this.timer)
  }

  seek(time: number) {
    const position = Math.min(Math.max(0, time), this.buffer?.duration ?? 0)
    if (this.run) {
      this.silence()
      this.start(position)
    } else {
      this.resting = position
    }
  }

  /** Playing outside a loop when it is set moves to its start. */
  setLoop(loop: Loop | null) {
    if (loop?.start === this.loop?.start && loop?.end === this.loop?.end) return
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
    this.scheduledUntil = audioContext().currentTime
    this.schedule(true)
  }

  setVolume(volume: number) {
    this.volume = volume
    if (this.output) this.output.gain.value = volume
  }

  setClick(on: boolean) {
    this.clickOn = on
    if (this.clickOutput) this.clickOutput.gain.value = on ? 0.5 : 0
  }

  private start(from: number) {
    const ctx = audioContext()
    const loop = this.loop
    const position = loop && (from < loop.start || from >= loop.end - 0.01) ? loop.start : from
    const at = ctx.currentTime + 0.02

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

  /** `clicksOnly` when the beats change: the jumps ahead are already hidden. */
  private schedule(clicksOnly = false) {
    if (!this.run || !this.sourceGain) return
    const until = audioContext().currentTime + AHEAD_S
    if (until <= this.scheduledUntil) return
    for (const stretch of stretchesBetween(this.run, this.scheduledUntil, until)) {
      if (stretch.jumped && !clicksOnly) this.hideJump(stretch.at)
      for (const beat of this.beats) {
        if (beat.time < stretch.from - 1e-6 || beat.time >= stretch.to - 1e-6) continue
        this.click(stretch.at + beat.time - stretch.from, beat.first)
      }
    }
    this.scheduledUntil = until
  }

  private hideJump(at: number) {
    const { gain } = this.sourceGain!
    if (at - FADE_S <= audioContext().currentTime) return
    gain.setValueAtTime(1, at - FADE_S)
    gain.linearRampToValueAtTime(0, at)
    gain.linearRampToValueAtTime(1, at + FADE_S)
  }

  private click(at: number, first: boolean) {
    const ctx = audioContext()
    const tone = ctx.createOscillator()
    const gain = ctx.createGain()
    tone.frequency.value = first ? 1760 : 1100
    gain.gain.setValueAtTime(first ? 1 : 0.6, at)
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.05)
    tone.connect(gain).connect(this.clicks!)
    tone.start(at)
    tone.stop(at + 0.06)
  }
}

export const player = new Player()
