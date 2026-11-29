// Cut and fill in a section read apart without colour (AP-09): − marks on cut, + on fill.

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { svgPainter } from '../svgPainter'

const square: [number, number][] = [
  [0, 0],
  [40, 0],
  [40, 20],
  [0, 20],
]

const draw = (styles: string[]) => {
  const p = svgPainter(true)
  for (const s of styles) p.shape(square, s as Parameters<typeof p.shape>[1])
  return renderToStaticMarkup(<svg>{p.els}</svg>)
}

describe('cut and fill in a section', () => {
  it('lays − marks over cut and + marks over fill, from patterns of its own', () => {
    const html = draw(['cut', 'fill'])
    const id = html.match(/<pattern id="(sec-marks-\d+)-cut"/)?.[1]
    expect(id).toBeTruthy()
    // One stroke for −, two for +.
    expect(html).toMatch(new RegExp(`<pattern id="${id}-cut"[^>]*><path class="sec-mark-cut" d="M[\\d.]+ [\\d.]+H[\\d.]+"`))
    expect(html).toMatch(new RegExp(`<pattern id="${id}-fill"[^>]*><path class="sec-mark-fill" d="M[\\d.]+ [\\d.]+H[\\d.]+M[\\d.]+ [\\d.]+V[\\d.]+"`))
    expect(html).toContain(`fill="url(#${id}-cut)"`)
    expect(html).toContain(`fill="url(#${id}-fill)"`)
    expect(html.match(/<defs>/g)).toHaveLength(1)
  })

  it('gives each drawing its own ids, and none to a drawing without cut or fill', () => {
    const a = draw(['cut']).match(/id="(sec-marks-\d+)-cut"/)?.[1]
    const b = draw(['cut']).match(/id="(sec-marks-\d+)-cut"/)?.[1]
    expect(a).not.toBe(b)
    expect(draw(['earth', 'slab'])).not.toContain('sec-marks')
  })
})
