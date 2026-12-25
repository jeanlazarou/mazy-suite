import exceptions from './exceptions.txt?raw'
import { countByRule } from './rule.ts'

/**
 * Words of the CMU Pronouncing Dictionary that the rule counts wrong, written
 * by `pnpm syllables`: a count, then every word with that count.
 */
const known = new Map<string, number>()
for (const row of exceptions.split('\n')) {
  if (!row || row.startsWith('#')) continue
  const [count, ...words] = row.split(' ')
  for (const word of words) known.set(word, Number(count))
}

/** Counts corrected by hand, by word. */
export type Corrections = Record<string, number>

export interface WordCount {
  /** As written. */
  text: string
  /** What a correction is remembered under. */
  key: string
  count: number
}

const NUMBER_WORDS = [2, 1, 1, 1, 1, 1, 1, 2, 1, 1, 1, 3, 1, 2, 2, 2, 2, 3, 2, 2]
const TENS = [0, 0, 2, 2, 2, 2, 2, 3, 2, 2]

function countNumber(n: number): number {
  if (n < 20) return NUMBER_WORDS[n]
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? NUMBER_WORDS[n % 10] : 0)
  // Years are said in pairs: nineteen eighty-four.
  if (n >= 1100 && n < 2000 && n % 100 >= 10) return countNumber(Math.floor(n / 100)) + countNumber(n % 100)
  if (n < 1000) return NUMBER_WORDS[Math.floor(n / 100)] + 2 + (n % 100 ? countNumber(n % 100) : 0)
  if (n < 1_000_000) return countNumber(Math.floor(n / 1000)) + 2 + (n % 1000 ? countNumber(n % 1000) : 0)
  return [...String(n)].reduce((sum, digit) => sum + NUMBER_WORDS[Number(digit)], 0)
}

export const wordKey = (word: string) =>
  word
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, '')

export function countWord(word: string, corrections: Corrections = {}): number {
  const key = wordKey(word)
  // Not `in`: a lyric may well say "constructor".
  if (Object.hasOwn(corrections, key)) return corrections[key]
  if (/^\d+$/.test(key)) return countNumber(Number(key))
  const found = known.get(key) ?? known.get(key.replace(/^'+|'+$/g, ''))
  if (found !== undefined) return found
  // well-worn, fi-re: each part on its own.
  if (/[-\u2010-\u2014/]/.test(key)) {
    return key.split(/[-\u2010-\u2014/]+/).reduce((sum, part) => sum + (part ? countWord(part, corrections) : 0), 0)
  }
  return countByRule(key)
}

export const countWords = (text: string, corrections: Corrections = {}): WordCount[] =>
  text
    .split(/\s+/)
    .map((word) => ({ text: word, key: wordKey(word), count: countWord(word, corrections) }))
    .filter(({ key }) => /[\p{L}\p{N}]/u.test(key))

export const countLine = (text: string, corrections: Corrections = {}) =>
  countWords(text, corrections).reduce((sum, word) => sum + word.count, 0)
