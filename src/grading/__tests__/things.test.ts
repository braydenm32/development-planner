// Design › Ground › Cut and fill's list of levelled things (src/grading/things.ts): each house pad per level,
// each slab, painted area, driveway, pool or tank, with its own cut and fill adding up to the
// totals. On the made-up example (a split level with a driveway), and a made-up block with a pool.

import { describe, expect, it } from 'vitest'
import { parseProjectFile } from '../../share/project'
import { exampleProjectText } from '../../example/exampleProject'
import { readSite } from '../../safety/files'
import { housePadRL } from '../../plan/platforms'
import { emptyPlan, sortedLevels } from '../../plan/model'
import { defaultPlacement } from '../../plan/placement'
import { withStreetSide } from '../../plan/streetSide'
import { sketchSurvey } from '../../start/sketch'
import { starterById } from '../../starters/houses'
import { placeStarter } from '../../starters/place'
import { earthFrom, earthInputs } from '../../plan/useEarthworks'
import { Heightfield } from '../../lib/terrain'
import type { Vec2 } from '../../lib/geom'
import { newFurniture } from '../../plan/furniture'
import { addRoom, addWall } from '../../plan/ops'
import { pieceVolumes } from '../groundPieceList'
import { levelledThings, removePainted } from '../things'

const opened = parseProjectFile(exampleProjectText())
const site = readSite(opened.survey)
const plan = opened.plan
const earth = earthFrom(site.terrain.grid, site.survey.boundary, earthInputs(plan, site.survey))

describe('what is levelled', () => {
  const things = levelledThings(plan, earth)

  it('lists a pad for each level on the ground, named after it, with its own RL', () => {
    // The split starter with its upper level on a slab of its own, on a made-up block rising 3 m.
    const s = readSite(sketchSurvey({ width: 20, depth: 40, fall: 3, street: 'S' }))
    const empty = withStreetSide(emptyPlan(defaultPlacement(s.survey, s.terrain)), s.survey.boundary, 'S')
    const placed = placeStarter(empty, starterById('split-3')!.plan, s, 'replace').plan
    const levels = sortedLevels(placed)
    const split = { ...placed, levels: placed.levels.map(l => (l.id === levels[1].id ? { ...l, floorType: 'slab' as const } : l)) }
    const pads = levelledThings(split, earthFrom(s.terrain.grid, s.survey.boundary, earthInputs(split, s.survey))).filter(t => t.kind === 'pad')
    expect(pads.map(p => p.name)).toEqual(levels.map(l => `${l.name} pad`))
    pads.forEach((p, i) => expect(p.rl).toBeCloseTo(housePadRL(split, levels[i].id), 9))
    expect(pads[1].rl! - pads[0].rl!).toBeGreaterThan(0.5)
    expect(pads.every(p => p.choice)).toBe(true)
  })

  it('gives the dig under a floor on piers only its cut: fill it caps is the pad’s', () => {
    const piers = things.find(t => t.kind === 'piers')
    if (piers) expect(piers.fill).toBeLessThan(0.05)
  })

  it('shows the example’s upper level’s ground, the level ground beside its step wall, with its RL', () => {
    const benches = things.filter(t => t.kind === 'bench')
    // The step wall's upper side is levelled to the upper level's pad: RL 45.98 since the builder
    // defaults re-balanced the example's floor (it was 46.02).
    const upper = sortedLevels(plan)[1]
    expect(housePadRL(plan, upper.id)).toBeCloseTo(45.98, 6)
    expect(benches.some(b => Math.abs((b.rl ?? 0) - housePadRL(plan, upper.id)) < 1e-6)).toBe(true)
  })

  it('gives the driveway its own share, with no edge choice, and the shares add up to the totals', () => {
    const drive = things.find(t => t.kind === 'driveway')!
    expect(drive.name).toBe('Driveway “Driveway”')
    expect(drive.cut + drive.fill).toBeGreaterThan(0.5)
    expect(drive.choice).toBe(false)
    const cut = things.reduce((s, t) => s + t.cut, 0)
    const fill = things.reduce((s, t) => s + t.fill, 0)
    expect(cut).toBeCloseTo(earth.result.cut, 6)
    expect(fill).toBeCloseTo(earth.result.fill, 6)
  })

  it('takes a painted area away in one step', () => {
    const painted = { ...plan, grading: { cell: 0.5, areas: [{ id: 'g1', mode: 'cut' as const, rl: 45, rows: [[0, 0, 3] as [number, number, number]] }] } }
    expect(removePainted(painted, 'g1').grading).toBeUndefined()
    expect(removePainted(plan, 'nothing')).toBe(plan)
  })
})

describe('a pool set in the ground', () => {
  // A made-up 20 × 40 m block rising 1 in 10 to the north, a 10 × 8 m house 22 m back, and a
  // pool in front of it: the working room dug round the pool and backfilled is the pool's own.
  const boundary: Vec2[] = [
    [0, 0],
    [20, 0],
    [20, 40],
    [0, 40],
  ]
  const survey = { origin: [1000, 2000] as Vec2, boundary }
  const z = new Float32Array(90 * 170)
  for (let j = 0; j < 170; j++) for (let i = 0; i < 90; i++) z[j * 90 + i] = 80 + 0.1 * (-1.125 + j * 0.25)
  const slope = new Heightfield(-1.125, -1.125, 0.25, 90, 170, z)
  let house = emptyPlan({ e: 1005, n: 2022, rotation: 0, ffl: 82 })
  const c: Vec2[] = [
    [0, 0],
    [10, 0],
    [10, 8],
    [0, 8],
  ]
  for (let i = 0; i < 4; i++) house = addWall(house, 'level_ground', c[i], c[(i + 1) % 4], { kind: 'external', thickness: 0.27 })
  house = addRoom(house, 'level_ground', [5, 4], 'Living')
  const pool = newFurniture('pool', 'level_ground', [5, -6])!
  const withPool = { ...house, furniture: [pool] }
  const poolEarth = earthFrom(slope, boundary, earthInputs(withPool, survey))
  const rows = levelledThings(withPool, poolEarth)

  it('adds up to the totals, the working room round it in its own row', () => {
    const cut = rows.reduce((s, t) => s + t.cut, 0)
    const fill = rows.reduce((s, t) => s + t.fill, 0)
    expect(cut).toBeCloseTo(poolEarth.result.cut, 6)
    expect(fill).toBeCloseTo(poolEarth.result.fill, 6)
    // 0.3 m of working room round the 7 × 3.5 m pool, as deep as its dig (1.7 m): dug, then filled back.
    const room = (2 * (7 + 3.5) * 0.3 + 4 * 0.3 * 0.3) * 1.7
    const hole = rows.find(t => t.id === `piece:${pool.id}`)!
    // Its footprint dug 1.7 m on average (its coping at the mean ground), and the working room.
    expect(hole.cut).toBeCloseTo(24.5 * 1.7 + room, 2)
    expect(hole.fill).toBeCloseTo(room, 6)
  })

  it('lists the level paving round it as the paving, straight after its hole', () => {
    const mine = rows.filter(t => t.of === pool.id)
    expect(mine.map(t => [t.kind, t.name])).toEqual([
      ['piece', 'Pool’s hole'],
      ['surround', 'Level paving round the pool'],
    ])
    // The paving is level with the coping, at the mean ground under the pool (y = 16 on the block).
    expect(mine[1].rl).toBeCloseTo(81.6, 2)
    expect(mine[1].choice).toBe(false)
    // The two together are the pool's own dig, as Pools and tanks shows it.
    const own = pieceVolumes(poolEarth, pool)!
    expect(mine.reduce((s, t) => s + t.cut, 0)).toBeCloseTo(own.cut, 2)
    expect(mine.reduce((s, t) => s + t.fill, 0)).toBeCloseTo(own.fill, 2)
  })
})
