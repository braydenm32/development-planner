import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import { Heightfield } from '../../lib/terrain'
import { analyseDrive, B85, B99, crossingStandard, driveChecks } from '../../checks/crossing'
import { driveLines, driveProfile, gradeBreaks, kerbFromBoundary, kerbPoint, levelAt, scrapeAlong, simplify, STEP, turnIn, type CrossingShape } from '../crossing'
import { DESIGN_CARS, minRadius } from '../swept'
import { driveGround } from '../driveway'
import { emptyPlan, type Area, type DriveLevels, type Plan } from '../model'
import { addRoom, addWall } from '../ops'

// A made-up crossing: a 3.5 m footpath, a level 450 mm kerb break then 1.52 m at 1 in 8 up from
// the gutter, and 1 in 40 across the rest of the footpath.
const SHAPE: CrossingShape = {
  footpath: 3.5,
  ramp: [
    { length: 0.45, grade: 0 },
    { length: 1.52, grade: 0.125 },
  ],
  fall: 0.025,
  road: 0.03,
}

/** A drive `run` m long falling `grade` from the garage at `top`, sampled every 0.25 m. */
const straight = (run: number, top: number, grade: number) => Array.from({ length: Math.round(run / 0.25) + 1 }, (_, k) => ({ x: k * 0.25, z: top - k * 0.25 * grade }))

describe('the long section', () => {
  it('runs from the garage down the drive, across the footpath and down the layback to the gutter', () => {
    // 12 m at 1 in 6 from RL 45.50 to RL 43.50 at the boundary; the kerb at RL 43.25.
    const p = driveProfile(straight(12, 45.5, 1 / 6), 43.25, SHAPE)
    expect(p.points.map(q => q.mark ?? '')).toEqual(['garage', 'boundary', 'layback', '', 'gutter'])
    expect(p.boundary).toBeCloseTo(12, 9)
    expect(p.gutter).toBeCloseTo(15.5, 9)
    // The layback rises 1.52 × 0.125 = 0.19 m in its last 1.97 m: its top at RL 43.44, 1.53 m from the boundary.
    const top = p.points[2]
    expect(top.x).toBeCloseTo(13.53, 6)
    expect(top.z).toBeCloseTo(43.44, 6)
    expect(p.footpathFall).toBeCloseTo(0.06 / 1.53, 6)
    expect(p.points[0]).toMatchObject({ x: 0, z: 45.5 })
  })

  it('finds the changes of grade: a summit off the garage floor and a sag onto the footpath', () => {
    const p = driveProfile(straight(12, 45.5, 1 / 6), 43.25, SHAPE)
    const b = gradeBreaks(p)
    expect(b.map(x => [x.mark, x.kind])).toEqual([
      ['garage', 'summit'],
      ['boundary', 'sag'],
    ])
    expect(b[0].change).toBeCloseTo(1 / 6, 6)
    expect(b[1].change).toBeCloseTo(1 / 6 - 0.06 / 1.53, 6)
  })

  it('reads a sharp change of grade the ground’s grid spread over a cell as one change', () => {
    // Level for 7.5 m, 0.5 m at 1 in 10, then 1 in 5: a 20% summit at 7.75 m, spread over a 0.5 m cell.
    const along = Array.from({ length: 49 }, (_, k) => {
      const x = k * 0.25
      return { x, z: x <= 7.5 ? 46 : x <= 8 ? 46 - (x - 7.5) * 0.1 : 45.95 - (x - 8) * 0.2 }
    })
    const p = driveProfile(along, kerbFromBoundary(45.95 - 4 * 0.2, SHAPE), SHAPE)
    // Point by point: two 10% summits, each under the 12.5% that needs easing.
    expect(gradeBreaks(p).filter(b => b.kind === 'summit').map(b => b.change)).toEqual([expect.closeTo(0.1, 6), expect.closeTo(0.1, 6)])
    const summits = gradeBreaks(p, 0.5 + STEP).filter(b => b.kind === 'summit')
    expect(summits).toHaveLength(1)
    expect(summits[0].change).toBeCloseTo(0.2, 6)
    expect(summits[0].x).toBeCloseTo(7.75, 6)
    expect(summits[0].span).toEqual({ from: 7.5, to: 8 })
    expect(summits[0].before).toBe(0)
    expect(summits[0].after).toBeCloseTo(-0.2, 6)
  })

  it('keeps a transition eased over 2 m as its own changes', () => {
    // Level for 6 m, 2 m at 1 in 10, then 1 in 5: two 10% changes 2 m apart, each under the limit.
    const along = Array.from({ length: 49 }, (_, k) => {
      const x = k * 0.25
      return { x, z: x <= 6 ? 46 : x <= 8 ? 46 - (x - 6) * 0.1 : 45.8 - (x - 8) * 0.2 }
    })
    const p = driveProfile(along, kerbFromBoundary(45.8 - 4 * 0.2, SHAPE), SHAPE)
    const summits = gradeBreaks(p, 0.5 + STEP).filter(b => b.kind === 'summit')
    expect(summits.map(b => [b.x, b.change])).toEqual([
      [6, expect.closeTo(0.1, 6)],
      [8, expect.closeTo(0.1, 6)],
    ])
  })

  it('keeps only the changes of grade from the ground along the drive', () => {
    // Level for 4 m, then 1 in 5: two stretches.
    const along = Array.from({ length: 41 }, (_, k) => ({ x: k * 0.25, z: k * 0.25 <= 4 ? 50 : 50 - (k * 0.25 - 4) * 0.2 }))
    expect(simplify(along).map(q => q.x)).toEqual([0, 4, 10])
  })

  it('works the kerb out from a level at the boundary down a standard crossing', () => {
    const kerb = kerbFromBoundary(43.5, SHAPE)
    expect(kerb).toBeCloseTo(43.5 - 0.025 * 1.53 - 0.19, 6)
    expect(driveProfile(straight(12, 45.5, 1 / 6), kerb, SHAPE).footpathFall).toBeCloseTo(0.025, 6)
  })

  it('has the garage floor level behind the drive and the road rising past the gutter', () => {
    const p = driveProfile(straight(12, 45.5, 1 / 6), 43.25, SHAPE)
    expect(levelAt(p, 0.03, -2)).toBe(45.5)
    expect(levelAt(p, 0.03, p.gutter + 2)).toBeCloseTo(43.31, 6)
  })
})

describe('the ground clearance template', () => {
  it('clears a gentle drive onto a standard crossing', () => {
    const p = driveProfile(straight(12, 44, 0.04), kerbFromBoundary(43.52, SHAPE), SHAPE)
    const s = scrapeAlong(p, B99, 0.03)
    expect(s.clearance).toBeGreaterThan(0)
  })

  it('scrapes between the wheels at a sharp summit, and says where', () => {
    // Level for 6 m from the garage, then falling 1 in 4 to the boundary: a 25% summit 6 m in.
    const along = Array.from({ length: 49 }, (_, k) => ({ x: k * 0.25, z: k * 0.25 <= 6 ? 45 : 45 - (k * 0.25 - 6) * 0.25 }))
    const p = driveProfile(along, kerbFromBoundary(43.5, SHAPE), SHAPE)
    const s = scrapeAlong(p, B99, 0.03)
    expect(s.clearance).toBeLessThan(-0.02)
    expect(s.part).toBe('middle')
    expect(Math.abs(s.x - 6)).toBeLessThan(0.3)
  })

  it('scrapes a bumper in the dip at the gutter when the layback is steep', () => {
    const steep: CrossingShape = { ...SHAPE, ramp: [{ length: 1.5, grade: 0.3 }] }
    const p = driveProfile(straight(10, 44, 0.02), kerbFromBoundary(43.8, steep), steep)
    const s = scrapeAlong(p, B99, 0.03)
    expect(s.clearance).toBeLessThan(0)
    expect(s.part).not.toBe('middle')
    expect(s.x).toBeGreaterThan(p.boundary)
  })
})

describe('turning in from the road', () => {
  it('fits a B85 through a 5.6 m crossing at the kerb, starting close to the kerb', () => {
    const t = turnIn(B85, { kerbHalf: 2.8, boundaryHalf: 1.5, footpath: 3.5 })
    expect(t.fits).toBe(true)
    // The 11.5 m turning circle at the outer front tyre puts the rear axle on about a 4.24 m radius
    // (3.47 m when it was read at the body's corner), so the inner rear wheel cuts in to 2.49 m (1.89 m).
    expect(t.axle).toBeCloseTo(4.237, 2)
    expect(t.inner).toBeCloseTo(2.49, 2)
    expect(t.inner).toBeLessThanOrEqual(2.8)
    expect(t.road).toBeCloseTo(2.4, 1)
    // The body's front corner swings wider than the tyre: 2.08 m out from the centreline at the boundary.
    expect(t.corner).toBeCloseTo(2.08, 2)
  })

  it('swings wider for a narrow crossing, so it needs more of the road', () => {
    const wide = turnIn(B85, { kerbHalf: 2.8, boundaryHalf: 1.5, footpath: 3.5 })
    const narrow = turnIn(B85, { kerbHalf: 1.5, boundaryHalf: 1.5, footpath: 3.5 })
    expect(narrow.fits).toBe(true)
    expect(narrow.inner).toBeLessThanOrEqual(1.5 + 1e-6)
    expect(narrow.road).toBeGreaterThan(wide.road)
  })

  it('turns the same B85 as the swept path, on the same turning circle', () => {
    // There used to be two: 4.9 × 1.9 m on 2.98 m here, 4.91 × 1.87 m on 2.80 m in the swept path.
    expect(B85).toMatchObject({ length: DESIGN_CARS.B85.length, width: DESIGN_CARS.B85.width, wheelbase: DESIGN_CARS.B85.wheelbase, front: DESIGN_CARS.B85.front, circle: DESIGN_CARS.B85.circle })
    expect(turnIn(B85, { kerbHalf: 2.8, boundaryHalf: 1.5, footpath: 3.5 }).axle).toBeCloseTo(minRadius(DESIGN_CARS.B85), 9)
    expect(B99).toMatchObject({ wheelbase: DESIGN_CARS.B99.wheelbase, front: DESIGN_CARS.B99.front, rear: DESIGN_CARS.B99.rear })
  })

  it('can’t fit a crossing narrower than the car', () => {
    expect(turnIn(B85, { kerbHalf: 0.9, boundaryHalf: 1.5, footpath: 3.5 }).fits).toBe(false)
    expect(turnIn(B85, { kerbHalf: 2.8, boundaryHalf: 0.9, footpath: 3.5 }).fits).toBe(false)
  })
})

// A 20 m by 40 m block (origin 1000, 2000), the street on the south side (edge 0), ground rising
// 1 in 10 to the north from RL 80.00. A 10 m by 8 m house set 22 m back, its floor at RL 84.00.
const origin: Vec2 = [1000, 2000]
const boundary: Vec2[] = [
  [0, 0],
  [20, 0],
  [20, 40],
  [0, 40],
]
const L = 'level_ground'
const ground = { cell: 0.5, sample: (_x: number, y: number) => 80 + 0.1 * y }

function block(pts: Vec2[], drive?: DriveLevels): Plan {
  let plan = emptyPlan({ e: 1005, n: 2022, rotation: 0, ffl: 84 })
  const c: Vec2[] = [
    [0, 0],
    [10, 0],
    [10, 8],
    [0, 8],
  ]
  for (let i = 0; i < 4; i++) plan = addWall(plan, L, c[i], c[(i + 1) % 4], { kind: 'external', thickness: 0.27 })
  plan = addRoom(plan, L, [5, 4], 'Garage')
  const area: Area = { id: 'drive', level: L, name: 'Driveway', kind: 'driveway', pts, ...(drive ? { drive } : {}) }
  return { ...plan, areas: [area] }
}

describe('a drive on the plan', () => {
  // House frame x 2..6 from the house's south wall (y 0) down to y −21.5, 0.5 m short of the street.
  const pts: Vec2[] = [
    [2, -21.5],
    [6, -21.5],
    [6, 0],
    [2, 0],
  ]

  it('runs its centreline out to the street boundary and reads the ground along it', () => {
    const [line] = driveLines(block(pts), origin, boundary, driveGround(null, ground), { frontEdge: 0, natural: p => ground.sample(p[0], p[1]) })
    expect(line.why).toBeUndefined()
    expect(line.boundary![1]).toBeCloseTo(0, 6)
    expect(line.boundary![0]).toBeCloseTo(9, 6)
    expect(line.out![1]).toBeCloseTo(-1, 6)
    expect(line.natural).toBeCloseTo(80, 6)
    expect(line.width.min).toBeCloseTo(4, 6)
    expect(kerbPoint(line, 3.5)![1]).toBeCloseTo(-3.5, 6)
    // Left alone, it meets the garage at the garage slab, not the pad 300 mm under it (DB-13).
    expect(line.floor).toBe(84)
    expect(line.along[0]).toEqual({ x: 0, z: 84 })
    expect(line.along[line.along.length - 1].z).toBeCloseTo(80, 6)
    // Following the ground along the plane, it tilts with it: level across here.
    expect(line.crossFall).toBeCloseTo(0, 6)
  })

  it('following the ground at a house on piers, starts past the house and the floor isn’t known', () => {
    const plan = block(pts)
    const piers = { ...plan, levels: plan.levels.map(l => ({ ...l, floorType: 'piers' as const })) }
    const [line] = driveLines(piers, origin, boundary, driveGround(null, ground), { frontEdge: 0 })
    expect(line.floor).toBeNull()
    expect(line.built).toBe(false)
    expect(line.along[0].x).toBe(0)
  })

  it('starts at the garage floor when the drive is built to the slab', () => {
    const [line] = driveLines(block(pts, { garage: 'slab' }), origin, boundary, driveGround(null, ground), { frontEdge: 0 })
    expect(line.floor).toBe(84)
    expect(line.along[0]).toEqual({ x: 0, z: 84 })
  })

  it('waits for the street side when none is set, and never guesses one (DB-32)', () => {
    const [line] = driveLines(block(pts), origin, boundary, driveGround(null, ground))
    expect(line.why).toBe('no-street-side')
    expect(line.edge).toBeNull()
    expect(line.boundary).toBeNull()
    // The drive itself is still read, garage end to its street end.
    expect(line.along[line.along.length - 1].x).toBeCloseTo(21.5, 4)
  })

  it('doesn’t reach the street when the street side is elsewhere, or on a battle-axe lot', () => {
    expect(driveLines(block(pts), origin, boundary, driveGround(null, ground), { frontEdge: 2 })[0].why).toBe('not-to-street')
    expect(driveLines(block(pts), origin, boundary, driveGround(null, ground), { frontEdge: 0, battleAxe: true })[0].why).toBe('battle-axe')
  })

  it('has nothing to say about a plan without a driveway', () => {
    const plan = { ...block(pts), areas: [] }
    expect(driveLines(plan, origin, boundary, driveGround(null, ground), { frontEdge: 0 })).toEqual([])
  })
})

describe('a sharp change of grade between two points of the ground’s grid', () => {
  // The drive on ground level for 7.75 m out from the garage (to y 14.25), then falling 1 in 5 to
  // the street, read off a grid whose points fall either side of that change.
  const pts: Vec2[] = [
    [2, -21.5],
    [6, -21.5],
    [6, 0],
    [2, 0],
  ]
  const grid = (cell: number, z: (y: number) => number) => {
    const nx = Math.ceil(26 / cell) + 1
    const ny = Math.ceil(46 / cell) + 1
    const zs = new Float32Array(nx * ny)
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) zs[j * nx + i] = z(-3 + j * cell)
    return new Heightfield(-3, -3, cell, nx, ny, zs)
  }
  const transitions = (g: Heightfield) => {
    const [line] = driveLines(block(pts), origin, boundary, driveGround(null, g), { frontEdge: 0, natural: p => g.sample(p[0], p[1]) })
    return { line, row: driveChecks(analyseDrive(line, crossingStandard(null))).find(r => r.id === 'drive-transitions')! }
  }

  it('is read as the one change it is, which needs easing', () => {
    // It used to read as two 10% humps on a 0.5 m grid (and was missed), and as 5% and 15% on a 1 m grid.
    const sharp = (y: number) => (y >= 14.25 ? 84 : 84 - 0.2 * (14.25 - y))
    for (const cell of [0.5, 1]) {
      const { line, row: r } = transitions(grid(cell, sharp))
      expect(line.cell).toBe(cell)
      expect(r.status).toBe('warn')
      expect(r.value).toMatch(/^Too sharp, needs easing \(transitions\): a 20% hump \(summit\) 14\.\d m in from the boundary, a 17% dip \(sag\) at the boundary$/)
    }
  })

  it('still passes a change eased over 2 m', () => {
    // 2 m at 1 in 10 between the level and 1 in 5: two 10% humps, each under the 12.5% that needs easing.
    const eased = (y: number) => (y >= 14.25 ? 84 : y >= 12.25 ? 84 - 0.1 * (14.25 - y) : 83.8 - 0.2 * (12.25 - y))
    for (const cell of [0.5, 1]) expect(transitions(grid(cell, eased)).row.value).toBe('Too sharp, needs easing (a transition): a 17% dip (sag) at the boundary')
  })
})

describe('a drive whose street end follows a street boundary at a slant', () => {
  // The street boundary rising `rise` m over the block's 20 m width, and the 4 m drive cut along it.
  const slanted = (rise: number, pts?: Vec2[]) => {
    const lot: Vec2[] = [[0, 0], [20, rise], [20, 40], [0, 40]]
    const y = (x: number) => (rise * x) / 20 - 22
    const plan = block(pts ?? [[2, y(7)], [6, y(11)], [6, 0], [2, 0]])
    return driveLines(plan, origin, lot, driveGround(null, ground), { frontEdge: 0, natural: p => ground.sample(p[0], p[1]) })[0]
  }

  it('is as wide at the street as it is drawn, not the sliver where its end tapers to a corner', () => {
    // 8.5 and 16.7 degrees: it used to read 1.67 m and 0.83 m, and fail turning in from the street.
    for (const rise of [3, 6]) {
      const line = slanted(rise)
      expect(line.width.street).toBeCloseTo(4, 2)
      expect(line.width.min).toBeCloseTo(4, 2)
      const turn = driveChecks(analyseDrive(line, crossingStandard(null))).find(r => r.id === 'drive-turn')!
      expect(turn.status).toBe('warn')
      expect(turn.note).not.toMatch(/at its narrowest/)
    }
  })

  it('still reads a drive narrowed on purpose at the street as drawn', () => {
    // 6 m wide down to 3.5 m over its last 2 m, square to the street.
    const neck: Vec2[] = [[1, -22], [4.5, -22], [4.5, -20], [7, -20], [7, 0], [1, 0]]
    const line = slanted(0, neck)
    expect(line.width.street).toBeCloseTo(3.5, 2)
    expect(line.width.min).toBeCloseTo(3.5, 2)
  })
})

describe('a drive on an upper split level', () => {
  const pts: Vec2[] = [
    [2, -21.5],
    [6, -21.5],
    [6, 0],
    [2, 0],
  ]
  /** The garage and drive on the upper level of a made-up split level, with a lower wing 1.5 m down behind them. */
  const split = (plan: Plan): Plan => {
    const c: Vec2[] = [
      [0, 9],
      [10, 9],
      [10, 15],
      [0, 15],
    ]
    let p: Plan = { ...plan, levels: [{ id: 'level_low', name: 'Lower level', elevation: -1.5, height: 2.7 }, ...plan.levels] }
    for (let i = 0; i < 4; i++) p = addWall(p, 'level_low', c[i], c[(i + 1) % 4], { kind: 'external', thickness: 0.27 })
    return p
  }

  it('has its footpath crossing checked, with the same numbers as on the lowest level', () => {
    const opts = { frontEdge: 0, natural: (p: Vec2) => ground.sample(p[0], p[1]) }
    const flat = driveLines(block(pts, { garage: 'slab' }), origin, boundary, driveGround(null, ground), opts)
    const upper = driveLines(split(block(pts, { garage: 'slab' })), origin, boundary, driveGround(null, ground), opts)
    expect(upper).toHaveLength(1)
    expect(upper).toEqual(flat)
    expect(upper[0].floor).toBe(84)
  })
})
