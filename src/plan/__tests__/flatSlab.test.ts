// A slab on a flat block (CE-04): it starts with its edge above the ground and the ground falling
// away from it, not sunk with its floor at the ground in a dish; and a slab that is in a dish says so.

import { describe, expect, it } from 'vitest'
import { readSite } from '../../safety/files'
import { sketchSurvey } from '../../start/sketch'
import { starterById } from '../../starters/houses'
import { placeStarter } from '../../starters/place'
import { startingSlabFloor } from '../builderDefaults'
import { firstFloorPlan, levelGrounds, slabDish } from '../levelGround'
import { DEFAULT_SLAB_BED, emptyPlan, floorRL, type Plan } from '../model'
import { addWall } from '../ops'
import { defaultPlacement } from '../placement'
import { earthFrom, earthInputs } from '../useEarthworks'

const flat = () => readSite(sketchSurvey({ width: 20, depth: 40, fall: 0, street: 'S' }))
const style = { kind: 'external' as const, thickness: 0.27 }

/** A 8 × 6 m box of walls, on `plan`'s lowest level. */
function box(plan: Plan): Plan {
  const c: [number, number][] = [
    [0, 0],
    [8, 0],
    [8, 6],
    [0, 6],
  ]
  let p = plan
  for (let i = 0; i < 4; i++) p = addWall(p, 'level_ground', c[i], c[(i + 1) % 4], style)
  return p
}

describe('a slab on a flat block (CE-04)', () => {
  it('starts with its pad at the ground, not dug into it, on a flat block; at the mean ground on a slope', () => {
    expect(startingSlabFloor(100, 100, 0.3)).toBe(100.3)
    // A slope: the mean is well above the lowest ground plus the bed, and wins.
    expect(startingSlabFloor(101, 100.2, 0.3)).toBe(101)
    expect(startingSlabFloor(100.12, 100.01, 0.3)).toBe(100.35)
  })

  it('puts a house’s first walls’ floor its slab bed above flat ground, and says why', () => {
    const site = flat()
    const empty = emptyPlan(defaultPlacement(site.survey, site.terrain))
    const walled = box(empty)
    const first = firstFloorPlan(empty, walled, site.survey, site.terrain.grid)!
    const [g] = levelGrounds(first.plan, site.survey.origin, site.terrain.grid)
    expect(first.raised).toBe(true)
    expect(g.floor - g.ground!.max).toBeCloseTo(DEFAULT_SLAB_BED, 2)
  })

  it('puts a starter’s slab above the ground on a flat block, out of a dish', () => {
    const site = flat()
    const empty = emptyPlan(defaultPlacement(site.survey, site.terrain))
    const { plan } = placeStarter(empty, starterById('studio-1')!.plan, site, 'replace')
    const [g] = levelGrounds(plan, site.survey.origin, site.terrain.grid)
    expect(g.floor - g.ground!.max).toBeGreaterThanOrEqual(0.15)
    const earth = earthFrom(site.terrain.grid, site.survey.boundary, earthInputs(plan, site.survey))
    expect(slabDish(plan, site.survey.origin, site.terrain.grid, earth.result.grid)).toBeNull()
  })

  it('says when a slab is in a dish, and the floor that takes it out of one', () => {
    const site = flat()
    const empty = emptyPlan(defaultPlacement(site.survey, site.terrain))
    const placed = placeStarter(empty, starterById('studio-1')!.plan, site, 'replace').plan
    const [g] = levelGrounds(placed, site.survey.origin, site.terrain.grid)
    // The floor at the ground, as "Floor at ground level" used to leave it: the pad 300 mm down all round.
    const sunk: Plan = { ...placed, placement: { ...placed.placement, ffl: placed.placement.ffl + (g.ground!.max - floorRL(placed)) } }
    const earth = earthFrom(site.terrain.grid, site.survey.boundary, earthInputs(sunk, site.survey))
    const dish = slabDish(sunk, site.survey.origin, site.terrain.grid, earth.result.grid)!
    expect(dish.rise).toBeGreaterThan(0.2)
    expect(dish.floor).toBeGreaterThan(floorRL(sunk) + 0.25)
  })
})
