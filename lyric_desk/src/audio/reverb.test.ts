import { describe, expect, it } from 'vitest'
import { impulse } from './reverb.ts'

const RATE = 48000
const ROOM = { decay: 1.7, tone: 7000, lowCut: 220 }
const energy = (samples: Float32Array, from = 0, to = Infinity) => samples.slice(from * RATE, Math.min(to * RATE, samples.length)).reduce((sum, v) => sum + v * v, 0)

describe('the reverb', () => {
  const [left, right] = impulse(RATE, ROOM)
  it('is as loud as the voice at any sample rate', () => {
    for (const rate of [44100, 48000, 96000]) for (const side of impulse(rate, ROOM)) expect(side.reduce((sum, v) => sum + v * v, 0)).toBeCloseTo(1, 3)
  })
  it('dies away in the time asked for', () => {
    for (const decay of [0.4, 1.7, 5]) {
      const [room] = impulse(RATE, { ...ROOM, decay })
      const fall = 10 * Math.log10(energy(room, 0.9 * decay, decay) / energy(room, 0.1 * decay, 0.2 * decay))
      expect(fall, `${decay} s`).toBeLessThan(-45)
      expect(fall, `${decay} s`).toBeGreaterThan(-60)
    }
    expect(Math.max(...left.slice(-100).map(Math.abs))).toBeLessThan(1e-4)
  })
  it('is brighter or darker', () => {
    const treble = (tone: number) => impulse(RATE, { ...ROOM, tone })[0].reduce((sum, v, i, all) => sum + (v - (all[i - 1] ?? 0)) ** 2, 0)
    expect(treble(12000)).toBeGreaterThan(2 * treble(3000))
  })
  it('is wide: the two sides are not alike', () => {
    expect(Math.abs(left.reduce((sum, v, i) => sum + v * right[i], 0))).toBeLessThan(0.1)
  })
})
