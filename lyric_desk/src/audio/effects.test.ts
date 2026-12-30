import { describe, expect, it } from 'vitest'
import { DEFAULT_EFFECTS, echoTime, inSong, LIMITS, presetOf, PRESETS } from '../model/effects.ts'
import { matchChains } from './effects.ts'

describe('the effects of a take', () => {
  it('follow the tempo, unless set by hand or without one', () => {
    const { echo } = PRESETS['Side to side']
    expect(echoTime(echo, 120)).toBeCloseTo(0.375, 6)
    expect(echoTime(echo, 90)).toBeCloseTo(0.5, 6)
    expect(echoTime(echo, null)).toBe(echo.time)
    expect(echoTime({ ...echo, note: null, time: 0.11 }, 120)).toBe(0.11)
    expect(inSong(PRESETS['Side to side'], 120).echo).toMatchObject({ note: null, time: 0.375 })
  })
  it('are told by name, even read back from a file', () => {
    expect(presetOf(JSON.parse(JSON.stringify(PRESETS.Dub)))).toBe('Dub')
    expect(presetOf({ ...DEFAULT_EFFECTS, reverb: { ...DEFAULT_EFFECTS.reverb, decay: 2 } })).toBeNull()
  })
  it('stay within what the sliders can show', () => {
    for (const [name, { reverb, echo }] of Object.entries(PRESETS)) {
      const values = { ...reverb, time: echo.time, feedback: echo.feedback }
      for (const [key, [min, max]] of Object.entries(LIMITS)) {
        const value = values[key as keyof typeof LIMITS]
        expect(value >= min && value <= max, `${name}: ${key}`).toBe(true)
      }
    }
  })
})

describe('the chains', () => {
  it('stay with the settings they have', () => {
    expect(matchChains(['a', 'b'], ['b', 'a'])).toEqual([1, 0])
  })
  it('follow a take whose settings change, and leave the others alone', () => {
    expect(matchChains(['a', 'b'], ['a2', 'b'])).toEqual([0, 1])
  })
  it('are new where a shared one is still in use, or there are not enough', () => {
    expect(matchChains(['a'], ['a', 'a2'])).toEqual([0, -1])
    expect(matchChains(['a'], ['x', 'y'])).toEqual([0, -1])
  })
})
