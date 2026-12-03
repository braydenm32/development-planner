// A driveway on a battle-axe lot (made-up blocks): it bends across an apron from the garage door
// and runs down the access handle to the street. Its street end is the end of the handle, where
// the crossing checks are judged, and its grade is read along its whole length. Where the survey
// leaves the handle out, the person says how far on the street is.

import { describe, expect, it } from 'vitest'
import { analyseDrive, crossingStandard, driveChecks } from '../../checks/crossing'
import { sweptChecks } from '../../checks/swept'
import type { Surface } from '../../lib/drape'
import { evaluateEarthworks, prepareEarthworks } from '../../lib/earthworks'
import { pathLength, type Vec2 } from '../../lib/geom'
import { Heightfield } from '../../lib/terrain'
import { driveLines } from '../crossing'
import { accessHandle } from '../drivePath'
import { driveEndPoints, driveGround, drivewayPlatforms } from '../driveway'
import { earthworksOf, emptyPlan, type Area, type Opening, type Plan } from '../model'
import { moveHouse } from '../moveHouse'
import { addRoom, addWall } from '../ops'
import { earthworksPlatforms } from '../platforms'
import { DESIGN_CARS, sweptPath, sweptSite } from '../swept'

const origin: Vec2 = [2000, 3000]
const L = 'level_ground'

/** The lot 20 m by 25 m (y 30 to 55) behind the lot in front, with a 4 m handle (x 8 to 12) running 30 m down to the street at y 0. */
const withHandle: Vec2[] = [
  [8, 0],
  [12, 0],
  [12, 30],
  [20, 30],
  [20, 55],
  [0, 55],
  [0, 30],
  [8, 30],
]
/** The same lot as a survey that leaves the handle out: its front side (edge 0) faces the lot in front. */
const noHandle: Vec2[] = [
  [0, 30],
  [20, 30],
  [20, 55],
  [0, 55],
]

/** Ground rising 1 in 10 to the north, from RL 50 at the street. */
const north: Surface = { cell: 0.5, sample: (_x, y) => 50 + 0.1 * y }

/**
 * A 10 m by 8 m house on the lot (x 5 to 15, y 40 to 48) with its garage door in the south wall at
 * x 13 (or `door` m along the wall from x 5), and a drive from the door across a 6.5 m apron and
 * down the handle's middle 3 m.
 */
function battleAxe(extra: Partial<Area> = {}, checks: Plan['checks'] = undefined, pts?: Vec2[], doorAt = 8): { plan: Plan; area: Area } {
  let plan = emptyPlan({ e: 2005, n: 3040, rotation: 0, ffl: 54.2 })
  const c: Vec2[] = [
    [0, 0],
    [10, 0],
    [10, 8],
    [0, 8],
  ]
  for (let i = 0; i < 4; i++) plan = addWall(plan, L, c[i], c[(i + 1) % 4], { kind: 'external', thickness: 0.27 })
  plan = addRoom(plan, L, [5, 4], 'Garage')
  const door: Opening = { id: 'door', wall: plan.walls[0].id, kind: 'garage', offset: doorAt, width: 2.7, height: 2.1, sill: 0, flipHinge: false, flipSwing: false }
  // In the house's frame: the block's x less 5, y less 40.
  const drive: Vec2[] = pts ?? [
    [3.5, -40],
    [6.5, -40],
    [6.5, -6],
    [10, -6],
    [10, 0],
    [3.5, 0],
  ]
  const area: Area = { id: 'drive', level: L, name: 'Driveway', kind: 'driveway', pts: drive, ...extra }
  return { plan: { ...plan, openings: [door], areas: [area], ...(checks ? { checks } : {}) }, area }
}

const close = (a: Vec2, b: Vec2, digits = 1) => {
  expect(a[0]).toBeCloseTo(b[0], digits)
  expect(a[1]).toBeCloseTo(b[1], digits)
}
const AS = crossingStandard(null)
const row = (id: string, line: ReturnType<typeof driveLines>[number]) => driveChecks(analyseDrive(line, AS)).find(r => r.id === id)!

describe('a narrow handle in the boundary', () => {
  it('is found, with the street at its end', () => {
    expect(accessHandle(withHandle)).toEqual({ edge: 0, width: 4, length: 30 })
  })
  it('isn’t there on an ordinary lot', () => {
    expect(accessHandle(noHandle)).toBeNull()
    expect(
      accessHandle([
        [0, 0],
        [20, 0],
        [20, 40],
        [12, 40],
        [12, 38],
        [0, 38],
      ]),
    ).toBeNull()
  })
  it('isn’t either end of a narrow lot with an extra point on its front', () => {
    // 7.5 x 40 m, 6 x 35 m and 8 x 30 m, each with a slight kink in its front: the back used to be
    // taken for a handle's end, as wide as the lot behind it.
    const narrow: Vec2[][] = [
      [[0, 0], [3.75, -0.2], [7.5, 0], [7.5, 40], [0, 40]],
      [[0, 0], [3, -0.2], [6, 0], [6, 35], [0, 35]],
      [[0, 0], [4, -0.3], [8, 0], [8, 30], [0, 30]],
      [[0, 0], [7.5, 0], [7.5, 40], [3.75, 40.2], [0, 40]],
    ]
    for (const b of narrow) expect(accessHandle(b)).toBeNull()
  })
  it('leaves a straight drive on a narrow lot checked at the street side picked', () => {
    // A 7.5 m wide lot (x 9 to 16.5) with a kink in its front, and the drive straight out of the garage door to it.
    const lot: Vec2[] = [[9, 0], [14, -0.2], [16.5, 0], [16.5, 60], [9, 60]]
    const straight: Vec2[] = [[6.5, -40], [9.5, -40], [9.5, 0], [6.5, 0]]
    const { plan, area } = battleAxe({}, undefined, straight)
    expect(driveEndPoints(plan, area, origin, lot)!.path).toBeUndefined()
    const [line] = driveLines(plan, origin, lot, driveGround(null, north), { frontEdge: 0, natural: p => north.sample(p[0], p[1]) })
    expect(line.why).toBeUndefined()
    expect(line.edge).toBe(0)
    close(line.boundary!, [13, -0.16], 2)
    expect(row('drive-footpath', line).status).not.toBe('unknown')
  })
})

describe('a drive down the handle, with the handle in the survey', () => {
  const { plan, area } = battleAxe()
  const ends = driveEndPoints(plan, area, origin, withHandle)!

  it('runs along its bend from the garage door to the end of the handle', () => {
    expect(ends.path).toBeDefined()
    close(ends.garage, [13, 40])
    close(ends.street, [10, 0])
    // Across the apron and down the middle of the handle: about 3 m across and 37 m down.
    expect(ends.length).toBeGreaterThan(39.5)
    expect(ends.length).toBeLessThan(42)
    for (const p of ends.path!.filter(q => q[1] < 33)) expect(Math.abs(p[0] - 10)).toBeLessThan(0.3)
    expect(ends.atHouse).toBe(true)
  })

  it('is checked where the handle meets the street, along its whole length', () => {
    const [line] = driveLines(plan, origin, withHandle, driveGround(null, north), { frontEdge: 6, natural: p => north.sample(p[0], p[1]) })
    expect(line.why).toBeUndefined()
    close(line.boundary!, [10, 0])
    expect(line.edge).toBe(0)
    close(line.out!, [0, -1], 6)
    expect(line.along[line.along.length - 1].x).toBeCloseTo(pathLength(ends.path!), 1)
    expect(line.width.street).toBeCloseTo(3, 1)
    // Down the handle the ground rises 1 in 10 all the way: the grade check reads it there.
    expect(row('drive-grade', line).value).toMatch(/1 in 10\.0 \(10%\)/)
    expect(row('drive-footpath', line).status).not.toBe('unknown')
  })

  it('meets the street at the end of the handle however wide it is drawn, right up to the handle’s sides', () => {
    // 3.4 m, 3.6 m and the handle's full 4 m: its sides within 300 mm of the handle's, or on them.
    // Its street end used to land on its side about 14 m up the handle, so the crossing wasn't checked.
    for (const inset of [0.3, 0.2, 0]) {
      const x0 = 3 + inset
      const x1 = 7 - inset
      const wide: Vec2[] = [
        [x0, -40],
        [x1, -40],
        [x1, -6],
        [10, -6],
        [10, 0],
        [x0, 0],
      ]
      const s = battleAxe({}, undefined, wide)
      const e = driveEndPoints(s.plan, s.area, origin, withHandle)!
      close(e.street, [10, 0])
      expect(e.length).toBeGreaterThan(39.5)
      const [line] = driveLines(s.plan, origin, withHandle, driveGround(null, north), { frontEdge: 6, natural: p => north.sample(p[0], p[1]) })
      expect(line.why).toBeUndefined()
      close(line.boundary!, [10, 0])
      expect(row('drive-footpath', line).status).not.toBe('unknown')
    }
  })

  it('is checked where the handle meets the street when the drive is drawn on across the footpath', () => {
    // Drawn 1.1, 1.5 and 3 m past the street boundary: it used to read as not reaching the street.
    for (const past of [0.5, 1.1, 1.5, 3]) {
      const over: Vec2[] = [
        [3.5, -40 - past],
        [6.5, -40 - past],
        [6.5, -6],
        [10, -6],
        [10, 0],
        [3.5, 0],
      ]
      const s = battleAxe({}, undefined, over)
      const e = driveEndPoints(s.plan, s.area, origin, withHandle)!
      const [line] = driveLines(s.plan, origin, withHandle, driveGround(null, north), { frontEdge: 6, natural: p => north.sample(p[0], p[1]) })
      expect(line.why).toBeUndefined()
      expect(line.edge).toBe(0)
      close(line.boundary!, [10, 0])
      // The ground is read as far as the boundary, not out over the footpath.
      expect(line.along[line.along.length - 1].x).toBeCloseTo(pathLength(e.path!) - past, 1)
      expect(row('drive-footpath', line).status).not.toBe('unknown')
    }
  })

  it('grades a drive with levels along its bend, not straight across the lot', () => {
    const typed = battleAxe({ drive: { street: { rl: 50, from: 'typed' }, garage: 'slab' } })
    const platforms = [...earthworksPlatforms(typed.plan, origin), ...drivewayPlatforms(typed.plan, origin, withHandle)]
    const ramp = platforms.find(p => p.id === 'drive')!.ramp!
    expect(ramp.path).toBeDefined()
    const cell = 0.5
    const nx = 50
    const ny = 120
    const z = new Float32Array(nx * ny)
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) z[j * nx + i] = north.sample(-2 + i * cell, -2 + j * cell)
    const natural = new Heightfield(-2, -2, cell, nx, ny, z)
    const prep = prepareEarthworks(natural, withHandle, platforms, earthworksOf(typed.plan))
    const result = evaluateEarthworks(prep)
    // Half way along the drive's centreline, the level is half way between the slab and the street.
    const total = pathLength(ramp.path!)
    const half = 54.2 - (54.2 - 50) * 0.5
    // Somewhere down the handle's middle (x 10) the ground is at that level.
    let best = Infinity
    for (let yy = 0; yy <= 37; yy += 0.25) {
      const g = result.grid.sample(10, yy)
      best = Math.min(best, Math.abs(g - half))
    }
    expect(best).toBeLessThan(0.05)
    // And it rises evenly down the handle: 1 in about 9.5 (4.2 m over its whole length).
    const a = result.grid.sample(10, 10)
    const b = result.grid.sample(10, 20)
    expect((b - a) / 10).toBeCloseTo(4.2 / total, 2)
  })

  it('keeps the street end at the end of the handle when the house moves', () => {
    const m = moveHouse(plan, { ...plan.placement, n: plan.placement.n + 2 }, { origin, boundary: withHandle })
    expect(m.kept).toEqual([])
    const after = driveEndPoints(m.plan, m.plan.areas[0], origin, withHandle)!
    close(after.street, [10, 0])
    close(after.garage, [13, 42])
  })
})

describe('a survey that leaves the handle out', () => {
  // The drive stops where the handle leaves the lot (y 30); the street is 30 m further on.
  const short: Vec2[] = [
    [3.5, -10],
    [6.5, -10],
    [6.5, -6],
    [10, -6],
    [10, 0],
    [3.5, 0],
  ]
  const checks = { pathway: 'cdc' as const, battleAxe: true, frontEdge: 0 }

  it('waits to be told where the street is when the drive stops at the boundary', () => {
    const { plan } = battleAxe({}, checks, short)
    const [line] = driveLines(plan, origin, noHandle, driveGround(null, north), { frontEdge: 0, battleAxe: true })
    expect(line.why).toBe('battle-axe')
    const r = row('drive-footpath', line)
    expect(r.status).toBe('unknown')
    expect(r.note).toMatch(/type how far past the drive’s end the street is under Design › Driveway/)
  })

  it('runs on to the street it’s told of, straight out of the boundary, and is judged there along the whole length', () => {
    const { plan, area } = battleAxe({ streetPast: 30, drive: { street: { rl: 47, from: 'typed' } } }, checks, short)
    const ends = driveEndPoints(plan, area, origin, noHandle)!
    close(ends.street, [10, 0])
    const [line] = driveLines(plan, origin, noHandle, driveGround(null, north), { frontEdge: 0, battleAxe: true })
    expect(line.why).toBeUndefined()
    close(line.boundary!, [10, 0])
    expect(line.along[line.along.length - 1].x).toBeGreaterThan(40)
    // Past the survey's ground the level runs straight to the street end's: RL 47 at the street.
    expect(line.along[line.along.length - 1].z).toBeCloseTo(47, 6)
    expect(line.beyondSurvey).toMatchObject({ level: true })
    // From about RL 53 at the lot's edge down to 47 over 30 m, about 1 in 5: the grade check reads it there, at the street.
    expect(row('drive-grade', line).value).toMatch(/1 in 4\.9 \(20%\) over the first 3 m inside the boundary/)
  })

  it('ends a drive down the lot’s side where it meets the boundary in front, not on the side it runs along', () => {
    // Across from the door and down the lot's west side to the lot in front, on the boundary or 200 mm in.
    // It used to end on the west boundary 3.8 m up, and run on 30 m west through the neighbour's lot.
    for (const x of [-5, -4.8]) {
      const side: Vec2[] = [
        [x, -10],
        [-1.5, -10],
        [-1.5, -6],
        [10, -6],
        [10, 0],
        [x, 0],
      ]
      const { plan, area } = battleAxe({ streetPast: 30 }, checks, side)
      const ends = driveEndPoints(plan, area, origin, noHandle)!
      const mid = (x + 5 + 3.5) / 2
      close(ends.path![ends.path!.length - 2], [mid, 30])
      close(ends.street, [mid, 0])
      const [line] = driveLines(plan, origin, noHandle, driveGround(null, north), { frontEdge: 0, battleAxe: true })
      close(line.boundary!, [mid, 0])
    }
  })

  it('takes a drive drawn out past the boundary down the handle to end at the street', () => {
    const { plan } = battleAxe({}, checks)
    const [line] = driveLines(plan, origin, noHandle, driveGround(null, north), { frontEdge: 0, battleAxe: true })
    expect(line.why).toBeUndefined()
    close(line.boundary!, [10, 0])
    expect(line.beyondSurvey).toMatchObject({ level: false })
  })
})

describe('the swept path down the handle', { timeout: 30000 }, () => {
  const swept = (s: { plan: Plan; area: Area }, lot = withHandle) => sweptPath(sweptSite(s.plan, s.area, origin, lot)!, DESIGN_CARS.B85, { battleAxe: true })
  /** The drive down the handle and an apron `depth` m deep across the front of the house. */
  const apron = (depth: number): Vec2[] => [
    [3.5, -40],
    [6.5, -40],
    [6.5, -depth],
    [10, -depth],
    [10, 0],
    [3.5, 0],
  ]

  it('drives the car down the handle and across the apron, not straight across the lot through the handle’s fence', () => {
    // The door 3 m east of the handle's line: the car used to be driven straight from the street
    // to the door, through the handle's east fence ('Runs into the boundary').
    const r = swept(battleAxe())
    expect(r.site.path).toBeDefined()
    for (const q of r.drive.poses.filter(q => q.p[1] < 30)) expect(Math.abs(q.p[0] - 10)).toBeLessThan(0.05)
    expect(r.run.hits.some(h => h.kind === 'boundary')).toBe(false)
    // It still can't line up with a door 3 m off the handle's line across a 6 m apron in one go:
    // the house is in the way, not the fence.
    expect(r.run.hits[0].kind).toBe('wall')
    // The boundary is open across the end of the handle (y 0, x 8.5 to 11.5), and shut along its sides.
    const bounds = r.site.obstacles.filter(o => o.kind === 'boundary')
    expect(bounds.some(o => Math.max(o.a[1], o.b[1]) < 0.01 && Math.min(o.a[0], o.b[0]) < 11.4 && Math.max(o.a[0], o.b[0]) > 8.6)).toBe(false)
    expect(bounds.some(o => o.a[0] === 12 && o.b[0] === 12)).toBe(true)
  })

  it('passes a door just off the handle’s line with room on the apron to line up', () => {
    // 1 m east of the handle's middle, across a 9 m apron: it used to run into the handle's fence.
    const [row] = sweptChecks(swept(battleAxe({}, undefined, apron(9), 6)), '', true)
    expect(row.status).toBe('pass')
    expect(row.note).toMatch(/driven from the street end down the drive’s centreline and round its bends, square in through the garage door/)
  })

  it('turns round on the apron and leaves forwards down the handle', () => {
    // It used to look for a way out straight along the line from the garage to the street, through the fence: no way found.
    const t = swept(battleAxe()).turn!
    expect(t).toBeTruthy()
    expect(t.run.worst).not.toBe('hit')
    for (const q of t.poses.filter(q => q.p[1] < 28)) expect(Math.abs(q.p[0] - 10)).toBeLessThan(0.3)
    const last = t.poses[t.poses.length - 1]
    expect(last.p[1]).toBeLessThan(0)
    expect(Math.sin(last.h)).toBeLessThan(-0.99)
  })

  it('is open where the drive leaves the lot when the survey leaves the handle out and the street is further on', () => {
    // The door in line with the handle; the drive stops at the survey's boundary and runs on 30 m.
    // The boundary used to be opened only out at the street ('Runs into the boundary').
    const short: Vec2[] = [
      [3.5, -10],
      [6.5, -10],
      [6.5, -6],
      [10, -6],
      [10, 0],
      [3.5, 0],
    ]
    const s = battleAxe({ streetPast: 30 }, { pathway: 'cdc' as const, battleAxe: true, frontEdge: 0 }, short, 5)
    const [row] = sweptChecks(swept(s, noHandle), '', true)
    expect(row.status).toBe('pass')
  })
})

describe('an ordinary lot', () => {
  it('reads a drive straight along its axis, as before', () => {
    const { plan, area } = battleAxe()
    const ends = driveEndPoints(plan, area, origin, noHandle)!
    expect(ends.path).toBeUndefined()
  })
})
