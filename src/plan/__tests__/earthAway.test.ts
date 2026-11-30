// The cut and fill on a background worker (src/plan/earthAway.ts), with a stand-in worker that runs
// the real worker's code and copies what crosses, as a browser does: the first earthworks for a
// block come at once, a change's arrive a moment later and are the same as working them out on the
// page, and until they do the numbers stay with the plan the earthworks on show belong to.

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { site as sampleSite } from '../../checks/__tests__/sample'
import { balancingShift } from '../../lib/earthworks'
import { normalizePlan, type Plan } from '../model'
import { settledPlanNow, useHeld } from '../settled'
import { usePlan } from '../store'
import { earthFrom, earthInputs, type EarthInputs } from '../useEarthworks'
import { garageFloor } from './fixtures'

type Handler = ((e: { data: unknown }) => void) | null
const scope = { onmessage: null as Handler, postMessage: (() => {}) as (m: unknown) => void }
let jobs = 0

class StandIn {
  onmessage: Handler = null
  onerror: Handler = null
  onmessageerror: Handler = null
  constructor() {
    scope.postMessage = m => {
      const data = structuredClone(m)
      setTimeout(() => this.onmessage?.({ data }), 0)
    }
  }
  postMessage(m: unknown) {
    if (m && typeof m === 'object' && 'id' in m) jobs++
    const data = structuredClone(m)
    setTimeout(() => scope.onmessage?.({ data }), 0)
  }
  terminate() {}
}

/** Until the worker has answered (the numbers are no longer held), then a little longer for anything stray. */
const tick = async () => {
  for (let i = 0; i < 400 && useHeld.getState().plan; i++) await new Promise(r => setTimeout(r, 10))
  await new Promise(r => setTimeout(r, 30))
}
const shifted = (dx: number) => (p: Plan): Plan => ({ ...p, placement: { ...p.placement, e: p.placement.e + dx } })

describe('earthworks on a background worker', () => {
  let away: typeof import('../earthAway')
  const s = sampleSite()
  const shown = () => away.earthShownNow(s.terrain)

  beforeAll(async () => {
    Object.assign(globalThis, { self: scope, Worker: StandIn })
    usePlan.getState().load(normalizePlan({ ...garageFloor(), placement: { e: 5006, n: 8004, rotation: 0, ffl: 45.5 } }))
    away = await import('../earthAway')
    await import('../earth.worker')
  })
  afterAll(() => {
    away.setEarthSite(null, null)
    Reflect.deleteProperty(globalThis, 'self')
    Reflect.deleteProperty(globalThis, 'Worker')
  })

  it('works the first out at once, on the page', () => {
    away.setEarthSite(s.survey, s.terrain)
    expect(jobs).toBe(0)
    const first = shown()!
    const plan = usePlan.getState().plan!
    expect(first.result.cut + first.result.fill).toBeGreaterThan(0)
    expect(first.result).toEqual(earthFrom(s.terrain.grid, s.survey.boundary, earthInputs(plan, s.survey)).result)
    expect(settledPlanNow()).toBe(plan)
  })

  it('works a change out on the worker, the same, and holds the numbers to the old plan until it arrives', async () => {
    const before = usePlan.getState().plan!
    const first = shown()
    usePlan.getState().commit(shifted(1.5))
    const after = usePlan.getState().plan!
    expect(jobs).toBe(1)
    // Not here yet: the old earthworks, and the plan they belong to.
    expect(shown()).toBe(first)
    expect(settledPlanNow()).toBe(before)
    await tick()
    const got = shown()!
    expect(got).not.toBe(first)
    expect(settledPlanNow()).toBe(after)
    const here = earthFrom(s.terrain.grid, s.survey.boundary, JSON.parse(JSON.stringify(earthInputs(after, s.survey))) as EarthInputs)
    expect(got.result.cut).toBe(here.result.cut)
    expect(got.result.fill).toBe(here.result.fill)
    expect(got.result.grid.z).toEqual(here.result.grid.z)
    expect(got.result.grid.natural).toBe(s.terrain.grid)
    expect(got.prep.natural).toBe(s.terrain.grid)
    expect(got.prep.inside).toEqual(here.prep.inside)
    expect(got.platforms).toEqual(here.platforms)
    // The balance came with it, and is the page's own answer.
    expect(balancingShift(got.prep)).toBe(balancingShift(here.prep))
  })

  it('asks for nothing when a change leaves the earthworks as they are', async () => {
    const n = jobs
    const got = shown()
    usePlan.getState().commit(p => ({ ...p, name: 'Renamed' }))
    expect(jobs).toBe(n)
    expect(shown()).toBe(got)
    expect(settledPlanNow()).toBe(usePlan.getState().plan)
  })

  it('keeps only the newest of changes made before the worker answers', async () => {
    usePlan.getState().commit(shifted(0.5))
    usePlan.getState().commit(shifted(0.5))
    const last = usePlan.getState().plan!
    await tick()
    expect(settledPlanNow()).toBe(last)
    const here = earthFrom(s.terrain.grid, s.survey.boundary, earthInputs(last, s.survey))
    expect(shown()!.result.grid.z).toEqual(here.result.grid.z)
  })

  it('undoing back to what is on show drops the wait', async () => {
    const got = shown()
    const plan = usePlan.getState().plan!
    usePlan.getState().commit(shifted(2))
    usePlan.getState().undo()
    expect(settledPlanNow()).toBe(usePlan.getState().plan)
    await tick()
    expect(shown()).toBe(got)
    expect(usePlan.getState().plan!.placement).toEqual(plan.placement)
  })
})
