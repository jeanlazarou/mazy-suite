import { describe, expect, it } from 'vitest'
import type { Run } from './clock.ts'
import { CLICK_GAP_S, CLICKS, findDelay, sweep } from './delay.ts'
import { passesOf, sliceOf, worthKeeping } from './passes.ts'
import { impulse } from './reverb.ts'
import { decodeWav, encodeWav, heardIn, normalized, placeInSong } from './wav.ts'

/** Two seconds of lead-in to a loop from 10 to 14. */
const led: Run = { startedAt: 100, from: 8, loop: { start: 10, end: 14 } }

describe('passes', () => {
  it('leave the lead-in out, and are cut at each jump', () => {
    const passes = passesOf(led, 102, 111)
    expect(passes).toEqual([
      { range: { start: 10, end: 14 }, at: 102, whole: true },
      { range: { start: 10, end: 14 }, at: 106, whole: true },
      { range: { start: 10, end: 11 }, at: 110, whole: false },
    ])
  })
  it('drop a last one that is too short, but not a short loop', () => {
    expect(passesOf(led, 102, 106.5).map((p) => worthKeeping(p, led))).toEqual([true, false])
    const short: Run = { startedAt: 0, from: 5, loop: { start: 5, end: 5.6 } }
    expect(passesOf(short, 0, 0.9).map((p) => worthKeeping(p, short))).toEqual([true, false])
  })
  it('run through the parts when nothing loops', () => {
    expect(passesOf({ startedAt: 5, from: 3, loop: null }, 6, 30)).toMatchObject([{ range: { start: 4, end: 28 }, at: 6 }])
  })
  it('stay empty when stopped during the lead-in', () => {
    expect(passesOf(led, 102, 101)).toEqual([])
  })
  it('are read late by the delay, with a margin where there is one', () => {
    const [first, second] = passesOf(led, 102, 110)
    expect(sliceOf(first, 0.1, 200)).toEqual({ start: 8.5, from: 100.6, to: 107.6 })
    expect(sliceOf(second, 0.1, 110.2).to).toBe(110.2)
    const opening = { range: { start: 0.5, end: 4 }, at: 50, whole: false }
    expect(sliceOf(opening, 0.1, 200)).toMatchObject({ start: 0, from: 49.6 })
  })
})

describe('the delay', () => {
  const RATE = 48000
  function echo(delays: number[], level: number, noise = 0.01) {
    let seed = 5
    const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 31 - 1)
    const out = Float32Array.from({ length: Math.round(CLICKS * CLICK_GAP_S * RATE) }, () => noise * random())
    const shape = sweep(RATE)
    delays.forEach((delay, i) => {
      const at = Math.round((i * CLICK_GAP_S + delay) * RATE)
      shape.forEach((v, k) => (out[at + k] += level * v))
    })
    return out
  }
  const steady = (delay: number) => Array(CLICKS).fill(delay)

  it('is found to the sample, faint, noisy or upside down', () => {
    for (const level of [1, 0.05, -0.3]) {
      const found = findDelay(echo(steady(0.0874), level), RATE)
      expect('delay' in found && found.delay).toBeCloseTo(0.0874, 4)
    }
  })
  it('stands two bad clicks', () => {
    expect(findDelay(echo([...steady(0.05).slice(2), 0.2, 0.3], 0.5), RATE)).toEqual({ delay: 0.05 })
  })
  it('is that of the voice, not of a reverb on the way in', () => {
    const [room] = impulse(RATE, { decay: 1.7, tone: 7000, lowCut: 220 })
    const shape = sweep(RATE)
    // What one sweep leaves behind in the room, heard after each of the clicks.
    const tail = new Float32Array(room.length + shape.length)
    for (let i = 0; i < room.length; i++) if (room[i]) for (let k = 0; k < shape.length; k++) tail[i + k] += room[i] * shape[k]
    for (const wet of [0.3, 1]) {
      const heard = echo(steady(0.0874), 0.3)
      for (let click = 0; click < CLICKS; click++) {
        const at = Math.round((click * CLICK_GAP_S + 0.0874) * RATE)
        for (let i = 0; i < tail.length && at + i < heard.length; i++) heard[at + i] += 0.3 * wet * tail[i]
      }
      const found = findDelay(heard, RATE)
      expect(found, `reverb at ${wet}`).toEqual({ delay: expect.closeTo(0.0874, 4) })
    }
  })
  it('is not made up from noise, silence or clicks that wander', () => {
    expect(findDelay(echo([], 0), RATE)).toEqual({ problem: 'silent' })
    expect(findDelay(new Float32Array(CLICKS * CLICK_GAP_S * RATE), RATE)).toEqual({ problem: 'silent' })
    expect(findDelay(echo([0.02, 0.05, 0.08, 0.11, 0.14, 0.17, 0.2, 0.23], 0.5), RATE)).toEqual({ problem: 'unsteady' })
  })
})

describe('normalizing', () => {
  it('brings a quiet or a loud voice to the same level, and leaves silence and noise low', () => {
    const peak = (samples: number[]) => Math.max(...normalized(Float32Array.from(samples)).map(Math.abs))
    expect(peak([0.01, -0.02, 0.005])).toBeCloseTo(0.89, 4)
    expect(peak([0.5, -1])).toBeCloseTo(0.89, 4)
    expect(peak([0, 0])).toBe(0)
    expect(peak([0.0005, -0.0002])).toBeCloseTo(0.05, 4)
    const once = normalized(Float32Array.from([0.1, -0.2]))
    normalized(once).forEach((v, i) => expect(v).toBeCloseTo(once[i], 6))
  })
})

describe('WAV', () => {
  it('comes back as it was', async () => {
    const samples = Float32Array.from([0, 0.5, -0.5, 1, -1, 2])
    const back = decodeWav(await encodeWav(samples, 44100).arrayBuffer())
    expect(back.rate).toBe(44100)
    ;[0, 0.5, -0.5, 1, -1, 1].forEach((v, i) => expect(back.samples[i]).toBeCloseTo(v, 4))
    expect(() => decodeWav(new ArrayBuffer(100))).toThrow()
  })
  it('for a DAW starts at the zero of the song', () => {
    const track = placeInSong([{ samples: new Float32Array(400).fill(1), offset: 8.5, start: 10, end: 12 }], 100)
    expect(track.length).toBe(1200)
    expect([999, 1050, 1150].map((i) => track[i])).toEqual([0, 1, 1])
  })
  it('joins several takes, silent between them', () => {
    const sound = (level: number) => new Float32Array(1000).fill(level)
    const track = placeInSong(
      [{ samples: sound(0.5), offset: 0, start: 1, end: 3 }, { samples: sound(0.2), offset: 2, start: 3, end: 4 }, { samples: sound(0.5), offset: 0, start: 6, end: 7 }],
      100
    )
    expect(track.length).toBe(700)
    ;[0, 0.5, 0.2, 0, 0.5].forEach((v, i) => expect(track[[50, 200, 350, 500, 650][i]]).toBeCloseTo(v, 6))
  })
  it('does not show where a take was cut in two', () => {
    const samples = new Float32Array(1000).fill(0.5)
    const whole = placeInSong([{ samples, offset: 0, start: 1, end: 9 }], 1000 / 10)
    const halves = [{ samples, offset: 0, start: 1, end: 4 }, { samples, offset: 0, start: 4, end: 9 }]
    expect(placeInSong(halves, 100)).toEqual(whole)
    const long = new Float32Array(48000).map((_, i) => Math.sin(i / 20))
    const joined = placeInSong([{ samples: long, offset: 0, start: 0.1, end: 0.4 }, { samples: long, offset: 0, start: 0.4, end: 0.9 }], 48000)
    placeInSong([{ samples: long, offset: 0, start: 0.1, end: 0.9 }], 48000).forEach((v, i) => Math.abs(v - joined[i]) > 1e-6 && expect(joined[i]).toBe(v))
  })
  it('from elsewhere is used from its first to its last sound', () => {
    const track = new Float32Array(1000)
    track.fill(0.3, 400, 600)
    expect(heardIn(track, 100)).toEqual({ start: expect.closeTo(3.95, 6), end: expect.closeTo(6.05, 6) })
    expect(heardIn(track.fill(0.00001), 100)).toBeNull()
  })
})
