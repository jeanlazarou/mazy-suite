import { describe, expect, it } from 'vitest'
import { positionAt, stretchesBetween, type Run } from './clock.ts'

const straight: Run = { startedAt: 100, from: 5, loop: null }
const looped: Run = { startedAt: 100, from: 11, loop: { start: 10, end: 14 } }

describe('the playing position', () => {
  it('waits for the start, then follows the clock', () => {
    expect([99, 100, 103].map((t) => positionAt(straight, t))).toEqual([5, 5, 8])
  })
  it('goes round the loop', () => {
    expect([100, 102.5, 103, 104, 107, 111.5].map((t) => positionAt(looped, t))).toEqual([11, 13.5, 10, 11, 10, 10.5])
  })
})

describe('a lead-in before the loop', () => {
  const led: Run = { startedAt: 100, from: 8, loop: { start: 10, end: 14 } }
  it('runs into it, then goes round', () => {
    expect([101, 103, 106, 109, 110].map((t) => positionAt(led, t))).toEqual([9, 11, 10, 13, 10])
    expect(stretchesBetween(led, 100, 107).map((s) => [s.from, s.to, s.jumped])).toEqual([[8, 14, false], [10, 11, true]])
  })
})

describe('stretches ahead', () => {
  it('cut at each jump back', () => {
    expect(stretchesBetween(looped, 102, 108)).toEqual([
      { at: 102, from: 13, to: 14, jumped: false },
      { at: 103, from: 10, to: 14, jumped: true },
      { at: 107, from: 10, to: 11, jumped: true },
    ])
  })
  it('do not start before playback', () => {
    expect(stretchesBetween(straight, 90, 101)).toEqual([{ at: 100, from: 5, to: 6, jumped: false }])
    expect(stretchesBetween(straight, 90, 95)).toEqual([])
  })
  it('hand over from one window to the next without a gap or a repeat, however long it runs', () => {
    const run: Run = { startedAt: 0.123, from: 10.7, loop: { start: 10.1, end: 10.1 + 1.0 / 3 + 1 } }
    let heard = 0
    let jumps = 0
    for (let i = 0; i < 5000; i++) {
      for (const s of stretchesBetween(run, 0.1 + i * 0.1, 0.1 + (i + 1) * 0.1)) {
        heard += s.to - s.from
        jumps += Number(s.jumped)
        expect(s.from).toBeCloseTo(positionAt(run, s.at + 1e-7), 4)
      }
    }
    expect(heard).toBeCloseTo(500.1 - 0.123, 5)
    expect(jumps).toBe(1 + Math.floor((heard - (run.loop!.end - run.from)) / (4 / 3)))
  })
})
