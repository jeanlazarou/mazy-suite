/** Cuts a recording into takes, one for each time round the loop. Pure. */
import type { Loop } from '../model/types.ts'
import { stretchesBetween, type Run } from './clock.ts'

/** Sound kept on both sides of a pass: an early breath, a late last word. */
export const MARGIN_S = 1.5
/** A shorter pass is a slip, unless the loop itself is that short. */
export const MIN_PASS_S = 1

export interface Pass {
  range: Loop
  /** Audio-clock time the song reached the start of the range. */
  at: number
  /** Whether it went on to the loop's end. */
  whole: boolean
}

/** The passes between two audio-clock times. */
export function passesOf(run: Run, from: number, to: number): Pass[] {
  return stretchesBetween(run, from, to).map((s) => ({
    range: { start: s.from, end: s.to },
    at: s.at,
    whole: run.loop !== null && Math.abs(s.to - run.loop.end) < 1e-6,
  }))
}

export const worthKeeping = (pass: Pass, run: Run) => {
  const length = pass.range.end - pass.range.start
  const wholeLoop = run.loop !== null && Math.abs(length - (run.loop.end - run.loop.start)) < 1e-6
  return length >= MIN_PASS_S || wholeLoop
}

export interface Slice {
  /** Song time of the first sample. */
  start: number
  /** Audio-clock times to read from the microphone. */
  from: number
  to: number
}

/**
 * Where a pass is in the microphone's signal: what is sung to a moment of the
 * song arrives `delay` after the audio clock played it. `captured` is how far
 * the signal reaches.
 */
export function sliceOf(pass: Pass, delay: number, captured: number): Slice {
  const lead = Math.min(MARGIN_S, pass.range.start)
  const length = pass.range.end - pass.range.start
  return {
    start: pass.range.start - lead,
    from: pass.at + delay - lead,
    to: Math.min(captured, pass.at + length + delay + MARGIN_S),
  }
}
