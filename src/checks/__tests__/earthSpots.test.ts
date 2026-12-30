// The earthworks checks say what moves the ground and where: the closest works to the boundary,
// the highest fill outside the house and the deepest cut, each traced to the part of the design
// that makes it (a level's slab pad, a driveway built to its levels, a slab, a retaining wall's
// level ground, painted ground), on the made-up sample block.

import { describe, expect, it } from 'vitest'
import { evaluateEarthworks, groundSourceAt, prepareEarthworks } from '../../lib/earthworks'
import { Heightfield } from '../../lib/terrain'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { normalizePlan, toSite, type Plan, type Wall } from '../../plan/model'
import { earthFrom, earthInputs } from '../../plan/useEarthworks'
import { measure } from '../measure'
import { retainingProfiles } from '../../plan/retaining'
import { earthSource } from '../earthSources'
import { newFurniture } from '../../plan/furniture'
import { levelsOf, pieceBed } from '../../plan/groundPieces'
import { designQuantities } from '../../plan/quantities'
import { estimate } from '../../costs/estimate'
import { emptyCosts } from '../../costs/model'
import { runChecks } from '../rules'
import { encroachment } from '../trees'
import { fixOf, targetOf } from '../targets'
import { L0, PLACEMENT, site } from './sample'

const s = site()
const base = (): Plan => normalizePlan({ ...garageFloor(), areas: [], placement: PLACEMENT, checks: { pathway: 'cdc', battleAxe: true } })
const ground = (plan: Plan, x: number, y: number) => {
  const q = toSite([x, y], plan.placement, s.survey.origin)
  return s.terrain.grid.sample(q[0], q[1])
}

function run(plan: Plan) {
  const earth = earthFrom(s.terrain.grid, s.survey.boundary, earthInputs(plan, s.survey))
  const ms = measure({ plan, survey: s.survey, terrain: s.terrain, earth })
  const rs = runChecks(ms, 'cdc')
  return { ms, earth, r: (id: string) => rs.find(x => x.id === id)! }
}

/** A driveway from the garage west to the west boundary (the sample house sits 6 m in from it). */
function withDrive(plan: Plan, levels: boolean): Plan {
  const street = ground(plan, -6, 7.5) - 0.4
  return {
    ...plan,
    areas: [
      ...plan.areas,
      { id: 'drv', level: L0, name: 'Drive', kind: 'driveway', pts: [[-6.2, 5], [0, 5], [0, 10], [-6.2, 10]], ...(levels ? { drive: { street: { rl: street, from: 'typed' }, garage: 'slab' } } : {}) },
    ],
  }
}

/** A second level beside the house, on the ground, 1.2 m higher: a split level with its own slab. */
function withSplit(plan: Plan): Plan {
  const L2 = 'lv_split'
  const pts: [number, number][] = [[10, 0.15], [15, 0.15], [15, 10], [10, 10]]
  const walls: Wall[] = pts.map((a, i) => ({ id: `sp${i}`, level: L2, a, b: pts[(i + 1) % 4], thickness: 0.3, kind: 'external' }))
  return normalizePlan({ ...plan, levels: [...plan.levels, { id: L2, name: 'Upper split', elevation: 1.2, height: 2.7, floorType: 'slab' }], walls: [...plan.walls, ...walls], floorsByLevel: true })
}

describe('what moves the ground', () => {
  it('names the platform and side at a node: its level ground, its cut batter, its fill batter', () => {
    // A 10 m slope rising 1 in 2 to the east, a platform at RL 2 over x 4..6, batters 1 in 4.
    const n = 41
    const z = new Float32Array(n * n)
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) z[j * n + i] = i * 0.125
    const grid = new Heightfield(0, 0, 0.25, n, n, z)
    const prep = prepareEarthworks(grid, [[0, 0], [10, 0], [10, 10], [0, 10]], [{ id: 'p', include: [[[4, 0], [6, 0], [6, 10], [4, 10]]], exclude: [], level: 2, fill: true }], { margin: 0, cutBatter: 4, fillBatter: 4 })
    const at = (x: number) => groundSourceAt(prep, 20 * n + Math.round(x / 0.25))
    expect(at(5)).toEqual({ platform: 0, how: 'level' })
    expect(at(7)).toEqual({ platform: 0, how: 'cut' })
    expect(at(3)).toEqual({ platform: 0, how: 'fill' })
    expect(evaluateEarthworks(prep).cut).toBeGreaterThan(0)
  })

  it('leaves a driveway built to its levels out of the earthworks rows: one beside a side boundary passes', () => {
    // The drive runs to the west boundary, its batters within 1 m of it: this row used to fail on the drive alone.
    const plan = withDrive(base(), true)
    const { ms, earth, r } = run(plan)
    const alone = run(base())
    const works = r('hc-works-boundary')
    expect(works.status).toBe('pass')
    expect(works.status).toBe(alone.r('hc-works-boundary').status)
    expect(works.note).toMatch(/Drives aren’t counted here/)
    expect(ms.drivesLeftOut).toBe(true)
    // The rows measure the rest exactly as without the drive...
    expect(ms.earth?.closestWorks ?? null).toBe(alone.ms.earth?.closestWorks ?? null)
    for (const id of ['hc-cut', 'hc-fill', 'hc-retaining']) {
      expect(r(id).status).toBe(alone.r(id).status)
      expect(r(id).note).toMatch(/Drives aren’t counted here/)
    }
    // ...while the drive is still graded in the cut and fill the volumes, 3D and the drive's own rows read.
    const none = earthFrom(s.terrain.grid, s.survey.boundary, earthInputs(base(), s.survey))
    expect(earth.result.cut + earth.result.fill).toBeGreaterThan(none.result.cut + none.result.fill + 0.5)
    expect(earth.platforms.some(p => p.id === 'drv')).toBe(true)
    expect(ms.drives[0]?.built).toBe(true)
    // A plan with no drive says nothing about drives.
    expect(alone.ms.drivesLeftOut).toBeUndefined()
    expect(alone.r('hc-works-boundary').note ?? '').not.toMatch(/Drives/)
  })

  it('says what a wall beside the drive holds back with the drive’s cut, the figure the strip and the wall list give', () => {
    // A retaining wall along the drive's south edge: the drive is cut and filled against it.
    const rw: Wall = { id: 'rw', level: L0, a: [-6, 5], b: [-0.5, 5], thickness: 0.2, kind: 'retaining', retain: { high: 'left' } }
    const plan = withDrive({ ...base(), walls: [...base().walls, rw] }, true)
    const { ms, earth, r } = run(plan)
    const wall = ms.walls.find(w => w.id === 'rw')!
    // The rows leave the drive's works out; built, the wall holds back more.
    expect(wall.heightWithLeftOut).toBeGreaterThan(wall.height + 0.3)
    expect(wall.heightWithLeftOut).toBeCloseTo(Math.max(...retainingProfiles(plan, s.survey.origin, earth.result.grid).filter(p => p.wall.id === 'rw').map(p => p.maxHeight)), 9)
    const row = r('hc-retaining')
    expect(row.value).toContain(`; ${wall.heightWithLeftOut!.toFixed(2)} m with the drive’s own cut and fill, not counted here`)
    expect(row.note).toMatch(/With the drive’s own cut and fill counted, .* holds back .* the figure the strip and Design › Ground › Retaining walls give/)
    // With no drive, nothing to say.
    const bare = run({ ...base(), walls: [...base().walls, rw] })
    expect(bare.ms.walls.find(w => w.id === 'rw')!.heightWithLeftOut).toBeUndefined()
    expect(bare.r('hc-retaining').value).not.toMatch(/not counted here/)
  })

  it('leaves a driveway without levels, short of the house, out: it follows the ground', () => {
    // Stopping 3 m short of the garage, neither end has a level: nothing is cut or filled for it.
    const plan = withDrive(base(), false)
    const short = { ...plan, areas: plan.areas.map(a => (a.id === 'drv' ? { ...a, pts: a.pts.map(p => [Math.min(p[0], -3), p[1]] as [number, number]) } : a)) }
    expect(run(short).r('hc-works-boundary').status).toBe('pass')
  })

  it('grades a driveway that runs up to the garage to meet its slab (DB-13), and the boundary row still leaves it out', () => {
    const { ms, earth, r } = run(withDrive(base(), false))
    expect(earth.platforms.some(p => p.id === 'drv')).toBe(true)
    expect(r('hc-works-boundary').status).toBe('pass')
    expect(ms.drivesLeftOut).toBe(true)
  })

  it('still fails a row the house’s own pad breaks when a drive is there too, and names the pad', () => {
    const { ms, r } = run(withSplit(withDrive(base(), true)))
    const works = r('hc-works-boundary')
    expect(works.status).toBe('fail')
    expect(r('hc-fill').status).toBe('fail')
    const near = ms.earth!.nearBoundary
    expect(near.length).toBeGreaterThan(0)
    expect(near.map(x => x.source.kind)).not.toContain('driveway')
    expect(near.map(x => x.d)).toEqual([...near.map(x => x.d)].sort((a, b) => a - b))
    expect(ms.earth!.closestAt!.source).toMatchObject({ kind: 'pad' })
    expect(works.note).toMatch(/Upper split floor's slab pad/)
    expect(works.note).toMatch(/Drives aren’t counted here/)
    // The pin is at the pad's spot, with the boundary edge and the gap to it.
    const t = targetOf(works, ms)!
    expect(t.at).toEqual(ms.earth!.closestAt!.at)
    expect(t.gaps[0][1]).toEqual(ms.earth!.closestAt!.boundary)
    // The same numbers as the pad alone.
    const alone = run(withSplit(base())).ms.earth!
    expect(ms.earth!.closestWorks).toBeCloseTo(alone.closestWorks!, 6)
    expect(ms.earth!.fillOutside).toBeCloseTo(alone.fillOutside, 6)
  })

  it('counts fill under a split level’s own slab as under the house, not outside it', () => {
    // Vertical edges (retaining walls at the slabs' edges), so any fill outside a floor is the house's own.
    const vertical = (p: Plan): Plan => ({ ...p, earthworks: { margin: 0, cutBatter: 0, fillBatter: 0, subfloor: 0.4 } })
    const alone = run(vertical(base())).ms.earth!
    const split = run(vertical(withSplit(base()))).ms.earth!
    // The split level's slab is filled well over a metre above the ground...
    expect(split.maxFill).toBeGreaterThan(1)
    // ...but it's under the house, so the fill outside is no more than the house alone has.
    expect(split.fillOutside).toBeCloseTo(alone.fillOutside, 2)
  })

  it('says which pad a fill outside the house belongs to: its margin past the walls, or its batter', () => {
    const { ms, r } = run(withSplit(base()))
    const fill = r('hc-fill')
    expect(fill.status).toBe('fail')
    expect(ms.earth!.fillOutsideAt!.source).toMatchObject({ kind: 'pad' })
    expect(fill.note).toMatch(/Upper split floor's slab pad/)
    expect(targetOf(fill, ms)!.at).toEqual(ms.earth!.fillOutsideAt!.at)
  })
})

/** A pool beside the house's west side, turned so it runs north–south, 0.75 m from the west boundary: its pit would break the boundary row. */
function withPool(plan: Plan, sits: 'in' | 'above' = 'in'): Plan {
  const f = newFurniture('pool', L0, [-3.5, 6], 90)!
  return { ...plan, furniture: [...plan.furniture, { ...f, ground: { sits } }] }
}

describe('pools and tanks in the earthworks', () => {
  it('leaves an in-ground pool out of the earthworks rows, but keeps it in the volumes and the costs', () => {
    const { ms, earth, r } = run(withPool(base()))
    const alone = run(base())
    expect(earth.platforms.some(p => p.id?.startsWith('piece:'))).toBe(true)
    expect(ms.piecesLeftOut).toBe(true)
    expect(ms.drivesLeftOut).toBeUndefined()
    for (const id of ['hc-works-boundary', 'hc-cut', 'hc-fill', 'hc-retaining']) {
      expect(r(id).status, id).toBe(alone.r(id).status)
      expect(r(id).note, id).toMatch(/Pools and tanks aren’t counted here/)
    }
    expect(ms.earth?.closestWorks ?? null).toBe(alone.ms.earth?.closestWorks ?? null)
    expect(ms.earth!.cutOutside).toBeCloseTo(alone.ms.earth!.cutOutside, 6)
    // Dug down to its floor, 1.5 m under its coping, and 0.2 m under that for its shell's floor, on top of the house's own cut.
    const pool = withPool(base()).furniture.at(-1)!
    const lv = levelsOf(withPool(base()), pool, s.survey.origin, s.terrain.grid)!
    const mid = toSite(pool.at, PLACEMENT, s.survey.origin)
    expect(lv.sits === 'in' && earth.result.grid.sample(mid[0], mid[1])).toBeCloseTo(lv.sits === 'in' ? lv.floor - pieceBed('pool') : 0, 3)
    expect(earth.result.cut - alone.earth.result.cut).toBeGreaterThan(10)
    // The estimate's dig-out line is the volume the strip and Cut & fill show.
    const est = estimate(designQuantities(withPool(base()), earth.result, []), emptyCosts())
    expect(est.lines.find(l => l.id === 'cut')!.qty).toBe(earth.result.cut)
    // Without a pool, nothing is said about pools.
    expect(alone.ms.piecesLeftOut).toBeUndefined()
    expect(alone.r('hc-works-boundary').note ?? '').not.toMatch(/Pools/)
  })

  it('leaves an above-ground pool’s base out too', () => {
    const { ms, earth, r } = run(withPool(base(), 'above'))
    expect(earth.result.cut + earth.result.fill).toBeGreaterThan(run(base()).earth.result.cut + run(base()).earth.result.fill + 1)
    expect(ms.piecesLeftOut).toBe(true)
    expect(r('hc-works-boundary').status).toBe(run(base()).r('hc-works-boundary').status)
  })

  it('still fails a row the house’s own pad breaks when a pool is there too', () => {
    const { ms, r } = run(withSplit(withPool(base())))
    expect(r('hc-works-boundary').status).toBe('fail')
    expect(r('hc-fill').status).toBe('fail')
    expect(ms.earth!.closestAt!.source).toMatchObject({ kind: 'pad' })
    const alone = run(withSplit(base())).ms.earth!
    expect(ms.earth!.closestWorks).toBeCloseTo(alone.closestWorks!, 6)
    expect(ms.earth!.fillOutside).toBeCloseTo(alone.fillOutside, 6)
  })

  it('still counts a pool dug inside a tree’s protection zone in that tree’s check', () => {
    // A made-up tree 2 m north of the pool's end: the dig is cut and fill inside its zone.
    const tree = { id: 't', label: 'Gum', at: toSite([-3.5, 12], PLACEMENT, s.survey.origin), trunk: 0.4, remove: false }
    const check = (plan: Plan) => {
      const earth = earthFrom(s.terrain.grid, s.survey.boundary, earthInputs(plan, s.survey))
      const ms = measure({ plan, survey: s.survey, terrain: s.terrain, earth, trees: [tree] })
      return { share: encroachment(tree, ms).share, row: runChecks(ms, 'cdc').find(x => x.id === 'tree:t')! }
    }
    const alone = check(base())
    const pool = check(withPool(base()))
    expect(pool.share).toBeGreaterThan(alone.share + 0.02)
    expect(pool.row.status).not.toBe('pass')
    expect(pool.row.value).toMatch(/% of its .* protection zone/)
  })

  it('names the hole dug for a pool', () => {
    expect(earthSource(withPool(base()), `piece:${withPool(base()).furniture.at(-1)!.id}`, 'level').name).toBe('the hole dug for the pool')
  })
})

describe('where to fix it', () => {
  it('sends works too near the boundary to Retaining walls, where its words say a wall or a move is worked out', () => {
    expect(fixOf(run(withSplit(base())).r('hc-works-boundary'))?.where).toBe('Design › Ground › Retaining walls')
  })

  it('sends too much fill to Place, where its words say to lower the floor', () => {
    const fill = run(withSplit(base())).r('hc-fill')
    expect(fill.status).toBe('fail')
    expect(fill.note).toContain('Design › Ground › Place')
    expect(fixOf(fill)).toMatchObject({ item: 'place', where: 'Design › Ground › Place' })
  })
})
