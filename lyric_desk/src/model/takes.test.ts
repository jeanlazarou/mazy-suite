import { describe, expect, it } from 'vitest'
import { applyAnalysis, insertLines, newLine, newSong, progressOf, setGrid, upgrade } from './song.ts'
import { DEFAULT_EFFECTS, PRESETS } from './effects.ts'
import { barStartsAt } from './grid.ts'
import { cutsOf, homeOf, nextNumber, partsOf, piecesOf, takesOf, voiceSegments, withCut, withinPart, wordsChanged, wordsUnder } from './takes.ts'
import type { Song, Take } from './types.ts'

const take = (number: number, start: number, end: number, more: Partial<Take> = {}): Take => ({
  id: `t${number}`,
  number,
  start: Math.max(0, start - 1.5),
  duration: end + 1.5 - Math.max(0, start - 1.5),
  range: { start, end },
  keep: null,
  keptAt: 0,
  cuts: [],
  effects: DEFAULT_EFFECTS,
  nudge: 0,
  measured: true,
  words: [],
  createdAt: number,
  deleted: false,
  ...more,
})
const kept = (number: number, start: number, end: number, keptAt = number) =>
  take(number, start, end, { keep: { start, end }, keptAt })
/** Parts at 0, 10 and 24 of 40 s, a bar every 2 s. */
const song = (...takes: Take[]): Song => ({
  ...applyAnalysis(newSong('x.mp3', 40), {
    beats: Array.from({ length: 80 }, (_, i) => i / 2),
    sections: [0, 10, 24].map((start, i) => ({ start, label: 'ABA'[i] })),
  }),
  takes,
})
const heard = (...takes: Take[]) => voiceSegments(takes).map((s) => [s.takeId, s.start, s.end])

describe('what is heard of the kept takes', () => {
  it('lets a line sung again replace it in the verse', () => {
    expect(heard(kept(1, 10, 24), kept(2, 14, 17))).toEqual([['t1', 10, 14], ['t2', 14, 17], ['t1', 17, 24]])
  })
  it('goes by when they were kept, not sung', () => {
    expect(heard(kept(1, 10, 24, 9), kept(2, 14, 17, 5))).toEqual([['t1', 10, 24]])
  })
  it('handles overlaps at either end, and three takes', () => {
    expect(heard(kept(1, 10, 20), kept(2, 5, 12), kept(3, 18, 22))).toEqual([['t2', 5, 12], ['t1', 12, 18], ['t3', 18, 22]])
  })
  it('leaves out takes not kept, or deleted', () => {
    expect(heard(take(1, 10, 24), { ...kept(2, 10, 24), deleted: true })).toEqual([])
  })
  it('never goes past the sound there is, nudged or not', () => {
    expect(heard({ ...kept(1, 0, 10), nudge: 0.2 })).toEqual([['t1', 0.2, 10]])
    expect(heard({ ...kept(1, 10, 20), keep: { start: 5, end: 39 } })).toEqual([['t1', 8.5, 21.5]])
  })
})

describe('a silenced stretch', () => {
  const cut = { start: 14, end: 15 }
  it('is not heard, and lets an older take through', () => {
    expect(heard({ ...kept(1, 10, 20), cuts: [cut] })).toEqual([['t1', 10, 14], ['t1', 15, 20]])
    expect(heard(kept(1, 12, 24), { ...kept(2, 10, 20), cuts: [cut] })).toEqual([
      ['t2', 10, 14], ['t1', 14, 15], ['t2', 15, 20], ['t1', 20, 24],
    ])
  })
  it('stays on the sound it was drawn on when the take is moved', () => {
    const nudged = { ...kept(1, 10, 20), nudge: 0.5 }
    const drawn = { ...nudged, cuts: withCut(nudged, cut) }
    expect(cutsOf(drawn)).toEqual([cut])
    expect(cutsOf({ ...drawn, nudge: 0.75 })).toEqual([{ start: 14.25, end: 15.25 }])
  })
  it('joins the ones it touches, in order', () => {
    const cuts = [{ start: 11, end: 12 }, cut]
    expect(withCut({ ...take(1, 10, 20), cuts }, { start: 17, end: 18 })).toEqual([...cuts, { start: 17, end: 18 }])
    expect(withCut({ ...take(1, 10, 20), cuts }, { start: 11.5, end: 14.5 })).toEqual([{ start: 11, end: 15 }])
  })
  it('may cover all of it', () => {
    expect(piecesOf({ ...take(1, 10, 20), cuts: [{ start: 9, end: 21 }] }, { start: 10, end: 20 })).toEqual([])
  })
})

describe('takes and parts', () => {
  it('belong to the part they cover most of', () => {
    const s = song(take(1, 9, 23), take(2, 22, 40))
    expect(s.takes.map((t) => homeOf(s, t))).toEqual([1, 2])
  })
  it('show in every part they were sung over, not where a word runs past the edge', () => {
    const s = song(take(1, 9.5, 24.5), take(2, 4, 40))
    expect(s.takes.map((t) => partsOf(s, t))).toEqual([[1], [0, 1, 2]])
    expect([0, 1, 2].map((i) => takesOf(s, i).map((t) => t.number))).toEqual([[2], [1, 2], [2]])
  })
  it('are seen from a part up to its edges, or a little over', () => {
    expect(withinPart(song(), 1, { start: 4, end: 40 })).toEqual({ start: 10, end: 24 })
    expect(withinPart(song(), 1, { start: 8.5, end: 20 })).toEqual({ start: 8.5, end: 20 })
  })
  it('make a part sung once kept, wherever they started', () => {
    const states = (s: Song) => [0, 1, 2].map((i) => progressOf(s, i))
    expect(states(song(take(1, 10, 24)))).toEqual(['empty', 'empty', 'empty'])
    expect(states(song(kept(1, 14, 16)))).toEqual(['empty', 'sung', 'empty'])
    expect(states(song(kept(1, 0, 40)))).toEqual(['sung', 'sung', 'sung'])
  })
  it('stay where they were sung when the map is corrected', () => {
    const s = song(kept(1, 10, 24))
    expect(setGrid(s, barStartsAt(s.grid!, 11)).takes).toEqual(s.takes)
  })
  it('never get a number twice', () => {
    expect(nextNumber([])).toBe(1)
    expect(nextNumber([take(4, 0, 5), take(2, 0, 5)])).toBe(5)
  })
})

describe('the words sung', () => {
  const s = song()
  const id = s.sections[1].id
  const verse = insertLines(s, id, 0, [newLine('one', 0), newLine('two', 4), newLine('three', 9)])
  it('are all the lines of a part, or those under a stretch', () => {
    expect(wordsUnder(verse, { start: 10, end: 24 })).toEqual(['one', 'two', 'three'])
    expect(wordsUnder(verse, { start: 13.8, end: 19 })).toEqual(['two'])
    expect(wordsUnder(verse, { start: 0, end: 10 })).toEqual([])
  })
  it('are compared with the words now', () => {
    const sung = take(1, 10, 24, { words: ['one', 'two', 'three'] })
    expect(wordsChanged(verse, sung)).toBe(false)
    expect(wordsChanged(insertLines(verse, id, 0, [newLine('zero')]), sung)).toBe(true)
  })
})

it('opens a song from before takes existed', () => {
  const { takes: _, date: _d, link: _l, original: _o, ...old } = song()
  const sections = old.sections.map(({ shared: _s, ...s }) => ({ ...s, lines: [{ id: 'a', text: 'one', at: 1 }] }))
  const now = upgrade({ ...old, format: 1, sections })
  expect(now).toMatchObject({ format: 5, takes: [], link: '', original: '' })
  expect(now.date).toMatch(/^\d{4}-\d\d-\d\d$/)
  expect(now.sections[0]).toMatchObject({ shared: null, lines: [{ id: 'a', text: 'one', at: 1, others: [], own: false }] })
})

it('opens takes from before they could be cut, or had their own effects', () => {
  const { cuts: _, effects: _e, ...old } = kept(1, 10, 24)
  expect(upgrade({ ...song(), format: 3, takes: [old] }).takes).toEqual([kept(1, 10, 24)])
  const { cuts, ...uncut } = { ...old, cuts: [{ start: 11, end: 12 }] }
  expect(upgrade({ ...song(), format: 4, takes: [{ ...uncut, cuts }] }, PRESETS.Hall).takes[0]).toMatchObject({ cuts, effects: PRESETS.Hall })
  expect(upgrade({ ...song(), takes: [{ ...kept(1, 10, 24), effects: PRESETS.Dub }] }, PRESETS.Hall).takes[0].effects).toEqual(PRESETS.Dub)
})
