// Approvals › Checks' note under the plan names Earthworks as well as Design, since many of its
// pins (retaining walls, batters, fill) are fixed there (FL-20).

import { describe, expect, it } from 'vitest'
import { ALSO_EARTHWORKS, AREA_HINTS } from '../planHints'

describe('the read-only plan’s note', () => {
  it('says the ground and walls are changed in Earthworks, on Approvals', () => {
    expect(AREA_HINTS.approvals).toMatch(/house is changed in Design, the ground and its retaining walls in Earthworks/)
    expect(ALSO_EARTHWORKS.has('approvals')).toBe(true)
  })

  it('keeps to Design where only the house is read', () => {
    expect(AREA_HINTS.share).toMatch(/changed in Design\.$/)
    expect(ALSO_EARTHWORKS.has('share')).toBe(false)
  })
})
