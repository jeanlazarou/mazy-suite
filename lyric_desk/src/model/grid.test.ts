import { describe, expect, it } from 'vitest'
import {
  barAndBeat,
  barStartsAt,
  barStartsFrom,
  barTimes,
  completeBeats,
  doubleTempo,
  halfTempo,
  nearestIndex,
  steadyGrid,
  tempoOf,
} from './grid.ts'
import type { Grid } from './types.ts'

const range = (from: number, to: number, step = 1) =>
  Array.from({ length: Math.round((to - from) / step) }, (_, i) => from + i * step)
const grid = (beats: number[], anchors: number[] = []): Grid => ({ beats, beatsPerBar: 4, anchors })

describe('completing the beats heard', () => {
  it('fills a break and reaches both ends of the song', () => {
    const heard = [...range(4, 8), ...range(12, 16)]
    expect(completeBeats(heard, 20)).toEqual(range(0, 20))
  })
  it('makes nothing up from a single beat', () => {
    expect(completeBeats([3], 20)).toEqual([])
  })
})

describe('bars', () => {
  it('start on the first beat until told otherwise', () => {
    expect(barTimes(grid(range(0, 10)))).toEqual([0, 4, 8])
  })
  it('follow a corrected first beat in both directions', () => {
    expect(barTimes(barStartsAt(grid(range(0, 12)), 6.2))).toEqual([2, 6, 10])
  })
  it('can change from one moment on only', () => {
    const before = barStartsAt(grid(range(0, 16)), 0)
    expect(barTimes(barStartsFrom(before, 6))).toEqual([0, 4, 6, 10, 14])
  })
  it('replaces later corrections when made again earlier', () => {
    const twice = barStartsFrom(barStartsFrom(grid(range(0, 12)), 9), 5)
    expect(twice.anchors).toEqual([0, 5])
  })
  it('are counted from 1, with a pickup in bar 0', () => {
    const song = barStartsAt(grid(range(0, 12)), 2)
    expect(barAndBeat(song, 1.5)).toEqual({ bar: 0, beat: 4 })
    expect(barAndBeat(song, 2)).toEqual({ bar: 1, beat: 1 })
    expect(barAndBeat(song, 7.9)).toEqual({ bar: 2, beat: 2 })
    expect(barAndBeat(grid([]), 1)).toBeNull()
  })
})

describe('tempo', () => {
  it('halves on the beats bars start on', () => {
    const half = halfTempo(barStartsAt(grid(range(0, 16)), 5))
    expect(half.beats).toEqual([1, 3, 5, 7, 9, 11, 13, 15])
    expect(barTimes(half)).toContain(5)
  })
  it('doubles, and halving brings it back', () => {
    const start = barStartsAt(grid(range(0, 8)), 0)
    const double = doubleTempo(start)
    expect(double.beats.slice(0, 4)).toEqual([0, 0.5, 1, 1.5])
    expect(halfTempo(double).beats).toEqual(start.beats)
  })
  it('can be set by hand, with a bar at the given moment', () => {
    const steady = steadyGrid(120, 1.25, 4, 4)
    expect(steady.beats[0]).toBeCloseTo(0.25)
    expect(barTimes(steady)[0]).toBeCloseTo(1.25)
    expect(tempoOf(steady)).toBeCloseTo(120)
  })
})

it('reads the tempo right from beats on a coarse raster', () => {
  const heard = range(0, 60, 0.5).map((t) => Math.round(t / 0.0232) * 0.0232)
  expect(tempoOf(grid(heard))).toBeCloseTo(120, 0)
})

it('finds the nearest of a list', () => {
  expect([-1, 0.4, 0.6, 1.5, 9].map((t) => nearestIndex([0, 1, 2], t))).toEqual([0, 0, 1, 1, 2])
  expect(nearestIndex([], 1)).toBe(-1)
})
