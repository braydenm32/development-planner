// Scrolled lists keep their place: a list drawn afresh while in use (the estimate's groups, a tab's
// panel) comes back where it was; one opened again later starts at its top (./keptScroll.ts).

import { describe, expect, it } from 'vitest'
import { KEEP_MS, keptTop } from '../keptScroll'

describe('where a list comes back to', () => {
  it('is where it was, when it went only a moment ago or is still showing', () => {
    expect(keptTop({ top: 465, gone: 10_000 }, 10_000 + 300)).toBe(465)
    expect(keptTop({ top: 465, gone: 10_000 }, 10_000 + KEEP_MS)).toBe(465)
    expect(keptTop({ top: 120, gone: null }, 99_999)).toBe(120)
  })

  it('is its top when opened again later, at its top already, or never seen', () => {
    expect(keptTop({ top: 465, gone: 10_000 }, 10_000 + KEEP_MS + 1)).toBeNull()
    expect(keptTop({ top: 0, gone: 10_000 }, 10_100)).toBeNull()
    expect(keptTop(undefined, 0)).toBeNull()
  })
})
