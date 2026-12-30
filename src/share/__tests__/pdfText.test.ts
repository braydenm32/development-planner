// What the PDFs can write: the fonts' whole WinAnsi set, and the nearest letter for the rest. Names
// typed with accents, a phone's curly quotes and fractions used to print as question marks.

import { describe, expect, it } from 'vitest'
import { PdfDocument, textWidth } from '../pdfWriter'

/** The words as the page holds them, read back in Windows-1252 (WinAnsi). */
function written(s: string, title = 't'): { words: string; pdf: string } {
  const doc = new PdfDocument(title)
  doc.addPage(100, 100).text(10, 10, s)
  const pdf = new TextDecoder('latin1').decode(doc.output())
  const raw = /\n\((.*)\) Tj/.exec(pdf)![1]
  const bytes: number[] = []
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] !== '\\') bytes.push(raw.charCodeAt(i))
    else if (/\d/.test(raw[i + 1])) {
      bytes.push(parseInt(raw.slice(i + 1, i + 4), 8))
      i += 3
    } else bytes.push(raw.charCodeAt(++i))
  }
  return { words: new TextDecoder('windows-1252').decode(new Uint8Array(bytes)), pdf }
}

describe('words in a PDF', () => {
  it.each(['Café', 'Größe, Señor, Åse, Çelik', '“Nook” and ‘den’', '1½ storeys, ¼ share, ¾ bath', '• point … €5 ± 3', 'Šárka’s rœm', 'FFL (ground) \\ back'])('keep %s as typed', s => {
    // Š, œ and the quotes are in the set; č and ř are not (below).
    expect(written(s).words).toBe(s)
  })

  it.each([
    ['−3 ≤ x', '-3 <= x'],
    ['Dvořák, Łódź', 'Dvorák, Lódz'],
    ['⅓ and 2⅔', '1/3 and 2 2/3'],
    ['Cafe\u0301', 'Café'],
    ['a\u202fb\u2011c', 'a b-c'],
    ['厨房 🏠', '?? ?'],
  ])('write %s as %s', (typed, prints) => {
    expect(written(typed).words).toBe(prints)
    expect(textWidth(typed, 3)).toBeCloseTo(textWidth(prints, 3), 9)
  })

  it('are measured with the fonts’ own widths', () => {
    expect(textWidth('é', 1000)).toBe(556)
    expect(textWidth('½', 1000)).toBe(834)
    expect(textWidth('“', 1000)).toBe(333)
    expect(textWidth('“', 1000, 'bold')).toBe(500)
  })

  it('and in the title, which a viewer shows in its window', () => {
    expect(written('x', 'Plain (house)').pdf).toContain('/Title (Plain \\(house\\))')
    expect(written('x', 'Café').pdf).toContain('/Title <FEFF00430061006600E9>')
  })
})
