// The fit card's best-spot search is for one project, its block and the house's walls: the same
// builder's plan fitted on another project, or on a replaced survey, doesn't show the old spots.
// Made-up sketch blocks; the search itself is stood in for.

import 'fake-indexeddb/auto'
import { describe, expect, it, vi } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import { emptyPlan } from '../../plan/model'
import { defaultPlacement } from '../../plan/placement'
import { withStreetSide } from '../../plan/streetSide'
import { readSite } from '../../safety/files'
import { sketchSurvey } from '../../start/sketch'
import { placeStarter } from '../../starters/place'
import type { Terrain } from '../../lib/terrain'
import { fitHouse, flipHouse } from '../house'
import type { FitSearch, FitSpot } from '../spots'
import { freshFitSearch, searchFitted, useFit } from '../store'

const found: FitSearch = { top: [], here: null, tried: 10, fitted: 4, stopped: false }
vi.mock('../spots', async importOriginal => ({
  ...(await importOriginal<typeof import('../spots')>()),
  findFitSpots: async () => found,
}))
let open = 'project-a'
vi.mock('../../projects/session', async importOriginal => ({
  ...(await importOriginal<typeof import('../../projects/session')>()),
  projectsNow: () => ({ currentId: open }),
}))

const L: Vec2[] = [
  [0, 0],
  [14, 0],
  [14, 10],
  [0, 10],
]

/** The same builder's plan put on a sketch block of this size. */
function fitted(width: number, depth: number) {
  const site = readSite(sketchSurvey({ width, depth, fall: 2, street: 'S' }))
  const plan = withStreetSide(emptyPlan(defaultPlacement(site.survey, site.terrain)), site.survey.boundary, 'S')
  return { site, plan: placeStarter(plan, fitHouse(L, { name: 'Acacia' })!, site, 'replace').plan }
}

describe('the fit card’s search', () => {
  it('shows its spots only on the project and block it was for, while the walls are the same', async () => {
    const a = fitted(20, 40)
    const b = fitted(15, 30)
    // The same outline gives the same walls on any block.
    expect(b.plan.walls.map(w => [w.a, w.b])).toEqual(a.plan.walls.map(w => [w.a, w.b]))
    await searchFitted({ plan: a.plan, survey: a.site.survey, terrain: a.site.terrain as Terrain })
    const search = useFit.getState().search
    expect(search).toMatchObject({ project: 'project-a', running: false, result: found })
    expect(freshFitSearch(search, 'project-a', a.plan, a.site.survey)).toBe(found)
    // Moving the house is what the spots are about: still current.
    expect(freshFitSearch(search, 'project-a', { ...a.plan, placement: { ...a.plan.placement, e: a.plan.placement.e + 3 } }, a.site.survey)).toBe(found)
    // Another project with the same plan fitted: not its spots (before, they showed as its own).
    expect(freshFitSearch(search, 'project-b', b.plan, b.site.survey)).toBeNull()
    expect(freshFitSearch(search, 'project-b', a.plan, a.site.survey)).toBeNull()
    // The same project after Replace survey: not for this block.
    expect(freshFitSearch(search, 'project-a', a.plan, b.site.survey)).toBeNull()
    // A wall changed: out of date.
    const moved = { ...a.plan, walls: a.plan.walls.map((w, i) => (i ? w : { ...w, a: [w.a[0] + 1, w.a[1]] as Vec2 })) }
    expect(freshFitSearch(search, 'project-a', moved, a.site.survey)).toBeNull()
    open = 'project-b'
    await searchFitted({ plan: b.plan, survey: b.site.survey, terrain: b.site.terrain as Terrain })
    expect(freshFitSearch(useFit.getState().search, 'project-b', b.plan, b.site.survey)).toBe(found)
  })

  it('keeps its spots when the house moves to a flipped one, the others flipped the other way about', async () => {
    open = 'project-a'
    // Three walls and a wing, so the flipped house isn't the same as the one drawn.
    const a = fitted(20, 40)
    a.plan = { ...a.plan, walls: a.plan.walls.map((w, i) => (i === 1 ? { ...w, b: [w.b[0] - 1.2345, w.b[1]] as Vec2 } : w)) }
    const spots = [{ flipped: true }, { flipped: false }] as FitSpot[]
    found.top = spots
    await searchFitted({ plan: a.plan, survey: a.site.survey, terrain: a.site.terrain as Terrain })
    const search = useFit.getState().search
    const turned = flipHouse(a.plan)
    expect(freshFitSearch(search, 'project-a', turned, a.site.survey)?.top.map(s => s.flipped)).toEqual([false, true])
    // Flipped back, by Undo or by moving to the other spot: as searched.
    expect(freshFitSearch(search, 'project-a', flipHouse(turned), a.site.survey)?.top).toBe(spots)
    expect(freshFitSearch(search, 'project-a', a.plan, a.site.survey)?.top).toBe(spots)
    found.top = []
  })
})
