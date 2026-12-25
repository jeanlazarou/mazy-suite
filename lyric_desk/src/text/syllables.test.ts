import { dictionary } from 'cmu-pronouncing-dictionary'
import { describe, expect, it } from 'vitest'
import { countLine, countWord, countWords } from './syllables.ts'

describe('syllables', () => {
  it('agree with the pronouncing dictionary', () => {
    const words = Object.entries(dictionary as Record<string, string>).filter(([word]) => /^[a-z]([a-z']*[a-z])?$/.test(word))
    const wrong = words.filter(([word, sounds]) => {
      const count = (sounds.match(/\d/g) ?? []).length
      return count > 0 && countWord(word) !== count
    })
    expect(words.length).toBeGreaterThan(100_000)
    expect(wrong.map(([word]) => word)).toEqual([])
  })
  it('count a line, whatever the punctuation', () => {
    expect(countLine('She counts us in without a word,')).toBe(8)
    expect(countLine('“Don’t — you — wander”… (oh no!)')).toBe(6)
    expect(countLine('  ')).toBe(0)
  })
  it('count hyphens by part and numbers as said', () => {
    expect(countWord('fi-re')).toBe(2)
    expect(countWord('half-forgotten')).toBe(4)
    expect([7, 60, 13, 101, 1984, 2015].map((n) => countWord(String(n)))).toEqual([2, 2, 2, 4, 5, 5])
  })
  it('guess words no dictionary has', () => {
    expect(['bouzoukified', 'καλημέρα', 'agapi', 'café'].map((w) => countWord(w))).toEqual([4, 4, 3, 2])
  })
  it('follow a correction, whatever the capitals', () => {
    expect(countLine('Fire, fire', { fire: 1 })).toBe(2)
    expect(countWord('constructor')).toBe(3)
  })
  it('say which word each count belongs to', () => {
    expect(countWords('Hey, you!')).toEqual([
      { text: 'Hey,', key: 'hey', count: 1 },
      { text: 'you!', key: 'you', count: 1 },
    ])
  })
})
