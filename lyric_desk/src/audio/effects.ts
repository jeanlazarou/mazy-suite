/** The reverb and the echo of the takes, as audio nodes. Pure but for `EffectsChain`. */
import type { Effects } from '../model/types.ts'
import { impulse } from './reverb.ts'

/** How fast a moved slider is followed. */
const GLIDE_S = 0.02
const CLOSE_S = 0.3
/** A new room takes long to compute: wait for the slider to rest. */
const REST_MS = 120
const MAX_ECHO_S = 4
/** Lows build up with every echo. */
const ECHO_LOW_CUT_HZ = 200
/** Of a filter without a bump, which the echo would add up at every round. */
const FLAT_DB = -3
const ROOMS_KEPT = 12

const rooms = new Map<string, AudioBuffer>()

function roomFor(ctx: BaseAudioContext, { decay, tone, lowCut }: Effects['reverb']): AudioBuffer {
  const key = [ctx.sampleRate, decay, tone, lowCut].join()
  let room = rooms.get(key)
  if (!room) {
    const sides = impulse(ctx.sampleRate, { decay, tone, lowCut })
    room = ctx.createBuffer(2, sides[0].length, ctx.sampleRate)
    sides.forEach((samples, i) => room!.copyToChannel(samples, i))
  }
  rooms.delete(key)
  rooms.set(key, room)
  if (rooms.size > ROOMS_KEPT) rooms.delete(rooms.keys().next().value!)
  return room
}

/**
 * Which of the chains there are to use for each of the settings wanted: the one
 * that has them, else one nobody needs any more, else none (-1). So the chain of
 * a take whose slider moves follows it, and its echoes go on sounding.
 */
export function matchChains(there: string[], wanted: string[]): number[] {
  const free = new Set(there.map((_, i) => i).filter((i) => !wanted.includes(there[i])))
  return wanted.map((key) => {
    const same = there.indexOf(key)
    if (same >= 0) return same
    const [spare] = free
    if (spare === undefined) return -1
    free.delete(spare)
    return spare
  })
}

/**
 *     input ─┬──────────────────────────────────────→ out
 *            ├→ pre-delay → room → level ───────────→ out
 *            └→ delay A → filters ─┬→ to one side ──→ out
 *                 ↑                └→ feedback → delay B → filters ─┬→ to the other → out
 *                 └──────────────── feedback ←──────────────────────┘
 */
export class EffectsChain {
  readonly input: GainNode
  private readonly out: GainNode
  private readonly preDelay: DelayNode
  private readonly delays: DelayNode[] = []
  private readonly feedbacks: GainNode[] = []
  private readonly filters: BiquadFilterNode[] = []
  private readonly sides: StereoPannerNode[] = []
  private readonly echoLevel: GainNode
  private readonly reverbLevel: GainNode
  private room: { node: ConvolverNode; gain: GainNode; buffer: AudioBuffer } | null = null
  private resting: ReturnType<typeof setTimeout> | undefined

  constructor(
    private readonly ctx: BaseAudioContext,
    output: AudioNode,
    private effects: Effects
  ) {
    const gain = (value = 1) => new GainNode(ctx, { gain: value })
    this.input = gain()
    this.out = gain()
    this.input.connect(this.out).connect(output)

    this.preDelay = new DelayNode(ctx, { maxDelayTime: 0.5, delayTime: effects.reverb.preDelay })
    this.reverbLevel = gain(effects.reverb.level)
    this.input.connect(this.preDelay)
    this.reverbLevel.connect(this.out)

    this.echoLevel = gain(this.echoGain)
    this.echoLevel.connect(this.out)
    for (const side of [-1, 1]) {
      const delay = new DelayNode(ctx, { maxDelayTime: MAX_ECHO_S, delayTime: effects.echo.time })
      const lows = new BiquadFilterNode(ctx, { type: 'highpass', frequency: ECHO_LOW_CUT_HZ, Q: FLAT_DB })
      const tone = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: effects.echo.tone, Q: FLAT_DB })
      const pan = new StereoPannerNode(ctx, { pan: side * effects.echo.width })
      const feedback = gain(effects.echo.feedback)
      delay.connect(lows).connect(tone).connect(pan).connect(this.echoLevel)
      tone.connect(feedback)
      this.delays.push(delay)
      this.filters.push(tone)
      this.sides.push(pan)
      this.feedbacks.push(feedback)
    }
    this.input.connect(this.delays[0])
    this.feedbacks[0].connect(this.delays[1])
    this.feedbacks[1].connect(this.delays[0])
    this.newRoom()
  }

  /** A panner in the middle takes 3 dB off a voice that is in both ears. */
  private get echoGain() {
    return this.effects.echo.level * Math.SQRT2
  }

  set(effects: Effects) {
    this.effects = effects
    const { reverb, echo } = effects
    const now = this.ctx.currentTime
    const glide = (param: AudioParam, value: number) => param.setTargetAtTime(value, now, GLIDE_S)
    glide(this.preDelay.delayTime, reverb.preDelay)
    glide(this.reverbLevel.gain, reverb.level)
    glide(this.echoLevel.gain, this.echoGain)
    this.delays.forEach((delay) => glide(delay.delayTime, echo.time))
    this.filters.forEach((filter) => glide(filter.frequency, echo.tone))
    this.feedbacks.forEach((feedback) => glide(feedback.gain, echo.feedback))
    this.sides.forEach((pan, i) => glide(pan.pan, (i ? 1 : -1) * echo.width))
    clearTimeout(this.resting)
    if (this.room) this.resting = setTimeout(() => this.newRoom(), REST_MS)
    else this.newRoom()
  }

  /** From the old room to the one asked for, without a break. None while there is no reverb. */
  private newRoom() {
    const { reverb } = this.effects
    if (!reverb.level) return
    const buffer = roomFor(this.ctx, reverb)
    const old = this.room
    if (old?.buffer === buffer) return
    const node = new ConvolverNode(this.ctx, { disableNormalization: true, buffer })
    const gain = new GainNode(this.ctx, { gain: old ? 0 : 1 })
    this.preDelay.connect(node).connect(gain).connect(this.reverbLevel)
    this.room = { node, gain, buffer }
    if (!old) return
    const now = this.ctx.currentTime
    gain.gain.setTargetAtTime(1, now, GLIDE_S)
    old.gain.gain.setTargetAtTime(0, now, GLIDE_S)
    setTimeout(() => {
      this.preDelay.disconnect(old.node)
      old.gain.disconnect()
    }, GLIDE_S * 10_000)
  }

  /** Lets go of it, cutting short what still rings. */
  close() {
    clearTimeout(this.resting)
    this.out.gain.setTargetAtTime(0, this.ctx.currentTime, CLOSE_S / 5)
    setTimeout(() => {
      this.out.disconnect()
      this.input.disconnect()
      this.feedbacks.forEach((feedback) => feedback.disconnect())
    }, CLOSE_S * 1000)
  }
}
