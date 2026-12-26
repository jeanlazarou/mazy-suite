/**
 * How late a recording is: from the moment the audio clock plays a sound to
 * the moment its echo comes in from the microphone. Pure maths on samples.
 */
export const CLICKS = 8
export const CLICK_GAP_S = 0.6
/** Longer delays than this are not looked for. */
const MAX_DELAY_S = 0.5
const AGREE_S = 0.005

/** A short sweep: unlike a plain click, it can only line up with itself in one place. */
export function sweep(rate: number): Float32Array<ArrayBuffer> {
  const seconds = 0.012
  const out = new Float32Array(Math.round(seconds * rate))
  for (let i = 0; i < out.length; i++) {
    const t = i / rate
    const phase = 2 * Math.PI * (900 * t + ((5000 - 900) / (2 * seconds)) * t * t)
    out[i] = 0.8 * Math.sin(phase) * Math.sin((Math.PI * i) / out.length) ** 2
  }
  return out
}

export type DelayResult = { delay: number } | { problem: 'silent' | 'unsteady' }

/** `heard` starts when the first sweep was played. */
export function findDelay(heard: Float32Array, rate: number): DelayResult {
  const shape = sweep(rate)
  const reach = Math.round(MAX_DELAY_S * rate)
  const found: number[] = []
  for (let click = 0; click < CLICKS; click++) {
    const from = Math.round(click * CLICK_GAP_S * rate)
    const match = new Float32Array(reach)
    let best = 0
    for (let lag = 0; lag < reach; lag++) {
      let sum = 0
      for (let i = 0; i < shape.length; i++) sum += shape[i] * (heard[from + lag + i] ?? 0)
      match[lag] = Math.abs(sum)
      if (match[lag] > match[best]) best = lag
    }
    // Noise alone peaks at some six times its usual level.
    const usual = match.slice().sort()[reach >> 1]
    if (match[best] > 1e-3 && match[best] > 12 * usual) found.push(best / rate)
  }
  const needed = CLICKS - 2
  if (found.length < needed) return { problem: 'silent' }
  const middle = found.sort((a, b) => a - b)[found.length >> 1]
  const agreeing = found.filter((delay) => Math.abs(delay - middle) <= AGREE_S)
  return agreeing.length < needed ? { problem: 'unsteady' } : { delay: middle }
}
