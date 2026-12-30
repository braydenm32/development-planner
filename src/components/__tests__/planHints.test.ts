// Review › Checks' note under the plan names Design › Ground as well as Design, since many of its
// pins (retaining walls, batters, fill) are fixed there (FL-20).

import { describe, expect, it } from 'vitest'
import { ALSO_EARTHWORKS, AREA_HINTS, areaHint } from '../planHints'

describe('the read-only plan’s note', () => {
  it('says the ground and walls are changed in Design › Ground, on Review', () => {
    expect(AREA_HINTS.review).toMatch(/house is changed in Design, the ground and its retaining walls in Design › Ground/)
    expect(ALSO_EARTHWORKS.has('review')).toBe(true)
  })

  it('speaks of pins on Checks only, the one tab that has them', () => {
    expect(areaHint('review', 'checks')).toBe(AREA_HINTS.review)
    expect(areaHint('review', 'basix')).toBe('The house is changed in Design, the ground and its retaining walls in Design › Ground.')
    expect(areaHint('review', 'stormwater')).toBe(areaHint('review', 'basix'))
    expect(areaHint('share', 'plans')).toBe(AREA_HINTS.share)
    expect(areaHint('design', 'plan')).toBeUndefined()
  })

  it('keeps to Design where only the house is read', () => {
    expect(AREA_HINTS.share).toMatch(/changed in Design\.$/)
    expect(ALSO_EARTHWORKS.has('share')).toBe(false)
  })

  it('calls the block surveyed only when it is (site-31)', () => {
    expect(areaHint('site', 'block')).toMatch(/This is the block as surveyed; the house is drawn in Design\./)
    expect(areaHint('site', 'block', false)).toMatch(/This is the block, with no survey yet; the house is drawn in Design\./)
    expect(areaHint('review', 'checks', false)).toBe(AREA_HINTS.review)
  })
})
