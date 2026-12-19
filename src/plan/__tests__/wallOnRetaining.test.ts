// House walls built on retaining walls (src/plan/wallOnRetaining.ts): found by where they are, the
// house's levelled ground stops at them, the tick puts one on and takes it off, a wall drawn a
// little off one goes onto it, the retaining wall rises to the floor under it, and a thin one
// under a house wall is priced as block on its panel and in Costs alike.

import { beforeAll, describe, expect, it } from 'vitest'
import { parseDxf } from '../../lib/dxf'
import type { Vec2 } from '../../lib/geom'
import { analyzeLayers, buildSurvey, guessRoles, type Survey } from '../../lib/survey'
import { buildTerrain, type Terrain } from '../../lib/terrain'
import { planeSurvey } from '../../lib/__tests__/fixtures'
import { earthworksOf, emptyPlan, floorRL, toSite, type Plan, type Retain, type Wall } from '../model'
import { addWall, drawWall } from '../ops'
import { usePlan } from '../store'
import { answerEdges, setFlowGround, useFlow, wallsPlaced, DEFAULT_SETTINGS } from '../../flow/store'
import { earthworksPlatforms, openWallOutlines } from '../platforms'
import { offersHouseOnTop, retainingProfile, seatTops } from '../retaining'
import { earthFrom, earthInputs } from '../useEarthworks'
import { hasHouseOnTop, putHouseOnTop, retainingUnder, seatAlong, seatedShare, seatsOf, takeHouseOffTop, unseatedSpans, wallsOnTop } from '../wallOnRetaining'
import { wallChange } from '../wallChange'
import { designQuantities } from '../quantities'
import { rateFor } from '../../costs/estimate'
import { emptyCosts } from '../../costs/model'

const L = 'level_ground'
// A 10 × 8 m ring on ground rising 0.2 in 1 to the north, counter-clockwise: the inside is on each wall's left.
const corners: Vec2[] = [
  [2, 5],
  [12, 5],
  [12, 13],
  [2, 13],
]
const ring = (kind: 'retaining' | 'external', t: number, out = 0): Wall[] =>
  corners
    .map((p): Vec2 => [p[0] + (p[0] > 5 ? out : -out), p[1] + (p[1] > 8 ? out : -out)])
    .map((a, i, pts) => ({ id: `${kind}${i}`, level: L, a, b: pts[(i + 1) % 4], thickness: t, kind }))
// The inside levelled to RL 83.6: filled up on the south (downhill) side, cut down on the north.
const retains: Retain[] = [
  { high: 'left', highLevel: 83.6, highBench: 4 },
  { high: 'right', lowLevel: 83.6, lowBench: 5 },
  { high: 'right', lowLevel: 83.6, lowBench: 4 },
  { high: 'right', lowLevel: 83.6, lowBench: 5 },
]
const retaining = () => ring('retaining', 0.2).map((w, i) => ({ ...w, retain: retains[i] }))

function planOf(walls: Wall[], rooms = false): Plan {
  return {
    ...emptyPlan({ e: 1006, n: 1006, rotation: 0, ffl: 83.9 }),
    levels: [{ id: L, name: 'Ground floor', elevation: 0, height: 2.7 }],
    walls,
    rooms: rooms ? [{ id: 'r', level: L, name: 'Living', at: [7, 9] }] : [],
  }
}

let survey: Survey
let terrain: Terrain
beforeAll(() => {
  const doc = parseDxf(planeSurvey())
  survey = buildSurvey(doc, guessRoles(analyzeLayers(doc)))
  terrain = buildTerrain(survey)
})

/** The finished and the natural ground at points on the plan. */
function ground(plan: Plan, pts: Vec2[]): { finished: number; natural: number }[] {
  const earth = earthFrom(terrain.grid, survey.boundary, earthInputs(plan, survey))
  return pts.map(p => {
    const s = toSite(p, plan.placement, survey.origin)
    return { finished: earth.result.grid.sample(s[0], s[1]), natural: terrain.grid.sample(s[0], s[1]) }
  })
}

// A metre outside each side, and round each corner.
const outside: Vec2[] = [
  [7, 3.8],
  [7, 14.2],
  [0.8, 9],
  [13.2, 9],
  [1.2, 4.2],
  [12.8, 4.2],
  [12.8, 13.8],
  [1.2, 13.8],
]

describe('house walls on retaining walls', () => {
  it('are found by where they are: along the line, within the thicker wall', () => {
    const [r] = retaining()
    expect(seatAlong({ a: [2, 5], b: [12, 5], thickness: 0.27 }, r)).toEqual([0, 10])
    // Its outer face on the retaining wall's: still on it.
    expect(seatAlong({ a: [3, 5.035], b: [8, 5.035], thickness: 0.27 }, r)).toEqual([0, 5])
    // Beside it with a gap, across it, or only touching at an end: not on it.
    expect(seatAlong({ a: [2, 5.4], b: [12, 5.4], thickness: 0.27 }, r)).toBeNull()
    expect(seatAlong({ a: [5, 3], b: [5, 7], thickness: 0.27 }, r)).toBeNull()
    expect(seatAlong({ a: [12, 5], b: [16, 5], thickness: 0.27 }, r)).toBeNull()
    const plan = planOf([...retaining(), ...ring('external', 0.27)])
    expect(seatsOf(plan)).toHaveLength(4)
    expect(seatedShare(plan, plan.walls.find(w => w.id === 'external0')!)).toBeCloseTo(1, 6)
    expect(wallsOnTop(plan, 'retaining2').map(w => w.id)).toEqual(['external2'])
    expect(retainingUnder(plan, plan.walls.find(w => w.id === 'external3')!).map(w => w.id)).toEqual(['retaining3'])
  })

  it('leave the ground outside the retaining walls as it was: a whole room on them', () => {
    const before = ground(planOf(retaining()), outside)
    const after = ground(planOf([...retaining(), ...ring('external', 0.27)], true), outside)
    after.forEach((g, i) => expect(g.finished).toBeCloseTo(before[i].finished, 2))
    // And the natural ground it is there.
    after.forEach(g => expect(g.finished).toBeCloseTo(g.natural, 2))
  })

  it('leave it as it was when the house wall is drawn a little off the line, round the corners too', () => {
    const after = ground(planOf([...retaining(), ...ring('external', 0.27, 0.15)], true), outside)
    after.forEach(g => expect(g.finished).toBeCloseTo(g.natural, 2))
  })

  it('a lone wall on one needs no footing of its own: the bank behind stays', () => {
    const plan = planOf([...retaining(), { ...ring('external', 0.27)[0], id: 'lone' }])
    expect(openWallOutlines(plan, L)).toEqual([])
    const after = ground(plan, outside)
    after.forEach(g => expect(g.finished).toBeCloseTo(g.natural, 2))
    // Half on one, half off: only the half off it has a footing.
    const half = planOf([...retaining(), { id: 'half', level: L, a: [7, 5], b: [17, 5], thickness: 0.27, kind: 'external' }])
    expect(unseatedSpans(half, half.walls.at(-1)!)).toEqual([[5, 10]])
    expect(openWallOutlines(half, L)).toHaveLength(1)
  })

  it('the house pad stops at the walls it stands on', () => {
    const plan = planOf([...retaining(), ...ring('external', 0.27)], true)
    const pad = earthworksPlatforms(plan, survey.origin).find(p => p.id === 'pad')!
    expect(pad.stopsAtWalls).toHaveLength(4)
    // Without house walls on them, nothing changes for a pad beside retaining walls.
    const beside = planOf([...retaining(), ...ring('external', 0.27, 1)], true)
    expect(earthworksPlatforms(beside, survey.origin).find(p => p.id === 'pad')!.stopsAtWalls).toBeUndefined()
  })

  it('the tick puts a house wall on top, and takes it off again', () => {
    const plan = planOf(retaining())
    const on = putHouseOnTop(plan, ['retaining0', 'retaining1', 'retaining2', 'retaining3'], 0.27)
    const added = on.walls.filter(w => w.kind === 'external')
    expect(added).toHaveLength(4)
    expect(added.every(w => w.level === L && w.thickness === 0.27)).toBe(true)
    expect(hasHouseOnTop(on, 'retaining0')).toBe(true)
    // A second tick adds nothing.
    expect(putHouseOnTop(on, ['retaining0'], 0.27)).toBe(on)
    const off = takeHouseOffTop({ ...on, openings: [{ id: 'd', wall: added[0].id, kind: 'door', offset: 2, width: 0.9, height: 2.1, sill: 0 }] as Plan['openings'] }, ['retaining0'])
    expect(hasHouseOnTop(off, 'retaining0')).toBe(false)
    expect(off.walls.filter(w => w.kind === 'external')).toHaveLength(3)
    expect(off.openings).toEqual([])
  })

  it('a house wall drawn a little off a retaining wall goes onto it, and the run stays joined', () => {
    let plan = planOf(retaining())
    plan = drawWall(plan, L, [2.1, 5.12], [12.05, 5.1], { kind: 'external', thickness: 0.27 })
    const first = plan.walls.at(-1)!
    expect(first.a).toEqual([2, 5])
    expect(first.b).toEqual([12, 5])
    plan = drawWall(plan, L, [12.05, 5.1], [11.9, 13], { kind: 'external', thickness: 0.27 })
    const second = plan.walls.at(-1)!
    // Its start went to the corner with the first wall's end.
    expect(second.a).toEqual([12, 5])
    expect(second.b).toEqual([12, 13])
    // Far from any retaining wall, a wall stays where it was drawn.
    const free = drawWall(planOf(retaining()), L, [20, 20], [25, 20], { kind: 'external', thickness: 0.27 }).walls.at(-1)!
    expect(free.a).toEqual([20, 20])
  })

  it('the retaining wall rises to the floor under a house wall: the house’s lower wall', () => {
    const plan = planOf([...retaining(), ...ring('external', 0.27)], true)
    const w = plan.walls.find(x => x.id === 'retaining0')!
    const prof = retainingProfile(w, plan, survey.origin, terrain.grid)
    const tops = seatTops(prof, plan)
    expect(tops.every(t => t !== null && Math.abs(t - floorRL(plan, L)) < 1e-9)).toBe(true)
    const bare = planOf(retaining())
    expect(seatTops(retainingProfile(w, bare, survey.origin, terrain.grid), bare).every(t => t === null)).toBe(true)
  })

  it('asks how to finish the open sides once a room closes on them, once; not when every side is on one', () => {
    const reset = (plan: Plan) => {
      usePlan.getState().load(plan)
      useFlow.setState({ ask: null, offer: null, edges: null, picking: null, dismissed: new Set(), later: new Set(), settings: DEFAULT_SETTINGS })
      setFlowGround({ survey, natural: terrain.grid })
    }
    // Three sides on retaining walls, the fourth drawn as a plain outside wall: asked.
    reset(putHouseOnTop(planOf(retaining().slice(1)), ['retaining1', 'retaining2', 'retaining3'], 0.27))
    const before = usePlan.getState().plan!
    usePlan.getState().commit(p => addWall(p, L, [2, 5], [12, 5], { kind: 'external', thickness: 0.27 }))
    // Snapped or not, the south retaining wall is gone, so this side is open.
    wallsPlaced(before, L)
    const e = useFlow.getState().edges
    expect(e).not.toBeNull()
    expect(e!.seated).toBeCloseTo(26, 1)
    expect(e!.open).toBeCloseTo(10, 1)
    answerEdges('walls')
    const ew = earthworksOf(usePlan.getState().plan!)
    expect(ew.edges?.[e!.pad]).toBe('walls')
    expect(ew.edgesAsked).toContain(e!.pad)
    expect(useFlow.getState().edges).toBeNull()
    // Every side on a retaining wall: nothing to ask.
    reset(putHouseOnTop(planOf(retaining()), ['retaining0', 'retaining1', 'retaining2'], 0.27))
    const b2 = usePlan.getState().plan!
    usePlan.getState().commit(p => putHouseOnTop(p, ['retaining3'], 0.27))
    wallsPlaced(b2, L)
    expect(useFlow.getState().edges).toBeNull()
  })
})

describe('a thin retaining wall with a house wall on top', () => {
  // The 150 mm sleeper preset round the ring, a house wall ticked onto the south one.
  const thin = () => putHouseOnTop(planOf(ring('retaining', 0.15).map((w, i) => ({ ...w, retain: retains[i] }))), ['retaining0'], 0.27)

  it('is priced as block on its panel, as Costs prices it', () => {
    const plan = thin()
    const wall = plan.walls.find(w => w.id === 'retaining0')!
    const earth = earthFrom(terrain.grid, survey.boundary, earthInputs(plan, survey))
    const c = wallChange(plan, wall, survey, terrain.grid, earth, emptyCosts())
    expect(c.face).toBeGreaterThan(0)
    expect(c.cost).toBeCloseTo(c.face * rateFor(emptyCosts(), 'retaining-block'), 6)
    const profiles = plan.walls.filter(w => w.kind === 'retaining').map(w => retainingProfile(w, plan, survey.origin, earth.result.grid))
    expect(designQuantities(plan, null, profiles).retaining.block.ids).toEqual(['retaining0'])
  })

  it('puts a copy drawn along it on the block line, where the wall itself is counted', () => {
    const plan = thin()
    const copy: Wall = { ...plan.walls.find(w => w.id === 'retaining0')!, id: 'copy' }
    const twice = { ...plan, walls: [...plan.walls, copy] }
    const earth = earthFrom(terrain.grid, survey.boundary, earthInputs(twice, survey))
    const profiles = twice.walls.filter(w => w.kind === 'retaining').map(w => retainingProfile(w, twice, survey.origin, earth.result.grid))
    const q = designQuantities(twice, null, profiles)
    expect(q.retaining.block).toMatchObject({ count: 2, copies: 1 })
    expect(q.retaining.sleeper.copies).toBeUndefined()
  })
})

describe('House wall on top, offered only where it can be (GROUND-10)', () => {
  it('is offered for a wall beside the house, or one a house wall stands on, and not for one out in the yard', () => {
    const house = ring('external', 0.27)
    const yard: Wall = { id: 'yard', level: L, a: [30, 5], b: [30, 13], thickness: 0.2, kind: 'retaining', retain: { high: 'left' } }
    const plan = planOf([...house, ...retaining(), yard])
    expect(offersHouseOnTop(plan, plan.walls.find(w => w.id === 'retaining0')!)).toBe(true)
    expect(offersHouseOnTop(plan, yard)).toBe(false)
  })
})
