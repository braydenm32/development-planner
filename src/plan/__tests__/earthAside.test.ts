// The trials and previews the page hands the earthworks worker (src/plan/earthAside.ts), and what
// the worker works out with a change's earthworks for the page to draw (src/plan/earthSeeds.ts).
// A stand-in worker runs the real worker's code and copies what crosses, as a browser does: every
// answer must be the one the page works out itself, and where there's no worker the page is told
// to work it out (as it always did).

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { onPlan, spotAsk } from '../../bestspot/finalists'
import { presentSpot, scoreSpot, spotSetup, type SpotScore } from '../../bestspot/score'
import { measure } from '../../checks/measure'
import { forgetCovers, zoneCover } from '../../checks/trees'
import type { CheckTree } from '../../checks/types'
import { siteWorksOf } from '../../costs/estimate'
import { emptyCosts } from '../../costs/model'
import { exampleProjectText } from '../../example/exampleProject'
import { measureAdd } from '../../grading/addMeasure'
import { balancePreview, failsCounter, type FailsContext } from '../../grading/balance'
import { boundaryTried } from '../../grading/boundaryTry'
import { tryFloors } from '../../grading/floorSearch'
import { boundaryCrossings } from '../../grading/counted'
import { compareEdges, previewChange } from '../../grading/previewFigures'
import { levelledThings } from '../../grading/things'
import { keptWalls, planImpliedWalls, planWallSuggestions, stepWalls } from '../../grading/walls'
import type { Vec2 } from '../../lib/geom'
import { reviveGround } from '../../lib/reviveGround'
import { optionNumbers } from '../../options/numbers'
import { readSite } from '../../safety/files'
import { parseProjectFile } from '../../share/project'
import { sunFacts, winterDay } from '../../sun/facts'
import { withEdge } from '../edges'
import type { AsideAnswer, AsideAsk, AsideKind } from '../earthAside'
import { plantSeeds, seedsFor } from '../earthSeeds'
import { worksOverlay } from '../groundOverlay'
import type { Plan } from '../model'
import { usePlan } from '../store'
import { earthFrom, earthInputs, type Earth, type EarthInputs } from '../useEarthworks'
import { useHeld } from '../settled'

type Handler = ((e: { data: unknown }) => void) | null
const scope = { onmessage: null as Handler, postMessage: (() => {}) as (m: unknown) => void }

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
    const data = structuredClone(m)
    setTimeout(() => scope.onmessage?.({ data }), 0)
  }
  terminate() {}
}

const opened = parseProjectFile(exampleProjectText())
const { survey, terrain } = readSite(opened.survey)
/** The earthworks as the page shows them: from its inputs written out and read back. */
const shownEarth = (p: Plan): Earth => earthFrom(terrain.grid, survey.boundary, JSON.parse(JSON.stringify(earthInputs(p, survey))) as EarthInputs)
const e0 = shownEarth(opened.plan)
const pad = levelledThings(opened.plan, e0).find(t => t.kind === 'pad' && t.choice)!
// Walls all round the house pad: walls the cut and fill imply, each a suggestion with Add.
const plan = withEdge(opened.plan, pad.id, 'walls')
const earth = shownEarth(plan)
// A made-up gum by the house pad, so the zones and the checks have a tree the works reach.
const corner = earth.platforms.find(p => p.id === pad.id)!.include[0][0] as Vec2
const trees: CheckTree[] = [{ id: 'gum', label: 'T1', at: [corner[0] + 2, corner[1] + 2], trunk: 0.4, remove: false }]
const sun = sunFacts({ plan, boundary: survey.boundary, origin: survey.origin, ground: earth.result.grid, date: winterDay() })
const fails: FailsContext = { trees, sun, dem: false, planning: null }
const costs = emptyCosts()

describe('trials and previews on the earthworks worker', () => {
  let away: typeof import('../earthAway')
  const ask = <K extends AsideKind>(a: Extract<AsideAsk, { kind: K }>) =>
    new Promise<AsideAnswer<K> | null | 'no worker'>(resolve => {
      if (!away.workAside(a, resolve)) resolve('no worker')
    })

  beforeAll(async () => {
    Object.assign(globalThis, { self: scope })
    usePlan.getState().load(plan)
    away = await import('../earthAway')
    await import('../earth.worker')
  })
  afterAll(() => {
    away.setEarthSite(null, null)
    Reflect.deleteProperty(globalThis, 'Worker')
  })

  it('where there is no worker, says so, and the page works it out', async () => {
    away.setEarthSite(survey, terrain)
    expect(await ask({ kind: 'balance', plan, fails })).toBe('no worker')
    Object.assign(globalThis, { Worker: StandIn })
  })

  it('measures each suggestion as Add will make it, as the page does', async () => {
    const list = planWallSuggestions(plan, survey, earth)
    expect(list.filter(s => !s.step).length).toBeGreaterThan(0)
    const got = await ask({ kind: 'addHeights', plan, list })
    expect(got).toEqual(list.filter(s => !s.step).map(s => [s.key, measureAdd(plan, s, survey, earth)]))
  })

  it('tries the walls on offer against the boundary, as the page would', async () => {
    const suggester = { offers: true, offerAt: 1 }
    const list = planWallSuggestions(plan, survey, earth, trees, suggester)
    const a = { plan, list, trees, suggester }
    expect(await ask({ kind: 'boundary', ask: a })).toEqual(boundaryTried(a, survey, terrain.grid, earth))
  })

  // The search is run twice, some seconds each on a busy machine: past the usual 5.
  it('tries the floor levels, as the page would', { timeout: 60_000 }, async () => {
    const a = { plan, fails: { trees, dem: false, planning: null }, date: winterDay() }
    const tries = tryFloors(a, survey, terrain, earth)
    let r = tries.next()
    while (!r.done) r = tries.next()
    expect(await ask({ kind: 'floor', ask: a, north: null })).toEqual(r.value)
  })

  it('puts the edge choices side by side, the same as the page', async () => {
    const got = await ask({ kind: 'edges', plan, id: pad.id, current: 'walls', costs, fails })
    const here = compareEdges(plan, pad.id, 'walls', survey, terrain, earth, costs, failsCounter(fails, survey, terrain))
    expect(got).toEqual(here.map(({ plan: _plan, ...c }) => c))
    expect(here.some(c => (c.facts.fails ?? 0) > 0 || c.facts.walls > 0)).toBe(true)
  })

  it('shows a change before and after, the same as the page', async () => {
    const next = { ...plan, placement: { ...plan.placement, ffl: plan.placement.ffl + 0.3 } }
    const got = await ask({ kind: 'change', plan, next, costs, fails })
    const [now, after] = previewChange(plan, next, survey, terrain, earth, costs, failsCounter(fails, survey, terrain))
    expect(got).toEqual([now.facts, after.facts])
  })

  it('works out Balance, the same as the page', async () => {
    const got = await ask({ kind: 'balance', plan, fails })
    const here = balancePreview(plan, survey, terrain, earth, failsCounter(fails, survey, terrain))
    expect(here).not.toBeNull()
    expect(got).toEqual({ to: here!.to, before: here!.before, after: here!.after })
  })

  it('works out where the house is and a best spot on the whole plan, the same as the page', async () => {
    const setup = spotSetup({ plan, survey, natural: terrain.grid, terrain, trees })!
    const there = scoreSpot(setup, [13.7, 15.2], 0) as SpotScore
    for (const [spot, here] of [[presentSpot(setup), true], [there, false]] as const) {
      const ask1 = spotAsk(setup, spot, here)!
      expect(await ask({ kind: 'spot', ask: ask1 })).toEqual(onPlan(ask1, survey, terrain))
    }
  })

  it('works out each option for Compare, the same as the page', async () => {
    const other = withEdge(plan, pad.id, 'slope')
    const date = winterDay()
    // Two trees marked for removal, carried to the worker as the estimate counts them.
    const site = siteWorksOf([{ id: 'ta', type: 'tree', remove: true }, { id: 'tb', type: 'tree', remove: true }])
    const got = await ask({ kind: 'options', plans: [plan, other], open: 0, costs, trees, site, planning: null, dem: false, north: null, date })
    expect(got).toEqual([optionNumbers(plan, survey, terrain, costs, trees, earth, { planning: null, dem: false, site }), optionNumbers(other, survey, terrain, costs, trees, undefined, { planning: null, dem: false, site })])
  })

  it('a preview called off never answers', async () => {
    let answered = false
    const off = away.workAside({ kind: 'balance', plan, fails }, () => (answered = true))
    expect(off).not.toBeNull()
    off!()
    await new Promise(r => setTimeout(r, 300))
    expect(answered).toBe(false)
  })

  it('a change brings what the page draws from its earthworks, kept for the page’s own copy', async () => {
    // A change on the worker: its earthworks, and with them the walls, the crossings and the levelled things.
    usePlan.getState().commit(p => ({ ...p, placement: { ...p.placement, ffl: p.placement.ffl + 0.2 } }))
    for (let i = 0; i < 400 && useHeld.getState().plan; i++) await new Promise(r => setTimeout(r, 10))
    const now = usePlan.getState().plan!
    const shown = away.earthShownNow(terrain)!
    expect(shown.result.grid.z).toEqual(shownEarth(now).result.grid.z)
    // Already kept for the page's earthworks, before anything on the page asks.
    const kept = keptWalls(shown)
    expect(kept.implied).toBeDefined()
    expect(kept.steps).toBeDefined()
    // Each the same as worked out afresh on the page.
    const fresh = shownEarth(now)
    expect(planImpliedWalls(survey, shown)).toEqual(planImpliedWalls(survey, fresh))
    expect(stepWalls(shown)).toEqual(stepWalls(fresh))
    expect(planWallSuggestions(now, survey, shown, [], { offers: true, offerAt: 1 })).toEqual(planWallSuggestions(now, survey, fresh, [], { offers: true, offerAt: 1 }))
    expect(boundaryCrossings(now, shown, survey)).toEqual(boundaryCrossings(now, fresh, survey))
    expect(levelledThings(now, shown)).toEqual(levelledThings(now, fresh))
    expect(worksOverlay(shown.prep.natural, shown.result.grid, survey.boundary)).toEqual(worksOverlay(fresh.prep.natural, fresh.result.grid, survey.boundary))
  })
})

describe('what the page draws from the earthworks, worked out elsewhere', () => {
  // As the worker does it: on its own copy of the ground, as it crossed to it.
  const { x0, y0, cell, nx, ny, z } = terrain.grid
  const ground = reviveGround(structuredClone({ x0, y0, cell, nx, ny, z }))
  const copy = earthFrom(ground, survey.boundary, JSON.parse(JSON.stringify(earthInputs(plan, survey))) as EarthInputs)
  const settings = { offers: true, offerAt: 1 }
  const m = measure({ plan, survey, terrain: { grid: ground, stats: terrain.stats }, earth: copy, trees, dem: false })
  const seeds = structuredClone(seedsFor({ plan, survey, earth: copy, trees, suggester: settings, measures: m }))
  // The page's own earthworks, with nothing worked out for them yet.
  const page = shownEarth(plan)
  const fresh = shownEarth(plan)

  it('is each helper’s own answer for the page’s earthworks', () => {
    forgetCovers()
    plantSeeds(seeds, plan, page)
    expect(keptWalls(page).suggested?.value).toEqual(planWallSuggestions(plan, survey, fresh, trees, settings))
    expect(planWallSuggestions(plan, survey, page, trees, settings)).toBe(keptWalls(page).suggested!.value)
    expect(planWallSuggestions(plan, survey, page, trees, settings)).toEqual(planWallSuggestions(plan, survey, fresh, trees, settings))
    expect(planImpliedWalls(survey, page)).toEqual(planImpliedWalls(survey, fresh))
    expect(stepWalls(page)).toEqual(stepWalls(fresh))
    expect(boundaryCrossings(plan, page, survey)).toEqual(boundaryCrossings(plan, fresh, survey))
    expect(levelledThings(plan, page)).toBe(seeds.things)
    expect(levelledThings(plan, page)).toEqual(levelledThings(plan, fresh))
    expect(worksOverlay(page.prep.natural, page.result.grid, survey.boundary)).toBe(seeds.works)
    expect(worksOverlay(page.prep.natural, page.result.grid, survey.boundary)).toEqual(worksOverlay(fresh.prep.natural, fresh.result.grid, survey.boundary))
  })

  it('has the tree’s zone the checks measure, the same as working it out', () => {
    expect(seeds.covers).toHaveLength(1)
    const here = measure({ plan, survey, terrain, earth: page, trees, dem: false })
    const kept = zoneCover(trees[0].at, trees[0].trunk, here.works, here.ground)
    expect(kept).toBe(seeds.covers![0][1])
    expect(kept.share).toBeGreaterThan(0)
    forgetCovers()
    expect(zoneCover(trees[0].at, trees[0].trunk, here.works, here.ground)).toEqual(kept)
  })

  it('isn’t used for another plan', () => {
    const other = { ...plan }
    expect(levelledThings(other, page)).not.toBe(seeds.things)
    expect(levelledThings(other, page)).toEqual(seeds.things)
  })
})
