import { describe, expect, it } from 'vitest'
import { barStartsAt } from './grid.ts'
import {
  addVersion,
  applyAnalysis,
  changeLine,
  chooseVersion,
  dropVersion,
  insertLines,
  joinWithNext,
  lineToScrap,
  moveLine,
  moveSectionStart,
  newLine,
  newSong,
  placeLine,
  removeLine,
  separate,
  setGrid,
  setOwn,
  settleLine,
  sharing,
  splitSection,
  useWordsOf,
} from './song.ts'
import type { Song } from './types.ts'

/** Parts at 0, 10, 20 and 30 of 40 s; the second one is a chorus with lines at 11 and 14. */
const plain = (): Song => {
  const song = applyAnalysis(newSong('x.mp3', 40), {
    beats: Array.from({ length: 80 }, (_, i) => i / 2),
    sections: [0, 10, 20, 30].map((start, i) => ({ start, label: 'ABAB'[i] })),
  })
  return insertLines(song, song.sections[1].id, 0, [newLine('oh river', 1), newLine('carry me', 4)])
}
const id = (song: Song, part: number) => song.sections[part].id
const line = (song: Song, part: number, n: number) => song.sections[part].lines[n].id
/** The chorus sung by parts 1 and 3. */
const plainSong = plain()
const shared = () => useWordsOf(plainSong, id(plainSong, 3), id(plainSong, 1))
const words = (song: Song, part: number) => song.sections[part].lines.map((l) => l.text)
const times = (song: Song, part: number) => song.sections[part].lines.map((l) => (l.at === null ? null : song.sections[part].start + l.at))
/** The rule everything else rests on. */
function inStep(song: Song) {
  for (const { shared } of song.sections) {
    if (!shared) continue
    const group = song.sections.filter((s) => s.shared === shared)
    expect(group.length).toBeGreaterThan(1)
    for (const s of group) expect(s.lines.map((l) => l.id)).toEqual(group[0].lines.map((l) => l.id))
  }
  return song
}

describe('words sung in several parts', () => {
  it('start with the same words and times', () => {
    const song = inStep(shared())
    expect(words(song, 3)).toEqual(['oh river', 'carry me'])
    expect(times(song, 3)).toEqual([31, 34])
    expect(sharing(song, id(song, 1))).toEqual([1, 3])
    expect(sharing(song, id(song, 0))).toEqual([])
  })
  it('change, come, move and go everywhere at once', () => {
    let song = shared()
    song = inStep(changeLine(song, id(song, 3), line(song, 3, 0), { text: 'oh mother river' }))
    expect(words(song, 1)[0]).toBe('oh mother river')
    song = inStep(insertLines(song, id(song, 1), 1, [newLine('slowly', 2)]))
    expect(times(song, 1)).toEqual([11, 12, 14])
    expect(times(song, 3)).toEqual([31, null, 34])
    song = inStep(moveLine(song, id(song, 3), line(song, 3, 2), -1))
    expect(words(song, 1)).toEqual(['oh mother river', 'carry me', 'slowly'])
    song = inStep(removeLine(song, id(song, 1), line(song, 1, 2)))
    expect(words(song, 3)).toEqual(['oh mother river', 'carry me'])
  })
  it('keep their own times', () => {
    let song = shared()
    song = placeLine(song, id(song, 3), line(song, 3, 0), 32.5)
    expect([times(song, 1)[0], times(song, 3)[0]]).toEqual([11, 32.5])
    for (const changed of [setGrid(song, barStartsAt(song.grid!, 11)), moveSectionStart(song, id(song, 3), 28)]) {
      expect([...times(inStep(changed), 1), ...times(changed, 3)]).toEqual([11, 14, 32.5, 34])
    }
  })
  it('leave out times past the end of a shorter part', () => {
    const cut = splitSection(plainSong, 33)!.song
    const song = useWordsOf(cut, id(cut, 3), id(cut, 1))
    expect(times(song, 3)).toEqual([31, null])
  })
  it('lose nothing the part had before', () => {
    const before = insertLines(plainSong, id(plainSong, 3), 0, [{ ...newLine('old words', 2), others: ['older words'] }])
    const song = useWordsOf(before, id(before, 3), id(before, 1))
    expect(song.scraps.map((s) => [s.text, s.at])).toEqual([['old words', 32], ['older words', 32]])
    // Going over to another part's words leaves the shared ones where they are sung.
    const verse = insertLines(shared(), id(plainSong, 0), 0, [newLine('verse', 1)])
    const moved = inStep(useWordsOf(verse, id(verse, 3), id(verse, 0)))
    expect([words(moved, 1), words(moved, 3), moved.scraps]).toEqual([['oh river', 'carry me'], ['verse'], []])
    expect(sharing(moved, id(moved, 1))).toEqual([])
  })
  it('can be shared by a third part', () => {
    const song = inStep(useWordsOf(shared(), id(plainSong, 0), id(plainSong, 3)))
    expect(sharing(song, id(song, 0))).toEqual([0, 1, 3])
  })
  it('come apart on demand, and when a part is cut or joined', () => {
    const song = shared()
    const alone = separate(song, id(song, 3))
    expect(alone.sections.map((s) => s.shared)).toEqual([null, null, null, null])
    expect([words(alone, 3), times(alone, 3)]).toEqual([words(song, 3), times(song, 3)])
    expect(line(alone, 3, 0)).not.toBe(line(alone, 1, 0))
    expect(words(changeLine(alone, id(alone, 3), line(alone, 3, 0), { text: 'new' }), 1)[0]).toBe('oh river')
    const cut = splitSection(song, 33)!.song
    expect([words(cut, 1), words(cut, 3), words(cut, 4)]).toEqual([['oh river', 'carry me'], ['oh river'], ['carry me']])
    const both = useWordsOf(song, id(song, 2), id(song, 1))
    const joined = inStep(joinWithNext(both, id(both, 1)))
    expect(words(joined, 1)).toEqual(['oh river', 'carry me', 'oh river', 'carry me'])
    expect(new Set(joined.sections[1].lines.map((l) => l.id)).size).toBe(4)
  })
})

describe('a line of its own in a shared part', () => {
  const own = () => {
    const song = setOwn(shared(), id(plainSong, 3), line(plainSong, 1, 1), true)
    return inStep(changeLine(song, id(song, 3), line(song, 3, 1), { text: 'carry us home' }))
  }
  it('changes alone, and is left alone', () => {
    let song = own()
    expect([words(song, 1)[1], words(song, 3)[1]]).toEqual(['carry me', 'carry us home'])
    song = changeLine(song, id(song, 1), line(song, 1, 1), { text: 'carry me over' })
    expect([words(song, 1)[1], words(song, 3)[1]]).toEqual(['carry me over', 'carry us home'])
  })
  it('keeps its words as a version when it goes back to the shared ones', () => {
    const song = setOwn(own(), id(plainSong, 3), line(plainSong, 1, 1), false)
    expect(words(song, 3)).toEqual(words(song, 1))
    expect(song.sections[1].lines[1].others).toEqual(['carry us home'])
  })
  it('may be empty: not sung here', () => {
    const empty = changeLine(own(), id(plainSong, 3), line(plainSong, 1, 1), { text: '' })
    expect(settleLine(empty, id(empty, 3), line(empty, 3, 1))).toBe(empty)
    expect(words(separate(empty, id(empty, 3)), 3)).toEqual(['oh river'])
  })
  it('leaves its words behind when the line is deleted elsewhere or set aside here', () => {
    const song = own()
    expect(removeLine(song, id(song, 1), line(song, 1, 1)).scraps).toMatchObject([{ text: 'carry us home', at: 34 }])
    const aside = inStep(lineToScrap(song, id(song, 3), line(song, 3, 1)))
    expect([words(aside, 1), words(aside, 3), aside.scraps.length]).toEqual([['oh river', 'carry me'], ['oh river', ''], 1])
  })
  it('gives the shared words, not its own, to another part', () => {
    const song = useWordsOf(own(), id(plainSong, 0), id(plainSong, 3))
    expect(words(inStep(song), 0)).toEqual(['oh river', 'carry me'])
  })
})

describe('versions of a line', () => {
  const at = [id(plainSong, 1), line(plainSong, 1, 0)] as const
  const written = (text: string, song = plainSong) => changeLine(addVersion(song, ...at), ...at, { text })
  const now = (song: Song) => { const l = song.sections[1].lines[0]; return [l.text, ...l.others] }
  it('can be chosen or dropped', () => {
    const three = written('oh sea', written('oh rain'))
    expect(now(three)).toEqual(['oh sea', 'oh river', 'oh rain'])
    expect(now(chooseVersion(three, ...at, 'oh rain'))).toEqual(['oh rain', 'oh river', 'oh sea'])
    expect(now(dropVersion(three, ...at, 'oh river'))).toEqual(['oh sea', 'oh rain'])
  })
  it('that were not written go away, and the line is as before', () => {
    expect(now(settleLine(addVersion(plainSong, ...at), ...at))).toEqual(['oh river'])
    expect(now(settleLine(written(''), ...at))).toEqual(['oh river'])
    expect(settleLine(plainSong, ...at)).toBe(plainSong)
  })
  it('are shared with the words, and all become scraps when set aside', () => {
    const song = written('oh sea', shared())
    expect(song.sections[3].lines[0]).toMatchObject({ text: 'oh sea', others: ['oh river'] })
    expect(lineToScrap(song, ...at).scraps.map((s) => s.text)).toEqual(['oh sea', 'oh river'])
  })
})
