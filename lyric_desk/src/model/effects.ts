/** The reverb and the echo of a take: ready-made ones, and what they come to in this song. Pure. */
import type { Effects } from './types.ts'

/** Echo times that follow the song, in beats. */
export const NOTES = {
  '1/2': 2,
  '1/4 dotted': 1.5,
  '1/4': 1,
  '1/8 dotted': 0.75,
  '1/4 triplet': 2 / 3,
  '1/8': 0.5,
  '1/8 triplet': 1 / 3,
  '1/16': 0.25,
} as const
export type Note = keyof typeof NOTES

/** What the sliders allow. The echo must die away, so it never gives back all of itself. */
export const LIMITS = {
  decay: [0.2, 6],
  preDelay: [0, 0.15],
  tone: [1000, 14000],
  lowCut: [80, 800],
  time: [0.04, 1.5],
  feedback: [0, 0.85],
} as const

const reverb = (level: number, decay: number, preDelay: number, tone: number, lowCut: number) => ({ level, decay, preDelay, tone, lowCut })
const echo = (level: number, note: Note | null, time: number, feedback: number, tone: number, width: number) => ({
  level, note, time, feedback, tone, width,
})
const NO_ECHO = echo(0, '1/4', 0.35, 0.35, 3500, 0)

/** The one there was before each take had its own. */
export const DEFAULT_EFFECTS: Effects = { reverb: reverb(0.3, 1.7, 0.02, 7000, 220), echo: NO_ECHO }
export const NO_EFFECTS: Effects = { reverb: { ...DEFAULT_EFFECTS.reverb, level: 0 }, echo: NO_ECHO }

export const PRESETS: Record<string, Effects> = {
  None: NO_EFFECTS,
  Studio: DEFAULT_EFFECTS,
  'Small room': { reverb: reverb(0.35, 0.5, 0.005, 8000, 200), echo: NO_ECHO },
  Plate: { reverb: reverb(0.35, 1.8, 0.03, 12000, 300), echo: NO_ECHO },
  Hall: { reverb: reverb(0.35, 3.5, 0.045, 5000, 250), echo: NO_ECHO },
  Slapback: { reverb: reverb(0.15, 0.6, 0.005, 7000, 220), echo: echo(0.4, null, 0.11, 0.1, 5000, 0) },
  'Echo in time': { reverb: reverb(0.2, 1.8, 0.03, 9000, 300), echo: echo(0.3, '1/4', 0.35, 0.35, 3500, 0) },
  'Side to side': { reverb: reverb(0.2, 1.8, 0.03, 9000, 300), echo: echo(0.35, '1/8 dotted', 0.35, 0.45, 4000, 1) },
  Dub: { reverb: reverb(0.25, 2.5, 0.02, 4000, 300), echo: echo(0.45, '1/4 dotted', 0.35, 0.7, 2000, 0.6) },
}

/** The same effects, not heard: only their levels change, so that they come back as they were. */
export const muted = ({ reverb, echo }: Effects): Effects => ({ reverb: { ...reverb, level: 0 }, echo: { ...echo, level: 0 } })

export const sameEffects = (a: Effects, b: Effects) =>
  (Object.keys(a.reverb) as (keyof Effects['reverb'])[]).every((k) => a.reverb[k] === b.reverb[k]) &&
  (Object.keys(a.echo) as (keyof Effects['echo'])[]).every((k) => a.echo[k] === b.echo[k])

export const presetOf = (effects: Effects) => Object.keys(PRESETS).find((name) => sameEffects(PRESETS[name], effects)) ?? null

/** Seconds from one echo to the next. Without a tempo, the time set by hand. */
export const echoTime = ({ note, time }: Effects['echo'], tempo: number | null) =>
  note !== null && tempo ? (NOTES[note] * 60) / tempo : time

/** Effects with the echo in seconds, whatever it was set in. */
export const inSong = ({ reverb, echo }: Effects, tempo: number | null): Effects => ({
  reverb,
  echo: { ...echo, note: null, time: echoTime(echo, tempo) },
})
