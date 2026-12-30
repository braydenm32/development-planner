// One edit, undo or redo draws the plan once, in the next frame, and its figures (earthworks, checks,
// key numbers) follow together in one more drawing, never a figure of the new plan on the old ground.
// The app's own parts, on a stand-in worker that runs the real worker's code. Made-up block and house only.

import { act, Profiler, useEffect } from 'react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakePages } from '../../__tests__/fakePage'
import { useChecks } from '../../checks/useChecks'
import { house, loadBlock } from '../../phone/__tests__/block'
import { finishedGround, setEarthSite, useEarthAway } from '../../plan/earthAway'
import { translateSelection } from '../../plan/editing'
import type { Plan } from '../../plan/model'
import { retainingProfiles } from '../../plan/retaining'
import { useHeld, useSettledPlan } from '../../plan/settled'
import { usePlan } from '../../plan/store'
import { earthFrom, earthInputs, type Earth, type EarthInputs } from '../../plan/useEarthworks'
import { loadParts } from '../../shell/lazily'
import { useKeyNumbers } from '../../shell/useKeyNumbers'
import { useSiteSource, useSiteWarnings } from '../../site/sync'
import { useSunFacts } from '../../sun/useSun'
import { canvasPage, Editor, mount } from './planPage'

const { survey, terrain } = loadBlock()

type Handler = ((e: { data: unknown }) => void) | null
const scope = { onmessage: null as Handler, postMessage: (() => {}) as (m: unknown) => void }
class StandIn {
  onmessage: Handler = null
  constructor() {
    scope.postMessage = m => {
      const data = structuredClone(m)
      setTimeout(() => this.onmessage?.({ data }), 0)
    }
  }
  postMessage(m: unknown) {
    const data = structuredClone(m)
    setTimeout(() => scope.onmessage?.({ data }), 0)
  }
  terminate() {}
}

/** Each drawing: the plan drawn, and the plan and ground its figures are of. */
let seen: { plan: Plan; of: Plan; earth: Earth | null; held: number }[] = []
/** How often anything in the plan editor was drawn. */
let drawings = 0

/** The plan with its earthworks and figures round it, as the app has them. */
function Page() {
  const plan = usePlan(s => s.plan)!
  const of = useSettledPlan(plan)
  const earth = useEarthAway(terrain)
  useSiteSource(null, survey, terrain.grid, finishedGround(earth))
  return (
    <>
      <Profiler id="plan" onRender={() => drawings++}>
        <Editor earth={earth} />
      </Profiler>
      <Figures plan={plan} of={of} earth={earth} />
    </>
  )
}
function Figures({ plan, of, earth }: { plan: Plan; of: Plan; earth: Earth | null }) {
  const n = useKeyNumbers(plan, survey, terrain, earth)
  useChecks(plan, survey, terrain, earth)
  useSunFacts(plan, survey, terrain, earth)
  useSiteWarnings()
  useEffect(() => void seen.push({ plan, of, earth, held: n.retaining!.maxHeight }))
  return null
}

const st = () => usePlan.getState()
/** Everything still to come: the worker's answer, and whatever waits on a timer after it. */
const settle = async () => {
  for (let i = 0; i < 12; i++) await act(async () => void (await vi.advanceTimersByTimeAsync(200)))
}

describe('one edit draws the plan once, and its figures once', () => {
  fakePages()
  beforeAll(async () => {
    await loadParts()
    Object.assign(globalThis, { self: scope, Worker: StandIn })
    await import('../../plan/earth.worker')
  })
  afterAll(() => void Reflect.deleteProperty(globalThis, 'Worker'))
  beforeEach(() => {
    canvasPage()
    st().load(house())
    st().select(null)
    st().setTool('select')
    setEarthSite(survey, terrain)
  })
  afterEach(() => {
    act(() => setEarthSite(null, null))
    vi.useRealTimers()
  })

  const wall = (p: Plan) => translateSelection(p, [{ type: 'wall', id: 'e' }], [1.4, 0])
  const held = (p: Plan) => translateSelection(p, [{ type: 'wall', id: 'rw' }], [0, -1.6])
  const place = (p: Plan): Plan => ({ ...p, placement: { ...p.placement, e: p.placement.e + 2, n: p.placement.n + 3 } })
  const turn = (p: Plan): Plan => ({ ...p, placement: { ...p.placement, rotation: 20 } })

  it.each([
    ['a wall moved', wall],
    ['a retaining wall moved', held],
    ['the house moved', place],
    ['the house turned', turn],
  ])('%s, undone and done again', async (_, fn) => {
    const { on } = await mount(null, <Page />)
    // A view the person left, which a moved house has to be put right for (the block stays still).
    act(() => st().requestFit('block'))
    await settle()
    expect(on()).toBeTruthy()
    for (const step of [() => st().commit(fn), () => st().undo(), () => st().redo()]) {
      const before = st().plan!
      seen = []
      drawings = 0
      act(step)
      const after = st().plan!
      expect(after).not.toBe(before)
      // At once: the new plan, with the figures as they were.
      expect(seen.map(s => [s.plan === after, s.of === before])).toEqual([[true, true]])
      await settle()
      // Then the figures, all of them in one more drawing.
      expect({ figures: seen.length, drawings }).toEqual({ figures: 2, drawings: 2 })
      expect(seen[1].of).toBe(after)
      expect(useHeld.getState().plan).toBe(null)
      // Neither drawing has a figure from one plan on the other's ground.
      for (const s of seen) {
        const own = earthFrom(terrain.grid, survey.boundary, JSON.parse(JSON.stringify(earthInputs(s.of, survey))) as EarthInputs)
        expect(s.earth!.result.cut).toBeCloseTo(own.result.cut, 9)
        expect(s.held).toBeCloseTo(Math.max(...retainingProfiles(s.of, survey.origin, own.result.grid).map(w => w.maxHeight)), 9)
      }
    }
  })
})
