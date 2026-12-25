/** How many syllables an English word looks like it has. Wrong for about one word in ten. */
export function countByRule(word: string): number {
  // A written accent says the vowel is sounded: café, blessèd.
  const sounded = word.toLowerCase().replace(/[éèêë]/g, 'ee')
  const plain = sounded.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  if (/[α-ω]/.test(plain)) return Math.max(1, (plain.match(/αι|ει|οι|υι|ου|αυ|ευ|ηυ|[αεηιουω]/g) ?? []).length)

  const letters = plain.replace(/[^a-z]/g, '')
  if (!letters) return 0
  const stem = letters
    .replace(/([^aeiouy])\1?es$/, (match, c) => (/[sxz]|[cg]/.test(c) || /(sh|ch)es$/.test(letters) ? match : `${c}s`))
    .replace(/([^aeiouytd])ed$/, '$1d')
    .replace(/([^aeiouyl])e$/, '$1')
    .replace(/([aeiouy])le$/, '$1l')
    .replace(/([^aeiouy])e(ly|less|ness|ful|ment|some)$/, '$1$2')
    .replace(/^y(?=[aeiou])/, '')
  let count = (stem.match(/[aeiouy]+/g) ?? []).length
  // Two vowels that are usually said apart.
  count += (stem.match(/ia(?!l$|n$)|io(?!n|us)|eo(?!u)|[aeou]ing|ua(?=[lt])|[aiu]ous|ism$/g) ?? []).length
  return Math.max(1, count)
}
