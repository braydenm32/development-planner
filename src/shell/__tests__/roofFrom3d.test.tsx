// Roofing the house from Design › Roofs with the 3D view showing stays in 3D, where a roof is
// easiest to judge (journey-37); from the plan it stays on the plan. The made-up garage house.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakePage, fakePages } from '../../__tests__/fakePage'
import { useRouter } from '../../nav/router'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { normalizePlan } from '../../plan/model'
import { addLevelAbove } from '../../plan/ops'
import { usePlan } from '../../plan/store'

vi.mock('../useSite', async original => ({
  ...(await original<typeof import('../useSite')>()),
  // The height figure needs a survey; everything else on the tab reads the plan alone.
  useLoaded: () => ({ plan: usePlan.getState().plan, survey: null, terrain: null, earth: null }),
}))
vi.mock('../../plan/keyNumbers', async original => ({ ...(await original<typeof import('../../plan/keyNumbers')>()), buildingHeight: () => 0 }))
const { RoofsTab } = await import('../tabs/DesignTabs')

const at = (view: 'plan' | '3d') => useRouter.setState({ route: { kind: 'app', area: 'design', tab: 'roofs', view }, focus: null })
const view = () => {
  const r = useRouter.getState().route
  return r.kind === 'app' ? r.view : null
}
const press = async (label: RegExp) => {
  const page = fakePage()
  await page.render(<RoofsTab />)
  const b = page.box.all().find(n => n.nodeName === 'BUTTON' && label.test(n.textContent))
  if (!b) throw new Error(`No button ${label}`)
  await b.click()
}

describe('roofing the house from its tab', () => {
  fakePages()
  beforeEach(() => {
    vi.stubGlobal('location', { hash: '' })
    vi.stubGlobal('history', { state: null, length: 1, pushState: () => {}, replaceState: () => {} })
    usePlan.getState().load(normalizePlan({ ...garageFloor(), name: 'Sample house', roofs: [] }))
    usePlan.getState().select(null)
  })

  it.each(['3d', 'plan'] as const)('stays in the %s view, with the roof picked', async v => {
    at(v)
    await press(/^Roof the whole house/)
    const { plan, selection } = usePlan.getState()
    expect(plan!.roofs.length).toBeGreaterThan(0)
    expect(selection).toEqual({ type: 'roof', id: plan!.roofs[0].id })
    expect(view()).toBe(v)
  })

  it('and so does roofing it again', async () => {
    at('3d')
    await press(/^Roof the whole house/)
    usePlan.getState().commit(p => addLevelAbove(p).plan)
    await press(/^Roof the whole house again/)
    expect(view()).toBe('3d')
    expect(usePlan.getState().selection?.type).toBe('roof')
  })
})
