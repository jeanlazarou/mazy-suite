/** The sound of a room, made rather than recorded: noise dying away, the treble first. */
export interface Room {
  /** Seconds to fall by 60 dB. */
  decay: number
  /** The treble it starts with, in Hz. */
  tone: number
  /** Below this a voice's reverb only muddies the song. */
  lowCut: number
}

/** It goes on until 78 dB down. */
const LENGTH = 1.3
/** How much of the treble is left in the end. */
const DARKER = 0.17
/** The treble is worked out again every so many samples. */
const STEP = 32

/** Repeatable noise, so the reverb is the same every day. */
function noise(seed: number) {
  let state = seed
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 31 - 1
  }
}

const smoothing = (hz: number, rate: number) => 1 - Math.exp((-2 * Math.PI * hz) / rate)

function side(rate: number, seed: number, { decay, tone, lowCut }: Room): Float32Array<ArrayBuffer> {
  const next = noise(seed)
  const out = new Float32Array(Math.round(LENGTH * decay * rate))
  const lows = smoothing(lowCut, rate)
  const fall = 10 ** (-3 / (decay * rate))
  let level = 1
  let treble = 0
  let soft = 0
  let low = 0
  let energy = 0
  for (let i = 0; i < out.length; i++) {
    const t = i / rate
    // Over the length of the room, so that a long one is not dull from the start.
    if (i % STEP === 0) treble = smoothing(tone * (DARKER + (1 - DARKER) * Math.exp((-6.8 * t) / decay)), rate)
    soft += treble * (next() - soft)
    low += lows * (soft - low)
    out[i] = (soft - low) * level * Math.min(1, t / 0.008)
    level *= fall
    energy += out[i] ** 2
  }
  // As loud as what goes in, whatever the sample rate.
  const scale = 1 / Math.sqrt(energy)
  return out.map((v) => v * scale)
}

/** Left and right differ, which is what makes it wide. */
export const impulse = (rate: number, room: Room) => [side(rate, 1, room), side(rate, 2, room)] as const
