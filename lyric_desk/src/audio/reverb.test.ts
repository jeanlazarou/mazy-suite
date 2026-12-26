import { describe, expect, it } from 'vitest'
import { impulse } from './reverb.ts'

const RATE = 48000
const energy = (samples: Float32Array, from = 0, to = Infinity) => samples.slice(from * RATE, Math.min(to * RATE, samples.length)).reduce((sum, v) => sum + v * v, 0)

describe('the reverb', () => {
  const [left, right] = impulse(RATE)
  it('is as loud as the voice at any sample rate', () => {
    for (const rate of [44100, 48000, 96000]) for (const side of impulse(rate)) expect(side.reduce((sum, v) => sum + v * v, 0)).toBeCloseTo(1, 3)
  })
  it('starts after the voice, and dies away', () => {
    expect(energy(left, 0, 0.0199)).toBe(0)
    const fall = 10 * Math.log10(energy(left, 1.5, 1.6) / energy(left, 0.1, 0.2))
    expect(fall).toBeLessThan(-45)
    expect(Math.max(...left.slice(-100).map(Math.abs))).toBeLessThan(1e-4)
  })
  it('is wide: the two sides are not alike', () => {
    expect(Math.abs(left.reduce((sum, v, i) => sum + v * right[i], 0))).toBeLessThan(0.1)
  })
})
