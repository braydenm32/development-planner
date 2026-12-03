// While a retaining wall is dragged, its card (panels-13) reads the plan as it last rested, as the
// plan's words do: the profiles, section and earthworks change it works out keep the plan and wall
// they had, so a live card's memos work nothing out again on a pointer move. When the drag ends the
// card shows the plan as it is, just as one opened on that plan. The synthetic test block.

import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { earthOf, house, loadBlock } from '../../phone/__tests__/block'
import type { Plan, Wall } from '../../plan/model'
import { moveWall } from '../../plan/ops'
import { useHeld, useRested } from '../../plan/settled'
import { usePlan } from '../../plan/store'
import { setCalcMode, type CalcMode } from '../../speed/mode'
import { RetainingWallPanel } from '../RetainingWallPanel'

/** The plan and wall each piece of the card's working-out was given, in order. */
const seen = vi.hoisted(() => [] as { what: string; plan: unknown; wall: unknown }[])

vi.mock('../../plan/retaining', async importOriginal => {
  const real = await importOriginal<typeof import('../../plan/retaining')>()
  return {
    ...real,
    retainingProfile: (...a: Parameters<typeof real.retainingProfile>) => {
      seen.push({ what: 'profile', plan: a[1], wall: a[0] })
      return real.retainingProfile(...a)
    },
    retainingSection: (...a: Parameters<typeof real.retainingSection>) => {
      seen.push({ what: 'section', plan: a[1], wall: a[0] })
      return real.retainingSection(...a)
    },
  }
})
vi.mock('../../plan/wallChange', async importOriginal => {
  const real = await importOriginal<typeof import('../../plan/wallChange')>()
  return {
    ...real,
    wallChange: (...a: Parameters<typeof real.wallChange>) => {
      seen.push({ what: 'change', plan: a[0], wall: a[1] })
      return real.wallChange(...a)
    },
  }
})

const { survey, terrain } = loadBlock()
const RW = 'rw'
const start = house()
const startEarth = earthOf(start, survey, terrain)

/** The selected retaining wall's card, from the store as it is now (a render on the server reads the stores' first state). */
function card(earth = startEarth): string {
  Object.assign(usePlan.getInitialState(), usePlan.getState())
  Object.assign(useRested.getInitialState(), useRested.getState())
  Object.assign(useHeld.getInitialState(), useHeld.getState())
  const plan = usePlan.getState().plan!
  const wall = plan.walls.find(w => w.id === RW)!
  return renderToStaticMarkup(<RetainingWallPanel wall={wall} plan={plan} survey={survey} terrain={terrain} earth={earth} />)
}

function open(plan: Plan) {
  usePlan.getState().load(plan)
  usePlan.getState().select({ type: 'wall', id: RW })
}

/** Ten pointer moves of 60 mm each, away from the house: under the metre a drag carries before the numbers catch up mid-drag. */
function drag(onMove: () => void) {
  usePlan.getState().beginGesture()
  for (let i = 1; i <= 10; i++) {
    usePlan.getState().preview(p => moveWall(p, RW, [0, -0.06 * i], usePlan.getState().gestureStart!))
    onMove()
  }
}

const first = { plan: { ...usePlan.getInitialState() }, rested: { ...useRested.getInitialState() }, held: { ...useHeld.getInitialState() } }
afterAll(() => {
  Object.assign(usePlan.getInitialState(), first.plan)
  Object.assign(useRested.getInitialState(), first.rested)
  Object.assign(useHeld.getInitialState(), first.held)
  setCalcMode('pause')
})

beforeEach(() => {
  setCalcMode('pause')
  open(start)
  seen.length = 0
})

describe('a retaining wall’s card while the wall is dragged', () => {
  it('works out its profiles, section and earthworks change from one plan through the drag', () => {
    const before = card()
    const startPlan = usePlan.getState().plan!
    const startWall = startPlan.walls.find(w => w.id === RW)!
    seen.length = 0
    const shown: string[] = []
    const plans = new Set<unknown>()
    drag(() => {
      shown.push(card())
      for (const s of seen) plans.add(s.plan)
    })
    // The wall did move: the plan is ten steps on.
    const live = usePlan.getState().plan!.walls.find(w => w.id === RW)!
    expect(live.a[1]).toBeCloseTo(startWall.a[1] - 0.6, 9)
    // Every piece of the card's working-out, on every move, had the plan and wall the drag began
    // with: what a live card keys its memos on did not change, so it worked nothing out again.
    expect(seen.length).toBeGreaterThanOrEqual(40)
    expect(new Set(seen.map(s => s.what))).toEqual(new Set(['profile', 'section', 'change']))
    expect([...plans]).toEqual([startPlan])
    for (const s of seen.filter(x => x.what !== 'profile')) expect(s.wall).toBe(startWall)
    // And its figures held still.
    for (const html of shown) expect(html).toBe(before)
  })

  it.each<CalcMode>(['pause', 'live', 'ask'])('shows the plan as it is once the drag ends (%s)', mode => {
    setCalcMode(mode)
    const before = card()
    drag(() => card())
    usePlan.getState().endGesture()
    const moved: Plan = usePlan.getState().plan!
    const earth = earthOf(moved, survey, terrain)
    seen.length = 0
    const after = card(earth)
    expect(new Set(seen.map(s => s.plan))).toEqual(new Set([moved]))
    expect(after).not.toBe(before)
    // The same card as one opened on the moved plan, with no drag at all.
    open(moved)
    expect(card(earth)).toBe(after)
  })

  it('a wall the drag itself made reads the plan as it is', () => {
    usePlan.getState().load({ ...start, walls: start.walls.filter(w => w.id !== RW) })
    usePlan.getState().beginGesture()
    const rw: Wall = start.walls.find(w => w.id === RW)!
    usePlan.getState().preview(p => ({ ...p, walls: [...p.walls, rw] }))
    usePlan.getState().select({ type: 'wall', id: RW })
    seen.length = 0
    const html = card()
    expect(new Set(seen.map(s => s.plan))).toEqual(new Set([usePlan.getState().plan]))
    expect(html).toContain('rw-panel')
  })
})
