import { describe, expect, it } from 'vitest'
import { parseLyricsDocument } from '../../../lyrics_book/src/parser/parse.ts'
// @ts-expect-error player_editor is plain JavaScript
import { parseLyrics } from '../../../player_editor/src/srt_parser.js'
import { applyAnalysis, changeLine, insertLines, newLine, newSong, setOwn, useWordsOf } from '../model/song.ts'
import type { Song } from '../model/types.ts'
import { entryOf, entryProblems, stanzasOf } from './entry.ts'
import { draftOf, srtName } from './srt.ts'

/** Parts at 0, 10, 20 and 30 of 40 s: a verse, a chorus, nothing, and the chorus again. */
function sung(verse: [string, number | null][] = [['Paper boats on the river', 1], ['nobody at the oars', 4]], more: Partial<Song> = {}): Song {
  let song: Song = {
    ...applyAnalysis(newSong('Paper Boats.mp3', 40), {
      beats: Array.from({ length: 80 }, (_, i) => i / 2),
      sections: [0, 10, 20, 30].map((start, i) => ({ start, label: 'ABCB'[i] })),
    }),
    date: '2026-12-25',
    authors: 'Alex Rowe, Sam Hill',
    ...more,
  }
  const lines = (part: number, all: [string, number | null][]) => {
    song = insertLines(song, song.sections[part].id, 0, all.map(([text, at]) => newLine(text, at)))
  }
  lines(0, verse)
  lines(1, [['Carry me', 0.5], ['carry me over', 3]])
  return useWordsOf(song, song.sections[3].id, song.sections[1].id)
}
function differing() {
  const song = sung()
  const [, , , { id, lines }] = song.sections
  return changeLine(setOwn(song, id, lines[1].id, true), id, lines[1].id, { text: 'carry us home' })
}

describe('the entry for lyrics.md', () => {
  it('has the words once, and what a later chorus sings differently', () => {
    const song = { ...differing(), link: 'https://example.com/music/1', original: 'Rowing Song' }
    expect(entryOf(song)).toBe(`## Paper Boats (2026-12-25) by Alex Rowe, Sam Hill
https://example.com/music/1
Original Rowing Song

Paper boats on the river
nobody at the oars

Carry me
carry me over

carry us home
`)
    expect(entryProblems(song)).toEqual([])
  })
  it('is read by lyrics_book as it was meant', () => {
    for (const title of ['Paper Boats', 'Paper Boats*', 'Betrayed by Eyes', 'Hardest Part (first version)', '10 "Seconds" #2']) {
      const song = sung([['It is #1, she said', 1], ['_softly_', 2], ['Original sin', 3]], { title, original: 'by the Sea' })
      expect(entryProblems(song), title).toEqual([])
      const { songs, anomalies } = parseLyricsDocument(`# Album\n\n${entryOf(song)}\n${entryOf({ ...song, title: 'Next' })}`)
      expect(anomalies).toEqual([])
      expect(songs[0]).toMatchObject({ authors: ['Alex Rowe', 'Sam Hill'], originalTitle: 'by the Sea', dates: [{ year: 2026, month: 12, day: 25 }] })
      expect(songs[0].stanzas.map((s) => s.lines.map((l) => l.text))).toEqual(stanzasOf(song))
    }
  })
  it('says what would be read wrong', () => {
    const problem = (verse: string, more: Partial<Song> = {}) => entryProblems(sung([[verse, 1]], more)).join(' ')
    expect(problem('Original sin of the river')).toContain('“Original sin of the river” would not be read as words')
    expect(problem('# one')).toContain('“# one”')
    expect(problem('=======')).toContain('“=======”')
    expect(problem('x', { authors: ' ' })).toBe('There are no authors.')
    expect(problem('x', { date: '' })).toBe('There is no date.')
    expect(problem('x', { link: 'my page' })).toContain('The link is not one')
    expect(problem('x', { title: '' })).toContain('title')
    expect(entryProblems({ ...newSong('x.mp3', 9), authors: 'A' })).toEqual(['There are no lines yet.'])
  })
})

describe('the draft SRT', () => {
  const read = (srt: string) => {
    const { lyricsData, anomalies } = parseLyrics('x', srt)
    const { countId, countFrom, countTo, invalid, warning } = anomalies
    expect({ countId, countFrom, countTo, invalid, warning }).toEqual({ countId: 0, countFrom: 0, countTo: 0, invalid: false, warning: false })
    return lyricsData
  }
  it('has every line in song order, the chorus twice', () => {
    const { srt, count, untimed, together } = draftOf(differing(), {})
    expect(srt.split('\n').slice(0, 8)).toEqual([
      '1', '00:00:01,000 --> 00:00:03,470', 'Paper boats on the river', '',
      '2', '00:00:04,000 --> 00:00:06,260', 'nobody at the oars', '',
    ])
    expect(read(srt).lyrics).toEqual(['Paper boats on the river', 'nobody at the oars', 'Carry me', 'carry me over', 'Carry me', 'carry us home'])
    expect([count, untimed, together]).toEqual([6, [], []])
  })
  it('stops a line before the next one', () => {
    const { srt } = draftOf(sung([['a very long line of words to sing', 1], ['next', 1.8]]), {})
    expect(srt).toContain('00:00:01,000 --> 00:00:01,750')
  })
  it('leaves lines without a time out, and says which', () => {
    const { srt, untimed } = draftOf(sung([['one', 1], ['two', null], ['  ', 3]]), {})
    expect(untimed.map((l) => l.text)).toEqual(['two'])
    expect(read(srt).lyrics).not.toContain('two')
  })
  it('stays valid when lines start together or at the very end', () => {
    const song = sung([['one', 2], ['two', 2], ['three', 2.03]])
    const late = insertLines(song, song.sections[3].id, 2, [newLine('last', 10)])
    const { srt, together } = draftOf(late, {})
    expect(read(srt).lyrics.slice(0, 3)).toEqual(['one', 'two', 'three'])
    expect(together.map((l) => l.text)).toEqual(['two', 'three'])
  })
  it('is empty for a song without words, and named as the player expects', () => {
    expect(draftOf(newSong('x.mp3', 9), {})).toMatchObject({ srt: '', count: 0 })
    expect(['Paper Boats*', 'Who / What?', ' '].map(srtName)).toEqual(['Paper Boats.srt', 'Who   What.srt', 'song.srt'])
  })
  it('writes hours and thousandths', () => {
    const song = newSong('x.mp3', 4000)
    expect(draftOf(insertLines(song, song.sections[0].id, 0, [newLine('far', 3661.0504)]), {}).srt).toContain('01:01:01,050 -->')
  })
})
