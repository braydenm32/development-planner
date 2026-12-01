// The cut and fill on a background worker (src/plan/earthAway.ts), with a stand-in worker that runs
// the real worker's code and copies what crosses, as a browser does: the first earthworks for a
// block come at once, a change's arrive a moment later and are the same as working them out on the
// page, and until they do the numbers stay with the plan the earthworks on show belong to. What the
// checks measure and the winter sun come with them, the same as the page works them out.

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { site as sampleSite } from '../../checks/__tests__/sample'
import { forgetMeasure, keptMeasure, measureKept } from '../../checks/kept'
import { measure } from '../../checks/measure'
import { keptSunFacts, sunFacts, winterDay } from '../../sun/facts'
import { balancingShift } from '../../lib/earthworks'
import { normalizePlan, type Plan } from '../model'
import { settledPlanNow, useHeld } from '../settled'
import { usePlan } from '../store'
import { earthFrom, earthInputs, type EarthInputs } from '../useEarthworks'
import { garageFloor } from './fixtures'
import { finishedContours } from '../finishedContours'
import { examplePlan } from '../../example/examplePlan'
import { edgeFacing } from '../../example/exampleProject'
import { checkTreesOf } from '../../checks/siteTrees'
import { emptySiteData, localFeatures, useSiteStore } from '../../site/store'
import { setMapNorth } from '../../sun/mapNorth'
import { markPointer } from '../../pointer/still'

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
    // `self` stays: a job the worker dropped part-way may still be finishing, and this file's globals go with it.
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

  it('brings what the checks measure and the winter sun with them, the same as the page works them out', () => {
    const plan = usePlan.getState().plan!
    const earth = shown()!
    const input = { plan, survey: s.survey, terrain: s.terrain, earth, trees: [], dem: false }
    expect(measureKept(input)).toBe(true)
    const got = keptMeasure(input)
    const here = measure(input)
    expect(got).toEqual(here)
    expect(got.ground!.natural).toBe(s.terrain.grid)
    expect(got.ground!.finished).toBe(earth.result.grid)
    const sunIn = { plan, boundary: s.survey.boundary, origin: s.survey.origin, ground: earth.result.grid, date: winterDay() }
    expect(keptSunFacts.has(sunIn)).toBe(true)
    expect(keptSunFacts(sunIn)).toEqual(sunFacts(sunIn))
    expect(keptSunFacts(sunIn).location).toBe(sunFacts(sunIn).location)
  })

  it('asks for the measures and the sun alone when a change leaves the earthworks as they are', async () => {
    const n = jobs
    const got = shown()
    const before = usePlan.getState().plan!
    usePlan.getState().commit(p => ({ ...p, name: 'Renamed', rooms: p.rooms.map((r, i) => (i ? r : { ...r, name: 'Sunroom' })) }))
    const after = usePlan.getState().plan!
    expect(jobs).toBe(n + 1)
    expect(settledPlanNow()).toBe(before)
    await tick()
    // The same earthworks, not a copy: nothing that draws them draws again.
    expect(shown()).toBe(got)
    expect(settledPlanNow()).toBe(after)
    const input = { plan: after, survey: s.survey, terrain: s.terrain, earth: got, trees: [], dem: false }
    expect(measureKept(input)).toBe(true)
    expect(keptMeasure(input)).toEqual(measure(input))
  })

  it('works the measures out on the page when the trees have changed since they were asked for', () => {
    const plan = usePlan.getState().plan!
    const tree = { id: 't1', label: 'Gum', at: [5, 5] as [number, number], trunk: 0.4, remove: false, neighbour: false }
    const input = { plan, survey: s.survey, terrain: s.terrain, earth: shown(), trees: [tree], dem: false }
    expect(measureKept(input)).toBe(false)
    expect(keptMeasure(input).trees).toEqual([tree])
    forgetMeasure()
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

  it('the example house, with a tree and the map’s north: every measure and the sun the same as the page’s', async () => {
    useSiteStore.setState({
      origin: s.survey.origin,
      boundary: s.survey.boundary,
      data: { ...emptySiteData(), features: [{ id: 'gum', type: 'tree', geom: { kind: 'point', at: [s.survey.origin[0] + 6, s.survey.origin[1] + 28.5] }, label: 'T1', source: 'trace', trunk: 0.35, canopy: 7, height: 10 }] },
    })
    setMapNorth({ trueNorth: 3.5 })
    const trees = checkTreesOf(localFeatures(undefined, true), s.survey.boundary)
    expect(trees).toHaveLength(1)
    const n = jobs
    usePlan.getState().load(normalizePlan(examplePlan(edgeFacing(s.survey.boundary, 180))))
    expect(jobs).toBe(n + 1)
    await tick()
    const plan = usePlan.getState().plan!
    expect(settledPlanNow()).toBe(plan)
    const earth = shown()!
    const input = { plan, survey: s.survey, terrain: s.terrain, earth, trees, dem: false }
    expect(measureKept(input)).toBe(true)
    const got = keptMeasure(input)
    const here = measure(input)
    expect(got).toEqual(here)
    expect(got.drives.length).toBeGreaterThan(0)
    expect(got.swept!.length).toBeGreaterThan(0)
    expect(got.earth).not.toBeNull()
    const sunIn = { plan, boundary: s.survey.boundary, origin: s.survey.origin, ground: earth.result.grid, date: winterDay() }
    expect(keptSunFacts.has(sunIn)).toBe(true)
    const sun = keptSunFacts(sunIn)
    const sunHere = sunFacts(sunIn)
    expect(sun).toEqual(sunHere)
    expect(sun.location.trueNorth).toBe(3.5)
    expect(sun.rooms.length).toBeGreaterThan(0)
    // The plan's finished contours came too: asking for them gives the worker's, which are the page's own.
    const kept = finishedContours(s.survey, s.terrain.grid, earth.result.grid, earth.strips)
    const fresh = finishedContours(s.survey, s.terrain.grid, earth.result.grid, [...earth.strips])
    expect(kept).not.toBe(fresh)
    expect({ ...kept, changedAt: null }).toEqual({ ...fresh, changedAt: null })
    expect(kept.finished.length).toBeGreaterThan(0)
    expect(kept.changedAt(kept.finished[0].pts[1][0], kept.finished[0].pts[1][1])).toBe(fresh.changedAt(kept.finished[0].pts[1][0], kept.finished[0].pts[1][1]))
    // Another north since: the sun kept is for the old one, and isn't handed out.
    setMapNorth(null)
    expect(keptSunFacts.has(sunIn)).toBe(false)
  })

  it('a change made with the pointer on the move is asked for at once, and shown when the pointer rests', async () => {
    const before = usePlan.getState().plan!
    const first = shown()
    const n = jobs
    markPointer()
    usePlan.getState().commit(shifted(0.7))
    const after = usePlan.getState().plan!
    // Asked for already, though the numbers stay with the plan as it was.
    expect(jobs).toBe(n + 1)
    expect(settledPlanNow()).toBe(before)
    // The answer arrives while the pointer is still moving: nothing shows.
    for (let i = 0; i < 60; i++) {
      markPointer()
      await new Promise(r => setTimeout(r, 10))
    }
    expect(shown()).toBe(first)
    expect(settledPlanNow()).toBe(before)
    // The pointer rests: the answer that was waiting shows, with no second job.
    markPointer(false)
    await new Promise(r => setTimeout(r, 250))
    expect(settledPlanNow()).toBe(after)
    expect(shown()).not.toBe(first)
    expect(jobs).toBe(n + 1)
    const here = earthFrom(s.terrain.grid, s.survey.boundary, earthInputs(after, s.survey))
    expect(shown()!.result.grid.z).toEqual(here.result.grid.z)
    expect(measureKept({ plan: after, survey: s.survey, terrain: s.terrain, earth: shown(), trees: checkTreesOf(localFeatures(undefined, true), s.survey.boundary), dem: false })).toBe(true)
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
