/** Beats and bars: pure maths on beat times. */
import type { Grid } from './types.ts'

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[sorted.length >> 1]
}

/**
 * The usual time between beats. Beats heard sit on a raster of some 23 ms, so
 * the median alone may be 2% off; the average of the gaps near it is not.
 */
function usualGap(intervals: number[]) {
  const middle = median(intervals)
  const near = intervals.filter((gap) => Math.abs(gap - middle) < middle * 0.12)
  return near.reduce((sum, gap) => sum + gap, 0) / near.length
}

const gaps = (beats: number[]) => beats.slice(1).map((beat, i) => beat - beats[i])

/**
 * The beats heard, continued over the whole song: a quiet intro or a break has
 * bars too, though nothing marks them.
 */
export function completeBeats(heard: number[], duration: number): number[] {
  if (heard.length < 2) return []
  const intervals = gaps(heard)
  const usual = usualGap(intervals)

  const beats = [heard[0]]
  for (let i = 0; i < intervals.length; i++) {
    const missing = Math.round(intervals[i] / usual)
    for (let k = 1; k < missing; k++) beats.push(heard[i] + (intervals[i] * k) / missing)
    beats.push(heard[i + 1])
  }

  const opening = usualGap(intervals.slice(0, 16))
  const closing = usualGap(intervals.slice(-16))
  const before: number[] = []
  for (let t = heard[0] - opening; t >= 0; t -= opening) before.unshift(t)
  for (let t = heard[heard.length - 1] + closing; t < duration; t += closing) beats.push(t)
  return [...before, ...beats]
}

/** A perfectly regular grid with a bar starting at `anchor`. */
export function steadyGrid(bpm: number, anchor: number, duration: number, beatsPerBar: number): Grid {
  const period = 60 / bpm
  const beats: number[] = []
  for (let n = -Math.floor(anchor / period); anchor + n * period < duration; n++) beats.push(anchor + n * period)
  return { beats, beatsPerBar, anchors: [anchor] }
}

/** Index of the value nearest to `time` in a rising list; -1 when it is empty. */
export function nearestIndex(times: number[], time: number): number {
  if (!times.length) return -1
  let low = 0
  let high = times.length - 1
  while (low < high) {
    const middle = (low + high) >> 1
    if (times[middle] < time) low = middle + 1
    else high = middle
  }
  return low > 0 && time - times[low - 1] <= times[low] - time ? low - 1 : low
}

/** Each beat's place in its bar, 0 being the first. */
export function beatPlaces(grid: Grid): number[] {
  const { beats, beatsPerBar } = grid
  const anchors = [...new Set(grid.anchors.map((time) => nearestIndex(beats, time)))]
    .filter((i) => i >= 0)
    .sort((a, b) => a - b)
  if (!anchors.length) anchors.push(0)
  let next = 0
  return beats.map((_, i) => {
    while (next + 1 < anchors.length && anchors[next + 1] <= i) next++
    return (((i - anchors[next]) % beatsPerBar) + beatsPerBar) % beatsPerBar
  })
}

/** When each bar starts. */
export function barTimes(grid: Grid): number[] {
  const places = beatPlaces(grid)
  return grid.beats.filter((_, i) => places[i] === 0)
}

export function tempoOf(grid: Grid): number | null {
  return grid.beats.length > 1 ? 60 / usualGap(gaps(grid.beats)) : null
}

/** Half the beats, keeping the ones bars start on. */
export function halfTempo(grid: Grid): Grid {
  const places = beatPlaces(grid)
  const first = Math.max(0, places.indexOf(0))
  return {
    ...grid,
    beats: grid.beats.filter((_, i) => (i - first) % 2 === 0),
    anchors: grid.anchors.length ? grid.anchors : [grid.beats[first]],
  }
}

/** A beat between every two. */
export function doubleTempo(grid: Grid): Grid {
  const { beats } = grid
  const doubled = beats.flatMap((beat, i) => (i + 1 < beats.length ? [beat, (beat + beats[i + 1]) / 2] : [beat]))
  return { ...grid, beats: doubled, anchors: grid.anchors.length ? grid.anchors : beats.slice(0, 1) }
}

/** The beat nearest to `time` starts a bar, and all the others follow from it. */
export function barStartsAt(grid: Grid, time: number): Grid {
  const beat = grid.beats[nearestIndex(grid.beats, time)]
  return beat === undefined ? grid : { ...grid, anchors: [beat] }
}

/** The same, leaving the bars before it as they are: for a song that drops or adds beats. */
export function barStartsFrom(grid: Grid, time: number): Grid {
  const beat = grid.beats[nearestIndex(grid.beats, time)]
  if (beat === undefined) return grid
  const start = grid.anchors.length ? grid.anchors : grid.beats.slice(0, 1)
  return { ...grid, anchors: [...start.filter((t) => t < beat), beat] }
}

/** The nearest of `times`, or `time` itself when none is within `reach`. */
export function snapTo(times: number[], time: number, reach = Infinity): number {
  const near = times[nearestIndex(times, time)]
  return near !== undefined && Math.abs(near - time) <= reach ? near : time
}

/** Bar and beat at a moment, both from 1, as musicians count. Bar 0 is a pickup. */
export function barAndBeat(grid: Grid, time: number): { bar: number; beat: number } | null {
  const { beats } = grid
  if (!beats.length || time < beats[0] - 0.01) return null
  let index = nearestIndex(beats, time)
  if (beats[index] > time + 0.01) index--
  const places = beatPlaces(grid)
  let bar = 0
  for (let i = 0; i <= index; i++) if (places[i] === 0) bar++
  return { bar, beat: places[index] + 1 }
}
