/** The sound of a room, made rather than recorded: noise dying away, the treble first. */
const LENGTH_S = 2.2
/** The time to fall by 60 dB. */
const DECAY_S = 1.7
/** Keeps the words clear of their own echo. */
const PRE_DELAY_S = 0.02
const BRIGHT_HZ = 7000
const DARK_HZ = 1200
/** Below this a voice's reverb only muddies the song. */
const LOW_CUT_HZ = 220

/** Repeatable noise, so the reverb is the same every day. */
function noise(seed: number) {
  let state = seed
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 31 - 1
  }
}

const smoothing = (hz: number, rate: number) => 1 - Math.exp((-2 * Math.PI * hz) / rate)

function side(rate: number, seed: number): Float32Array<ArrayBuffer> {
  const next = noise(seed)
  const out = new Float32Array(Math.round(LENGTH_S * rate))
  const first = Math.round(PRE_DELAY_S * rate)
  const lowCut = smoothing(LOW_CUT_HZ, rate)
  let soft = 0
  let low = 0
  let energy = 0
  for (let i = first; i < out.length; i++) {
    const t = (i - first) / rate
    const treble = DARK_HZ + (BRIGHT_HZ - DARK_HZ) * Math.exp(-4 * t)
    soft += smoothing(treble, rate) * (next() - soft)
    low += lowCut * (soft - low)
    out[i] = (soft - low) * 10 ** ((-3 * t) / DECAY_S) * Math.min(1, t / 0.008)
    energy += out[i] ** 2
  }
  // As loud as what goes in, whatever the sample rate.
  const scale = 1 / Math.sqrt(energy)
  return out.map((v) => v * scale)
}

/** Left and right differ, which is what makes it wide. */
export const impulse = (rate: number) => [side(rate, 1), side(rate, 2)] as const
