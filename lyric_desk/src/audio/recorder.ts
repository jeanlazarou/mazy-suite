/**
 * The microphone. It feeds the same audio context the song plays in, so voice
 * and song are timed by one clock and never drift apart.
 */
import { CLICK_GAP_S, CLICKS, findDelay, sweep, type DelayResult } from './delay.ts'
import { audioContext } from './player.ts'
import workletUrl from './recorder.worklet.js?url&no-inline'

export type Channel = 'left' | 'right' | 'both'

export interface MicSettings {
  /** Empty for the system's default device. */
  input: string
  output: string
  channel: Channel
  /** Whether the microphone panel has been gone through once. */
  ready: boolean
  /** Measured delays in seconds, by input and output. */
  delays: Record<string, number>
}

const SETTINGS_KEY = 'lyric_desk.microphone'
/** What is held while nothing records: enough for the start of a take. */
const HELD_S = 4
const CLIPPED = 0.985

interface Block {
  frame: number
  samples: Float32Array
}

/** Chrome can send a context's sound to a chosen device; not every browser does. */
type WithSink = AudioContext & { setSinkId?: (id: string) => Promise<void> }
export const canChooseOutput = () => typeof AudioContext !== 'undefined' && 'setSinkId' in AudioContext.prototype

function readSettings(): MicSettings {
  const none: MicSettings = { input: '', output: '', channel: 'left', ready: false, delays: {} }
  try {
    return { ...none, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') }
  } catch {
    return none
  }
}

class Recorder {
  settings = readSettings()
  /** Peaks of the last blocks, left and right, falling slowly. */
  levels = [0, 0]
  /** When each side last clipped, on the page's clock. */
  clippedAt = [-Infinity, -Infinity]
  mono = false
  /** The microphone went away by itself. */
  onLost: () => void = () => {}

  private stream: MediaStream | null = null
  private nodes: AudioNode[] = []
  private capture: AudioWorkletNode | null = null
  private blocks: Block[] = []
  private holding = false
  private endFrame = 0
  private opening = 0

  get isOpen() {
    return this.stream !== null
  }

  /** Audio-clock time up to which sound has come in. */
  get capturedUntil() {
    return this.endFrame / audioContext().sampleRate
  }

  change(settings: Partial<MicSettings>) {
    this.settings = { ...this.settings, ...settings }
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings))
    } catch {
      // no storage: they last until the page closes
    }
  }

  private get delayKey() {
    return `${this.settings.input}|${this.settings.output}`
  }

  get measuredDelay(): number | null {
    return this.settings.delays[this.delayKey] ?? null
  }

  /** The delay to take off: measured, else as good a guess as the browser allows. */
  get delay(): number {
    if (this.measuredDelay !== null) return this.measuredDelay
    const ctx = audioContext()
    const input = this.stream?.getAudioTracks()[0]?.getSettings() as { latency?: number } | undefined
    return (ctx.outputLatency || ctx.baseLatency || 0) + (input?.latency ?? 0.02)
  }

  /** Opens the chosen microphone, asking for permission the first time. */
  async open(): Promise<void> {
    this.close()
    const mine = ++this.opening
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('The browser only allows the microphone on https pages and on localhost.')
    }
    const ctx = audioContext()
    void ctx.resume()
    const { input, output } = this.settings
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...(input ? { deviceId: { exact: input } } : {}),
          channelCount: { ideal: 2 },
          // All three are made for calls, and damage singing.
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      })
    } catch (error) {
      throw new Error(whyRefused(error))
    }
    try {
      if (canChooseOutput()) await (ctx as WithSink).setSinkId!(output)
    } catch {
      // The device is gone: the default one plays, and its delay is another.
      this.change({ output: '' })
    }
    try {
      await ctx.audioWorklet.addModule(workletUrl)
    } catch (error) {
      stream.getTracks().forEach((track) => track.stop())
      throw error
    }
    if (mine !== this.opening) {
      stream.getTracks().forEach((track) => track.stop())
      return
    }

    const source = ctx.createMediaStreamSource(stream)
    const capture = new AudioWorkletNode(ctx, 'capture', { numberOfOutputs: 1, channelCountMode: 'max' })
    capture.port.onmessage = ({ data }) => this.receive(data)
    // Silent, but only what leads to the output is sure to be run.
    const mute = ctx.createGain()
    mute.gain.value = 0
    source.connect(capture).connect(mute).connect(ctx.destination)
    stream.getAudioTracks()[0].addEventListener('ended', () => {
      if (this.stream !== stream) return
      this.close()
      this.onLost()
    })
    this.stream = stream
    this.nodes = [source, capture, mute]
    this.capture = capture
    this.endFrame = Math.round(ctx.currentTime * ctx.sampleRate)
  }

  close() {
    this.opening++
    this.stream?.getTracks().forEach((track) => track.stop())
    // Disconnected is not stopped: it would go on sending silence, over the next microphone's sound.
    if (this.capture) {
      this.capture.port.onmessage = null
      this.capture.port.postMessage('stop')
      this.capture = null
    }
    this.nodes.forEach((node) => node.disconnect())
    this.stream = null
    this.nodes = []
    this.blocks = []
    this.holding = false
    this.levels = [0, 0]
  }

  /** While on, nothing that came in is let go. */
  hold(on: boolean) {
    this.holding = on
  }

  /** Lets go of what came in before an audio-clock time. */
  forget(before: number) {
    const frame = before * audioContext().sampleRate
    const first = this.blocks.findIndex((b) => b.frame + b.samples.length > frame)
    this.blocks = first < 0 ? [] : this.blocks.slice(first)
  }

  /** The sound between two audio-clock times, silent where there is none. */
  read(from: number, to: number): Float32Array<ArrayBuffer> {
    const rate = audioContext().sampleRate
    const start = Math.round(from * rate)
    const out = new Float32Array(Math.max(0, Math.round(to * rate) - start))
    for (const { frame, samples } of this.blocks) {
      const at = frame - start
      if (at >= out.length || at + samples.length <= 0) continue
      const skip = Math.max(0, -at)
      out.set(samples.subarray(skip, Math.min(samples.length, out.length - at)), at + skip)
    }
    return out
  }

  private receive({ frame, left, right, mono }: { frame: number; left: Float32Array; right: Float32Array; mono: boolean }) {
    if (!this.stream) return
    this.mono = mono
    ;[left, right].forEach((samples, side) => {
      let peak = 0
      for (const sample of samples) peak = Math.max(peak, Math.abs(sample))
      this.levels[side] = Math.max(peak, this.levels[side] * 0.85)
      if (peak >= CLIPPED) this.clippedAt[side] = performance.now()
    })
    const { channel } = this.settings
    const samples = channel === 'right' ? right : channel === 'left' ? left : left.map((s, i) => (s + right[i]) / 2)
    this.blocks.push({ frame, samples })
    this.endFrame = frame + samples.length
    if (!this.holding) this.forget(this.capturedUntil - HELD_S)
  }

  /** Plays sweeps into the headphones, held against the microphone, and times their return. */
  async measure(): Promise<DelayResult> {
    const ctx = audioContext()
    const shape = sweep(ctx.sampleRate)
    const buffer = ctx.createBuffer(1, shape.length, ctx.sampleRate)
    buffer.copyToChannel(shape, 0)
    const first = ctx.currentTime + 0.3
    for (let i = 0; i < CLICKS; i++) {
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.connect(ctx.destination)
      source.start(first + i * CLICK_GAP_S)
    }
    const end = first + CLICKS * CLICK_GAP_S
    this.holding = true
    while (this.isOpen && this.capturedUntil < end) await new Promise((next) => setTimeout(next, 50))
    const result: DelayResult = this.isOpen ? findDelay(this.read(first, end), ctx.sampleRate) : { problem: 'silent' }
    this.holding = false
    if ('delay' in result) this.change({ delays: { ...this.settings.delays, [this.delayKey]: result.delay } })
    return result
  }
}

function whyRefused(error: unknown): string {
  switch (error instanceof DOMException ? error.name : '') {
    case 'NotAllowedError':
      return 'The browser was not allowed to use the microphone. Allow it from the icon beside the address, then try again.'
    case 'NotFoundError':
      return 'No microphone was found.'
    case 'OverconstrainedError':
      return 'The microphone chosen last time is not connected. Choose another one.'
    case 'NotReadableError':
      return 'The microphone is in use by another program. Close the DAW, then try again.'
    default:
      return `The microphone could not be opened: ${error instanceof Error ? error.message : error}`
  }
}

export const recorder = new Recorder()

export async function listDevices() {
  const devices = await navigator.mediaDevices.enumerateDevices()
  // Windows repeats the default device under these two names.
  const real = devices.filter((d) => d.deviceId && !['default', 'communications'].includes(d.deviceId))
  return {
    inputs: real.filter((d) => d.kind === 'audioinput'),
    outputs: real.filter((d) => d.kind === 'audiooutput'),
  }
}
