// Best spot on the block, on made-up blocks and a made-up box of a house: a flat block (the middle
// wins), a block flat to the west and steep to the east (the flat side wins), spots the house
// doesn't fit, three different spots, and the sample block with its setbacks from the checks.

import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import { balancingShift, evaluateEarthworks, prepareEarthworks } from '../../lib/earthworks'
import { Heightfield } from '../../lib/terrain'
import { site } from '../../checks/__tests__/sample'
import { checksFor } from '../../checks/useChecks'
import { earthworksOf, normalizePlan, type Area, type Plan, type Wall } from '../../plan/model'
import { moveHouse } from '../../plan/moveHouse'
import { earthworksPlatforms } from '../../plan/platforms'
import { earthworksBarriers } from '../../plan/__tests__/helpers'
import { maxRectangle, placementAt, quickBalance, scoreSpot, spotEarth, spotPlan, spotSetup, type SpotScore } from '../score'
import { bestDistinct, distinct, findBestSpots } from '../search'
import { garageFloor } from '../../plan/__tests__/fixtures'

const L = 'level_ground'

/** A 10 m × 8 m box with a living room whose window faces up the house frame (north at no turn). */
function boxHouse(w = 10, d = 8): Plan {
  const pts: Vec2[] = [
    [0, 0],
    [w, 0],
    [w, d],
    [0, d],
  ]
  const walls: Wall[] = pts.map((a, i) => ({ id: `w${i}`, level: L, a, b: pts[(i + 1) % 4], thickness: 0.27, kind: 'external' }))
  return normalizePlan({
    version: 1,
    levels: [{ id: L, name: 'Ground floor', elevation: 0, height: 2.7 }],
    walls,
    openings: [{ id: 'win', wall: 'w2', kind: 'window', offset: w / 2 - 1, width: 2, height: 1.2, sill: 0.9, flipHinge: false, flipSwing: false }],
    rooms: [{ id: 'r1', level: L, name: 'Living', at: [w / 2, d / 2] }],
    areas: [],
    roofs: [],
    stairs: [],
    furniture: [],
    placement: { e: 1000, n: 1000, rotation: 0, ffl: 50 },
  })
}

const ORIGIN: Vec2 = [1000, 1000]

/** A rectangular block w × d (local frame from 0, 0), with the ground from `z`. */
function block(w: number, d: number, z: (x: number, y: number) => number) {
  const cell = 0.5
  const nx = Math.ceil((w + 4) / cell) + 1
  const ny = Math.ceil((d + 4) / cell) + 1
  const zs = new Float32Array(nx * ny)
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) zs[j * nx + i] = z(-2 + i * cell, -2 + j * cell)
  const boundary: Vec2[] = [
    [0, 0],
    [w, 0],
    [w, d],
    [0, d],
  ]
  return { survey: { origin: ORIGIN, boundary }, natural: new Heightfield(-2, -2, cell, nx, ny, zs) }
}

const flat = () => block(30, 30, () => 50)
// Flat to the west of x = 20, then rising 1 in 3 to the east.
const sloped = () => block(40, 20, x => 50 + Math.max(0, x - 20) * 0.3)

const part = (s: SpotScore, key: string) => s.parts.find(p => p.key === key)!.score

describe('the scorer', () => {
  it('on a flat block puts the house in the middle, square, with the living room to the north', async () => {
    const b = flat()
    const setup = spotSetup({ plan: boxHouse(), ...b })!
    const r = (await findBestSpots(setup, { step: 1 }))!
    const best = r.top[0]
    expect(Math.hypot(best.at[0] - 15, best.at[1] - 15)).toBeLessThan(0.5)
    expect(best.rotation).toBe(0)
    expect(part(best, 'north')).toBe(100)
    // Flat: no earthworks to speak of, no wall, and a big yard.
    expect(best.cut + best.fill).toBeLessThan(1)
    expect(part(best, 'walls')).toBe(100)
    expect(part(best, 'yard')).toBe(100)
    // Every part says what it found.
    for (const p of best.parts) expect(p.words.length).toBeGreaterThan(10)
  })

  it('on a sloped block picks the flat end, where the earthworks are least', async () => {
    const b = sloped()
    const setup = spotSetup({ plan: boxHouse(), ...b })!
    const r = (await findBestSpots(setup, { step: 1 }))!
    expect(r.top[0].at[0]).toBeLessThan(16)
    const east = scoreSpot(setup, [33, 10], 0) as SpotScore
    expect('total' in east).toBe(true)
    expect(east.cut + east.fill).toBeGreaterThan(r.top[0].cut + r.top[0].fill + 20)
    expect(part(east, 'earth')).toBeLessThan(part(r.top[0], 'earth'))
    // The floor follows the ground: higher up the slope.
    expect(east.floor).toBeGreaterThan(r.top[0].floor)
  })

  it('leaves out spots the house doesn’t fit: over the boundary, or closer than the setbacks', async () => {
    const b = flat()
    const setup = spotSetup({ plan: boxHouse(), ...b })!
    expect(scoreSpot(setup, [2, 15], 0)).toEqual({ fits: false, why: 'outside' })
    // 5.5 m from the middle to the west wall's outside: 0.4 m from the boundary, inside the 0.9 m kept without a street side.
    expect(scoreSpot(setup, [5.4, 15], 0)).toEqual({ fits: false, why: 'setback' })
    const r = (await findBestSpots(setup, { step: 1 }))!
    const at = (x: number, y: number) => r.heat.cells.find(c => Math.hypot(c.at[0] - x, c.at[1] - y) < 0.01)!
    expect(at(1, 1).score).toBeNull()
    expect(at(15, 15).score).not.toBeNull()
    expect(r.heat.cells.some(c => c.score === null) && r.heat.cells.some(c => c.score !== null)).toBe(true)
    // A house bigger than the block fits nowhere.
    const none = (await findBestSpots(spotSetup({ plan: boxHouse(40, 40), ...b })!, { step: 2 }))!
    expect(none.top).toEqual([])
    expect(none.heat.cells.every(c => c.score === null)).toBe(true)
  })

  it('returns three different spots, best first', async () => {
    const setup = spotSetup({ plan: boxHouse(), ...flat() })!
    const r = (await findBestSpots(setup, { step: 1 }))!
    expect(r.top).toHaveLength(3)
    expect(r.top[0].total).toBeGreaterThanOrEqual(r.top[1].total)
    expect(r.top[1].total).toBeGreaterThanOrEqual(r.top[2].total)
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) expect(distinct(r.top[i], r.top[j])).toBe(true)
    // The same spot twice is kept once.
    expect(bestDistinct([r.top[0], { ...r.top[0], total: r.top[0].total - 1 }], 3)).toHaveLength(1)
  })

  it('can be stopped, and reports its progress', async () => {
    const setup = spotSetup({ plan: boxHouse(), ...flat() })!
    const seen: number[] = []
    let n = 0
    const r = await findBestSpots(setup, { step: 0.5, sliceMs: 0, onProgress: p => seen.push(p), cancelled: () => ++n > 3 })
    expect(r).toBeNull()
    expect(seen.length).toBeGreaterThan(0)
    expect(seen.every(p => p >= 0 && p <= 1)).toBe(true)
  })

  it('balances cut and fill as the earthworks’ own balance does, to the 50 mm the floor is set to', () => {
    const b = sloped()
    const setup = spotSetup({ plan: boxHouse(), ...b })!
    const pl = placementAt(setup, [22, 10], 0, 50)
    const e = spotEarth(setup, pl)
    const prep = prepareEarthworks(setup.coarse, b.survey.boundary, e.platforms, setup.opts)
    const exact = balancingShift(prep)!
    expect(Math.abs(quickBalance(prep, 80)! - exact)).toBeLessThan(0.03)
    expect(e.balanced).toBe(true)
  })

  it('measures the backyard as the largest open rectangle at least so wide', () => {
    // 6 × 4 open, with a 1-wide strip of 6 more beside it.
    const nx = 7
    const ny = 10
    const open = new Uint8Array(nx * ny)
    for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) open[j * nx + i] = 1
    for (let j = 4; j < 10; j++) open[j * nx] = 1
    expect(maxRectangle(open, nx, ny, 1)).toBe(24)
    expect(maxRectangle(open, nx, ny, 5)).toBe(0)
  })
})

describe('outdoor slabs, as Move the house here leaves them', () => {
  // A block rising 1 in 5 to the north, the house's floor at RL 50.9, and a 6 × 6 m shed slab at RL
  // 56.6 at the back that touches nothing: a move leaves it where it is. A patio slab against the
  // house's east wall goes with it.
  const b = block(30, 40, (_x, y) => 50 + y / 5)
  const shed: Area = { id: 'shed', level: L, name: 'Shed', kind: 'slab', pts: [[2, 30], [8, 30], [8, 36], [2, 36]], rl: 56.6 }
  const patio: Area = { id: 'patio', level: L, name: 'Patio', kind: 'slab', pts: [[10, 2], [13, 2], [13, 6], [10, 6]] }
  const plan = (areas: Area[]): Plan => ({ ...boxHouse(), areas, placement: { e: 1000, n: 1000, rotation: 0, ffl: 50.9 } })
  /** The spot's own earthworks, and the same coarse earthworks for the plan Move the house here makes there. */
  const both = (p: Plan, at: Vec2) => {
    const setup = spotSetup({ plan: p, ...b })!
    const s = scoreSpot(setup, at, 0) as SpotScore
    const moved = moveHouse(p, spotPlan(p, s).placement, b.survey).plan
    const r = evaluateEarthworks(prepareEarthworks(setup.coarse, b.survey.boundary, earthworksPlatforms(moved, ORIGIN), earthworksOf(moved), earthworksBarriers(moved, ORIGIN)))
    return { s, earth: spotEarth(setup, placementAt(setup, at, 0, 50.9)), moved: r }
  }

  it('scores each spot with the shed slab left where it is, as the move leaves it', () => {
    // 8 m east and 14 m north of where the house is now: carried along, the slab would be off the block.
    const { s, earth, moved } = both(plan([shed, patio]), [13, 18])
    expect(s.cut).toBeCloseTo(moved.cut, 6)
    expect(s.fill).toBeCloseTo(moved.fill, 6)
    expect(Math.round(s.cut)).toBe(93)
    expect(s.parts[0].words).toMatch(/^Digs about 93 m³ and fills 97 m³/)
    // The shed's levelled ground stays put at its own level; the patio's goes with the house.
    const pf = (id: string) => earth.platforms.find(p => p.id === `slab:${id}`)!
    expect(pf('shed').include[0]).toEqual(shed.pts)
    expect(pf('shed').level).toBeCloseTo(56.6 - 0.1, 6)
    expect(pf('patio').include[0][0]).toEqual([18, 16])
  })

  it('agrees with the moved plan at every spot', () => {
    for (const at of [[15, 15], [20, 10], [10, 25]] as Vec2[]) {
      const { s, moved } = both(plan([shed]), at)
      expect(s.cut, JSON.stringify(at)).toBeCloseTo(moved.cut, 6)
      expect(s.fill, JSON.stringify(at)).toBeCloseTo(moved.fill, 6)
    }
  })
})

describe('on the sample block, with the checks’ own setbacks', () => {
  it('keeps every spot it picks clear of the setback checks', async () => {
    const s = site()
    const plan = normalizePlan({ ...garageFloor(), placement: { e: 5006, n: 8004, rotation: 0, ffl: 45.5 }, checks: { pathway: 'cdc', frontEdge: 0, battleAxe: false } })
    const setup = spotSetup({ plan, survey: s.survey, natural: s.terrain.grid, terrain: s.terrain })!
    expect(setup.measures).not.toBeNull()
    const r = (await findBestSpots(setup))!
    expect(r.top.length).toBe(3)
    for (const spot of r.top) {
      expect(spot.checked).toBe(true)
      const rows = checksFor({ plan: spotPlan(plan, spot), survey: s.survey, terrain: s.terrain, earth: null }).results
      expect(rows.filter(x => /^hc-(front|side|rear)$/.test(x.id) && x.status === 'fail')).toEqual([])
    }
  }, 60000)
})
