// The stormwater concept's words stay on the plan that shows, beside their path or arrow.

import { describe, expect, it } from 'vitest'
import { atLeastDown, besidePath, pastArrow, wrapWords } from '../labels'

const LABEL = 'Stormwater concept: to the low point of the block (east side)'

describe('the path’s label', () => {
  it('is one line to the right where there is room', () => {
    expect(besidePath(LABEL, [500, 200], 0, 1400)).toEqual({ lines: [LABEL], x: 510, y: 204, anchor: 'start' })
  })

  it('breaks into short lines rather than run off the edge, and loses no words', () => {
    const at = besidePath(LABEL, [1160, 200], 440, 1440)
    expect(at.anchor).toBe('start')
    expect(at.lines).toEqual(['Stormwater concept:', 'to the low point of', 'the block (east side)'])
  })

  it('goes to the left where the right has no room at all', () => {
    const at = besidePath(LABEL, [380, 200], 0, 390)
    expect(at).toMatchObject({ x: 370, anchor: 'end' })
    expect(at.lines.join(' ')).toBe(LABEL)
  })

  it('moves down the line clear of a phone’s buttons, while the line goes that far', () => {
    expect(atLeastDown([300, 400], [400, 0], [350, 200], 300)).toEqual([325, 300])
    expect(atLeastDown([300, 400], [400, 0], [350, 200], 100)).toEqual([350, 200])
    expect(atLeastDown([300, 250], [400, 0], [350, 125], 300)).toEqual([350, 125])
  })

  it('keeps every word when it wraps', () => {
    expect(wrapWords('to the low point', 6)).toEqual(['to the', 'low', 'point'])
  })
})

describe('the fall arrow’s words', () => {
  it('sit past its point', () => {
    expect(pastArrow('falls to the east', [100, 100], [200, 70], 0, 1000)).toMatchObject({ x: 207, anchor: 'start' })
    expect(pastArrow('falls to the west', [400, 100], [300, 100], 0, 1000)).toMatchObject({ x: 293, anchor: 'end' })
    expect(pastArrow('falls to the south', [100, 100], [100, 200], 0, 1000)).toMatchObject({ x: 100, y: 218, anchor: 'middle' })
  })

  it('stay on the plan, clear of the line, where its point is at the edge', () => {
    // Up to the right and off the edge: over the line, ending inside the edge.
    expect(pastArrow('falls to the east', [880, 340], [1030, 285], 440, 1024)).toMatchObject({ x: 1018, y: 273, anchor: 'end' })
  })
})
