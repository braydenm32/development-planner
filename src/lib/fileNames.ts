// Letters in file names. Accented ones are kept (every current file system holds them); the plain
// letters are for the places that can't.

/** Latin letters that don't come apart into a plain letter and a mark. */
const PLAIN: Record<string, string> = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', đ: 'd', ð: 'd', ł: 'l', þ: 'th', ħ: 'h', ı: 'i' }

/** The same words in plain letters: "Müller’s café" is "Muller’s cafe". */
export const plainLetters = (s: string): string =>
  s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[ßæœøđðłþħı]/gi, c => {
      const low = c.toLowerCase()
      const plain = PLAIN[low] ?? c
      return c === low ? plain : plain[0].toUpperCase() + plain.slice(1)
    })
