import { barAndBeat } from '../model/grid.ts'
import type { Grid } from '../model/types.ts'

export function clock(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

/** "12.3" for the third beat of bar 12, or the time where there are no bars. */
export function moment(grid: Grid | null, time: number) {
  const place = grid && barAndBeat(grid, time)
  return place ? `${place.bar}.${place.beat}` : clock(time)
}

/** One colour per section letter. */
export const hueOf = (letter: string) => `var(--part-${letter ? (letter.charCodeAt(0) - 65) % 8 : 0})`

const days = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
export function ago(time: number) {
  const since = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(time).setHours(0, 0, 0, 0)) / 86_400_000)
  if (since > 30) return new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
  return days.format(-since, 'day')
}
