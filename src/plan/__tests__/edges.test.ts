// Each levelled thing's edge choice (src/plan/edges.ts): Slope, Walls, or Walls where needed, in
// place of a slope set to Retaining wall for everything, Retain the edges and implied walls. Tried
// on a made-up sketch block falling 8 m to the street with the studio starter on it.

import { describe, expect, it } from 'vitest'
import { impliedWalls } from '../../grading/implied'
import { readSite } from '../../safety/files'
import { sketchSurvey } from '../../start/sketch'
import { starterById } from '../../starters/houses'
import { placeStarter } from '../../starters/place'
import { applyEdges, edgeOf, keepEdges, withEdge } from '../edges'
import { addLevelBelow, setLevelRL } from '../ops'
import { padId } from '../platforms'
import { usePlan } from '../store'
import { addEdgeWalls, houseEdgeWalls } from './edgeWallsFixture'
import { earthAgainstHouse } from '../../grading/things'
import { migrateVerticalSlopes, emptyPlan, earthworksOf, floorRL, normalizePlan, toSite, type Plan } from '../model'
import { defaultPlacement } from '../placement'
import { withStreetSide } from '../streetSide'
import { earthFrom, earthInputs } from '../useEarthworks'

function studio() {
  const site = readSite(sketchSurvey({ width: 20, depth: 40, fall: 8, street: 'S' }))
  const empty = withStreetSide(emptyPlan(defaultPlacement(site.survey, site.terrain)), site.survey.boundary, 'S')
  return { site, plan: placeStarter(empty, starterById('studio-1')!.plan, site, 'replace').plan }
}

const earthOf = (plan: Plan, site: ReturnType<typeof studio>['site']) => earthFrom(site.terrain.grid, site.survey.boundary, earthInputs(plan, site.survey))

describe('the edge choice', () => {
  it('is Slope until one is chosen, and is kept only where it differs', () => {
    const { plan } = studio()
    expect(edgeOf(plan, 'pad')).toBe('slope')
    const walls = withEdge(plan, 'pad', 'walls')
    expect(edgeOf(walls, 'pad')).toBe('walls')
    expect(edgeOf(walls, 'slab:x')).toBe('slope')
    expect(withEdge(walls, 'pad', 'slope').earthworks?.edges).toBeUndefined()
  })

  it('Walls stops the pad in vertical faces at the edge of its level area, so nothing batters past it and the walls are counted', () => {
    const { plan, site } = studio()
    const open = earthOf(plan, site)
    const held = earthOf(withEdge(plan, 'pad', 'walls'), site)
    expect(held.result.cut).toBeLessThan(open.result.cut - 5)
    expect(impliedWalls(site.survey, open)).toHaveLength(0)
    const walls = impliedWalls(site.survey, held)
    expect(walls.length).toBeGreaterThan(0)
    expect(walls.every(w => w.edge === 'walls' && w.source === 'pad')).toBe(true)
    // Two metres uphill of the house the ground is natural: no batter climbs it.
    const ys = plan.walls.flatMap(w => [w.a[1], w.b[1]])
    const xs = plan.walls.flatMap(w => [w.a[0], w.b[0]])
    const behind = toSite([(Math.min(...xs) + Math.max(...xs)) / 2, Math.max(...ys) + 2], plan.placement, site.survey.origin)
    expect(Math.abs(held.result.grid.sample(behind[0], behind[1]) - site.terrain.grid.sample(behind[0], behind[1]))).toBeLessThan(0.02)
  })

  it('never leaves earth against the house above the floor: the level area past the slab stays level between the house and its walls', () => {
    const { plan, site } = studio()
    const held = earthOf(withEdge(plan, 'pad', 'walls'), site)
    const margin = earthworksOf(plan).margin
    const ys = plan.walls.flatMap(w => [w.a[1], w.b[1]])
    const xs = plan.walls.flatMap(w => [w.a[0], w.b[0]])
    // Just outside the uphill wall, within the level area: at the pad, below the floor.
    const p = toSite([(Math.min(...xs) + Math.max(...xs)) / 2, Math.max(...ys) + margin / 2], plan.placement, site.survey.origin)
    expect(held.result.grid.sample(p[0], p[1])).toBeLessThan(floorRL(plan))
    expect(site.terrain.grid.sample(p[0], p[1])).toBeGreaterThan(floorRL(plan))
  })

  it('Walls where needed puts walls only where a batter breaks a rule, and they stop the cut and fill like drawn walls', () => {
    const { plan, site } = studio()
    const auto = withEdge(plan, 'pad', 'auto')
    const inputs = earthInputs(auto, site.survey)
    expect(inputs[4]?.auto).toEqual(['pad'])
    const earth = earthOf(auto, site)
    const walls = earth.edgeWalls ?? []
    expect(walls.length).toBeGreaterThan(0)
    expect(walls.every(w => w.rule === 'implied' && w.edge === 'auto' && /Walls where needed/.test(w.why))).toBe(true)
    expect(impliedWalls(site.survey, earth)).toEqual(expect.arrayContaining(walls))
    // Fewer walls than Walls all round, so between the two in cut.
    const all = earthOf(withEdge(plan, 'pad', 'walls'), site)
    const slope = earthOf(plan, site)
    expect(earth.result.cut).toBeLessThan(slope.result.cut)
    expect(earth.result.cut).toBeGreaterThan(all.result.cut)
  })

  it('leaves a pool’s hole straight down and the dig under piers to the walls they have', () => {
    const { platforms, auto } = applyEdges({ earthworks: { margin: 0.5, cutBatter: 2, fillBatter: 2, subfloor: 0.4, edges: { '*': 'walls' } } }, [
      { id: 'pad', include: [], exclude: [], level: 0, fill: true },
      { id: 'piece:p', include: [], exclude: [], level: 0, fill: true, sheer: true },
    ])
    expect(platforms[0].walled).toBe('both')
    expect(platforms[1].walled).toBeUndefined()
    expect(auto).toEqual([])
  })
})

describe('earth against the house (CE-02)', () => {
  it('is flagged for walls drawn hard against the house on a slope, and never for the edge choice', () => {
    const { plan, site } = studio()
    const against = addEdgeWalls(plan, houseEdgeWalls(plan))
    const hits = earthAgainstHouse(against, site.survey.origin, earthOf(against, site))
    expect(hits.length).toBeGreaterThan(0)
    expect(hits[0].above).toBeGreaterThan(0.5)
    expect(earthAgainstHouse(plan, site.survey.origin, earthOf(plan, site))).toEqual([])
    const walls = withEdge(plan, 'pad', 'walls')
    expect(earthAgainstHouse(walls, site.survey.origin, earthOf(walls, site))).toEqual([])
  })
})

describe('older plans', () => {
  it('with a slope set to Retaining wall open with that as every thing’s edge choice, and the same cut and fill', () => {
    const { plan, site } = studio()
    for (const [cutBatter, fillBatter, choice] of [
      [0, 0, 'walls'],
      [0, 2, 'cut-walls'],
      [3, 0, 'fill-walls'],
    ] as const) {
      const old: Plan = { ...plan, earthworks: { ...earthworksOf(plan), cutBatter, fillBatter } }
      const now = normalizePlan(old)
      expect(edgeOf(now, 'pad')).toBe(choice)
      expect(earthworksOf(now).cutBatter).toBeGreaterThan(0)
      expect(earthworksOf(now).fillBatter).toBeGreaterThan(0)
      const a = earthOf(old, site).result
      const b = earthOf(now, site).result
      expect(b.cut).toBeCloseTo(a.cut, 6)
      expect(b.fill).toBeCloseTo(a.fill, 6)
      // and opening it again changes nothing
      expect(normalizePlan(now)).toEqual(now)
    }
    expect(migrateVerticalSlopes(earthworksOf(plan))).toEqual(earthworksOf(plan))
  })
})

describe('an edge choice belongs to its level', () => {
  it('stays with the pad when a level is added below, and nothing in the cut and fill changes', () => {
    const { plan, site } = studio()
    const walled = withEdge(plan, 'pad', 'walls')
    const ground = walled.levels[0].id
    const was = earthOf(walled, site)
    usePlan.getState().load({ ...walled, earthworks: { ...earthworksOf(walled), edgesAsked: ['pad'] } })
    usePlan.getState().commit(p => addLevelBelow(p).plan)
    const after = usePlan.getState().plan!
    const low = after.levels.find(l => l.id !== ground)!.id
    expect(padId(after, ground)).toBe(`pad:${ground}`)
    expect(edgeOf(after, padId(after, ground))).toBe('walls')
    expect(edgeOf(after, padId(after, low))).toBe('slope')
    expect(earthworksOf(after).edgesAsked).toEqual([`pad:${ground}`])
    const now = earthOf(after, site)
    expect(now.result.cut).toBeCloseTo(was.result.cut, 6)
    expect(now.result.fill).toBeCloseTo(was.result.fill, 6)
    expect(impliedWalls(site.survey, now).map(w => w.height)).toEqual(impliedWalls(site.survey, was).map(w => w.height))
    // Undo puts it all back, and deleting the new level gives the pad its plain name again.
    const back = keepEdges(after, { ...after, levels: after.levels.filter(l => l.id !== low) })
    expect(back.earthworks?.edges).toEqual({ pad: 'walls' })
    expect(back.earthworks?.edgesAsked).toEqual(['pad'])
  })

  it('moves both pads’ choices when a floor’s RL changes which is lowest, and leaves a change of its own alone', () => {
    const { plan } = studio()
    const two = addLevelBelow(plan)
    const upper = plan.levels[0].id
    const set = withEdge(withEdge(two.plan, 'pad', 'walls'), `pad:${upper}`, 'auto')
    const moved = keepEdges(set, setLevelRL(set, two.id, floorRL(set, upper) + 3))
    expect(moved.earthworks?.edges).toEqual({ pad: 'auto', [`pad:${two.id}`]: 'walls' })
    const own = { ...setLevelRL(set, two.id, floorRL(set, upper) + 3), earthworks: { ...earthworksOf(set), edges: { pad: 'walls' as const } } }
    expect(keepEdges(set, own)).toBe(own)
    // A new house in place of the old one keeps the choice for its pad, as it did.
    const other = { ...set, levels: [{ ...set.levels[0], id: 'level_new' }] }
    expect(keepEdges(set, other)).toBe(other)
  })
})
