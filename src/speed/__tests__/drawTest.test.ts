// The drawing test's sums and words (src/speed/drawTest.ts): the page side of it is run in a browser.

import { describe, expect, it } from 'vitest'
import { DRAW_LAYERS, drawTestLines, middle, rowOf } from '../drawTest'

describe('the drawing test', () => {
  it('takes the middle frame as the usual one, leaving out the first', () => {
    expect(middle([])).toBe(0)
    expect(middle([3, 1, 2])).toBe(2)
    expect(middle([4, 1, 2, 3])).toBe(2.5)
    // The first frame carries what was set up before it.
    expect(rowOf('A dot', [400, 280, 284, 283, 290])).toEqual({ label: 'A dot', ms: 284, worst: 290 })
    expect(rowOf('Two frames', [9, 8])).toEqual({ label: 'Two frames', ms: 9, worst: 9 })
  })

  it('goes in the speed report as lines of times, with nothing when it has not run', () => {
    expect(drawTestLines({ facts: [], rows: [] })).toEqual([])
    const lines = drawTestLines({ facts: ['Plan drawing: 100 × 50 px'], rows: [{ label: 'A dot moving in the plan drawing', ms: 283, worst: 310 }] })
    expect(lines).toEqual(['Drawing test (one frame, usual / slowest):', '  Plan drawing: 100 × 50 px', '  283 ms / 310 ms  A dot moving in the plan drawing'])
  })

  it('names each layer it hides once', () => {
    const names = DRAW_LAYERS.map(l => l.label)
    expect(new Set(names).size).toBe(names.length)
    expect(names).toContain('survey picture')
    expect(names).toContain('aerial photo')
  })
})
