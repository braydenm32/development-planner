// A stair's UP or DN and its note, kept off the walls (overlap-13, draw-17).

import { describe, expect, it } from 'vitest'
import { noteWidth, placeStairLabels, type LabelBox } from '../stairLabels'

/** A wall as a band on the screen: every box that reaches into it is blocked. */
const band = (x0: number, x1: number, y0 = -Infinity, y1 = Infinity) => (b: LabelBox) =>
  b.x + b.w / 2 > x0 && b.x - b.w / 2 < x1 && b.y + b.h / 2 > y0 && b.y - b.h / 2 < y1

describe('a stair’s mark and note on the plan', () => {
  it('are where they always were with nothing in the way: the mark off the first step, the note under it', () => {
    const p = placeStairLabels([100, 100], [0, 1], 8, '16R to First floor', () => false)
    expect(p.mark).toEqual([100, 108])
    expect(p.note).toEqual([100, 121])
  })

  it('slide the mark back along the stair until it is clear of a wall', () => {
    // A stair that starts at a wall 10 px thick (x 95 to 105) and runs to the right: back is to the left.
    const p = placeStairLabels([100, 100], [-1, 0], 8, null, band(95, 105))
    expect(p.mark[1]).toBe(100)
    // The mark is 18 px wide: its right edge is left of the wall.
    expect(p.mark[0] + 9).toBeLessThanOrEqual(95)
    expect(p.note).toBeNull()
  })

  it('put the note beside the mark when under and over it would cross the wall', () => {
    const note = '6R to Living level'
    const wall = band(95, 105)
    const p = placeStairLabels([100, 100], [-1, 0], 8, note, wall)
    expect(wall({ x: p.note![0], y: p.note![1], w: noteWidth(note), h: 12 })).toBe(false)
    // Beside the mark on the side away from the stair, on the mark's own line.
    expect(p.note![1]).toBe(p.mark[1])
    expect(p.note![0]).toBeLessThan(p.mark[0])
  })

  it('put the note over the mark when a wall runs under it', () => {
    const p = placeStairLabels([100, 100], [0, 1], 8, '16R to First floor', band(-Infinity, Infinity, 116, 126))
    expect(p.mark).toEqual([100, 108])
    expect(p.note).toEqual([100, 95])
  })

  it('leave them where they were when nowhere is clear', () => {
    const p = placeStairLabels([100, 100], [0, 1], 8, '16R', () => true)
    expect(p.mark).toEqual([100, 108])
    expect(p.note).toEqual([100, 121])
  })
})
