/**
 * Writes src/text/exceptions.txt: the words of the CMU Pronouncing Dictionary
 * that countByRule gets wrong. Run it again after changing the rule.
 */
import { writeFileSync } from 'node:fs'
import { dictionary } from 'cmu-pronouncing-dictionary'
import { countByRule } from '../src/text/rule.ts'

const byCount = new Map<number, string[]>()
let total = 0
let wrong = 0
for (const [word, sounds] of Object.entries(dictionary as Record<string, string>)) {
  // "read(2)" is a second way to say a word; the first is the usual one.
  if (!/^[a-z][a-z'-]*$|^'[a-z]+$/.test(word)) continue
  total++
  const count = (sounds.match(/\d/g) ?? []).length
  if (count === 0 || count === countByRule(word)) continue
  wrong++
  byCount.set(count, [...(byCount.get(count) ?? []), word])
}

const rows = [...byCount].sort(([a], [b]) => a - b).map(([count, words]) => `${count} ${words.sort().join(' ')}`)
writeFileSync(
  new URL('../src/text/exceptions.txt', import.meta.url),
  [
    '# From the CMU Pronouncing Dictionary, (c) 1993-2015 Carnegie Mellon University (BSD licence).',
    '# Written by scripts/make_exceptions.ts; not edited by hand.',
    ...rows,
    '',
  ].join('\n')
)
console.log(`${total} words, the rule is wrong for ${wrong} (${((100 * wrong) / total).toFixed(1)}%)`)
