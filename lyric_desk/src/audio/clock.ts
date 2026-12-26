/** Where playback is, worked out from the audio clock. Pure, so it is tested. */
import type { Loop } from '../model/types.ts'

export interface Run {
  /** Audio-clock time at which it started, and the song position it started from. */
  startedAt: number
  from: number
  /** `from` never lies past its end, but may come before it: the music leading in. */
  loop: Loop | null
}

export function positionAt(run: Run, clock: number): number {
  const position = run.from + Math.max(0, clock - run.startedAt)
  if (!run.loop || position < run.loop.end) return position
  return run.loop.start + ((position - run.loop.end) % (run.loop.end - run.loop.start))
}

export interface Stretch {
  /** Audio-clock time it is heard at. */
  at: number
  from: number
  to: number
  /** Starts by jumping back to the loop's start. */
  jumped: boolean
}

/** The unbroken stretches of song heard between two audio-clock times. */
export function stretchesBetween(run: Run, clockFrom: number, clockTo: number): Stretch[] {
  const stretches: Stretch[] = []
  let clock = Math.max(run.startedAt, clockFrom)
  if (!run.loop) {
    if (clock < clockTo) {
      const from = positionAt(run, clock)
      stretches.push({ at: clock, from, to: from + clockTo - clock, jumped: false })
    }
    return stretches
  }

  const { start, end } = run.loop
  const length = end - start
  const firstJump = run.startedAt + end - run.from
  // Counted in passes rather than from positions, where rounding could stall.
  let pass = clock < firstJump ? 0 : 1 + Math.floor((clock - firstJump) / length + 1e-9)
  while (clock < clockTo) {
    const passStart = pass === 0 ? run.startedAt : firstJump + (pass - 1) * length
    const passFrom = pass === 0 ? run.from : start
    const passEnd = firstJump + pass * length
    const until = Math.min(passEnd, clockTo)
    if (until > clock) {
      stretches.push({
        at: clock,
        from: passFrom + clock - passStart,
        to: passFrom + until - passStart,
        jumped: pass > 0 && Math.abs(clock - passStart) < 1e-6,
      })
    }
    clock = passEnd
    pass++
  }
  return stretches
}
