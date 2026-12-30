// A page kept on its side in the PDF and turned to read (its own /Rotate): its words and line work
// turn with the picture pdf.js draws of it.

import { describe, expect, it, vi } from 'vitest'
import type { VectorPage } from '../../site/pdfVector'

vi.mock('../../site/pdfLoad', () => ({ pdfjs: () => Promise.reject(new Error('not needed')) }))
const { turnVector } = await import('../pdf')

const page: VectorPage = {
  width: 400,
  height: 300,
  texts: [{ str: 'LIVING', x: 100, y: 50, size: 8, angle: 90, width: 30 }],
  paths: [{ pts: [[0, 0], [400, 0], [400, 300]], closed: false, stroke: '#000000', fill: null, width: 1, dash: [], curved: false }],
  imageCover: 0,
}

describe('a page with its own turn', () => {
  it('is left as it is without one', () => {
    expect(turnVector(page, 0)).toBe(page)
    expect(turnVector(page, 360)).toBe(page)
  })

  it('turns a quarter clockwise, words kept on the wall they were by', () => {
    const t = turnVector(page, 90)
    expect([t.width, t.height]).toEqual([300, 400])
    // The bottom left corner goes to the top left, the bottom right to the bottom left.
    expect(t.paths[0].pts).toEqual([[0, 400], [0, 0], [300, 0]])
    // Writing that ran up the page reads across it.
    expect(t.texts[0]).toMatchObject({ x: 50, y: 300, angle: 0 })
  })

  it('comes back to where it was after four quarter turns, and the other turns are turns of it', () => {
    const quarter = (v: VectorPage) => turnVector(v, 90)
    const half = turnVector(page, 180)
    expect(half.paths).toEqual(quarter(quarter(page)).paths)
    expect(turnVector(page, 270).paths).toEqual(quarter(half).paths)
    expect(turnVector(page, -90)).toEqual(turnVector(page, 270))
    expect(quarter(turnVector(page, 270)).paths).toEqual(page.paths)
    expect([half.width, half.height]).toEqual([400, 300])
  })
})
