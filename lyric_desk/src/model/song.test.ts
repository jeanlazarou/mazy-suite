import { describe, expect, it } from 'vitest'
import { barStartsAt, halfTempo } from './grid.ts'
import {
  addScrap,
  applyAnalysis,
  changeLine,
  insertLines,
  joinWithNext,
  lineAt,
  lineToScrap,
  moveSectionStart,
  newLine,
  newSong,
  placeLine,
  progressOf,
  scrapToLine,
  sectionEnd,
  setGrid,
  splitSection,
} from './song.ts'
import type { Song } from './types.ts'

const beats = Array.from({ length: 80 }, (_, i) => i / 2)
/** 40 s at 120 BPM: a bar every 2 s, parts at 0, 10 and 24. */
const heard = {
  beats,
  sections: [
    { start: 0, label: 'A' },
    { start: 10.3, label: 'B' },
    { start: 23.8, label: 'A' },
  ],
}
const mapped = () => applyAnalysis(newSong('Paper Boats.mp3', 40), heard)
const starts = (song: Song) => song.sections.map((s) => s.start)
/** Every line's moment in the song, by its words. */
const moments = (song: Song) =>
  Object.fromEntries(song.sections.flatMap((s) => s.lines.map((l) => [l.text, l.at === null ? null : s.start + l.at])))

function withLines(song: Song, index: number, lines: [string, number | null][]) {
  const { id, start } = song.sections[index]
  return insertLines(song, id, 0, lines.map(([text, time]) => newLine(text, time === null ? null : time - start)))
}

describe('the map from the analysis', () => {
  it('pulls parts to the bars and covers the whole song', () => {
    const song = mapped()
    expect(starts(song)).toEqual([0, 10, 24])
    expect(song.sections.map((s) => s.letter)).toEqual(['A', 'B', 'A'])
    expect(sectionEnd(song, 2)).toBe(40)
  })
  it('keeps words written before it was ready, at their moment', () => {
    const early = withLines(newSong('x.mp3', 40), 0, [['first', null], ['late', 26]])
    const song = applyAnalysis(early, heard)
    expect(song.sections.map((s) => s.lines.map((l) => l.text))).toEqual([['first'], [], ['late']])
    expect(moments(song).late).toBe(26)
  })
  it('leaves parts already cut by hand', () => {
    const cut = splitSection(newSong('x.mp3', 40), 7)!.song
    expect(starts(applyAnalysis(cut, heard))).toEqual([0, 7].map((t) => (t === 7 ? 6 : t)))
  })
  it('copes with a song where nothing is heard', () => {
    const song = applyAnalysis(newSong('x.mp3', 40), { beats: [], sections: [] })
    expect(starts(song)).toEqual([0])
    expect(song.grid?.beats).toEqual([])
  })
})

describe('correcting the map', () => {
  it('pulls the parts again from where they were heard, not from the wrong bars', () => {
    const song = setGrid(mapped(), barStartsAt(mapped().grid!, 11))
    expect(starts(song)).toEqual([0, 11, 23])
    expect(starts(setGrid(song, mapped().grid!))).toEqual([0, 10, 24])
  })
  it('never moves words in the song', () => {
    const song = withLines(mapped(), 1, [['one', 12.5], ['two', 15]])
    const id = song.sections[1].id
    for (const changed of [
      setGrid(song, barStartsAt(song.grid!, 11)),
      setGrid(song, halfTempo(song.grid!)),
      moveSectionStart(song, id, 6),
      splitSection(song, 14)!.song,
      joinWithNext(song, song.sections[0].id),
      joinWithNext(song, id),
    ]) {
      expect(moments(changed)).toEqual({ one: 12.5, two: 15 })
    }
  })
  it('keeps edges in order, on a bar unless asked otherwise', () => {
    const song = mapped()
    const id = song.sections[1].id
    expect(starts(moveSectionStart(song, id, 12.7))[1]).toBe(12)
    expect(starts(moveSectionStart(song, id, 12.7, true))[1]).toBe(12.7)
    expect(starts(moveSectionStart(song, id, 99))[1]).toBeLessThan(24)
    expect(starts(moveSectionStart(song, id, -5))[1]).toBeGreaterThan(0)
    expect(moveSectionStart(song, song.sections[0].id, 5)).toBe(song)
  })
  it('cuts lines between the two parts by where they start', () => {
    const song = withLines(mapped(), 1, [['a', 11], ['b', null], ['c', 18], ['d', null]])
    const cut = splitSection(song, 16)!
    expect(cut.song.sections.map((s) => s.lines.map((l) => l.text))).toEqual([[], ['a', 'b'], ['c', 'd'], []])
    expect(splitSection(song, 10.2)).toBeNull()
  })
})

describe('scraps and lines', () => {
  it('puts a pinned scrap among the lines by its moment', () => {
    const song = addScrap(withLines(mapped(), 1, [['early', 11], ['late', 20]]), 'left hand', 15)
    const made = scrapToLine(song, song.scraps[0].id, song.sections[1].id)!
    expect(made.song.sections[1].lines.map((l) => l.text)).toEqual(['early', 'left hand', 'late'])
    expect(moments(made.song)['left hand']).toBe(15)
    expect(made.song.scraps).toEqual([])
  })
  it('gives no moment to a scrap used in another part, or a loose one', () => {
    for (const at of [30, null]) {
      const song = addScrap(mapped(), 'left hand', at)
      expect(scrapToLine(song, song.scraps[0].id, song.sections[1].id)!.line.at).toBeNull()
    }
  })
  it('sets a line aside with its words and its moment', () => {
    const song = withLines(mapped(), 1, [['one', 12.5]])
    const aside = lineToScrap(song, song.sections[1].id, song.sections[1].lines[0].id)
    expect(aside.sections[1].lines).toEqual([])
    expect(aside.scraps).toMatchObject([{ text: 'one', at: 12.5 }])
  })
  it('holds a placed line inside its part', () => {
    const song = withLines(mapped(), 1, [['one', null]])
    const { id, lines } = song.sections[1]
    expect(moments(placeLine(song, id, lines[0].id, 3)).one).toBe(10)
    expect(moments(placeLine(song, id, lines[0].id, 39)).one).toBe(24)
  })
  it('knows the line being sung', () => {
    const { sections } = withLines(mapped(), 1, [['one', 11], ['two', 14], ['loose', null]])
    expect([10.5, 11, 13.9, 20].map((t) => lineAt(sections[1], t)?.text)).toEqual([undefined, 'one', 'one', 'two'])
  })
})

it('works out how far each part has got', () => {
  let song = addScrap(withLines(mapped(), 0, [['words', null]]), 'caught', 12)
  expect([0, 1, 2].map((i) => progressOf(song, i))).toEqual(['words', 'scraps', 'empty'])
  song = changeLine(song, song.sections[0].id, song.sections[0].lines[0].id, { text: ' ' })
  expect(progressOf(song, 0)).toBe('empty')
})
