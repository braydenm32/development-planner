// A tab that opens on the other canvas says so, once, with the way back (SHELL-2); a tab with a
// view of its own (Share › 3D print) isn't a flip (SHELL-9).

import { describe, expect, it } from 'vitest'
import { tabRoute, type AppRoute } from '../../nav/route'
import { flipNote } from '../viewFlip'

const at = (area: AppRoute['area'], tab: string, view: AppRoute['view']): AppRoute => ({ kind: 'app', area, tab, view })

describe('a tab click that changes 2D or 3D', () => {
  it('says the tab opens on the plan, with Back to 3D', () => {
    const from = at('design', 'roofs', '3d')
    expect(flipNote(from, tabRoute(from, 'design', 'ground'))).toEqual({ text: 'Ground opens on the plan.', back: 'Back to 3D', view: '3d' })
    expect(flipNote(at('site', 'block', 'plan'), tabRoute(at('site', 'block', 'plan'), 'site', 'sun'))).toMatchObject({ text: 'Sun opens in 3D.', back: 'Back to the plan' })
  })
  it('says nothing when the view stays, for another area, or for the 3D print’s own preview', () => {
    const roofs = at('design', 'roofs', '3d')
    expect(flipNote(roofs, tabRoute(roofs, 'design', 'floors'))).toBeNull()
    expect(flipNote(roofs, tabRoute(roofs, 'site', 'map'))).toBeNull()
    const share = at('share', 'plans', '3d')
    expect(flipNote(share, tabRoute(share, 'share', '3d-print'))).toBeNull()
    expect(flipNote(roofs, roofs)).toBeNull()
  })
})
