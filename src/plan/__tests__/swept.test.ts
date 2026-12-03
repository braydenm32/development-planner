import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import { sweptChecks } from '../../checks/swept'
import { emptyPlan, type Area, type Plan } from '../model'
import { addOpening, addRoom, addWall } from '../ops'
import { DESIGN_CARS, DOOR_CLEARANCE, drivePath, followPath, measureRun, minRadius, obstacle, poseGap, roundCorners, sweptPath, sweptSite, wheels } from '../swept'

// A made-up 20 m by 40 m block, the street on its south side; survey origin (1000, 2000).
const origin: Vec2 = [1000, 2000]
const boundary: Vec2[] = [
  [0, 0],
  [20, 0],
  [20, 40],
  [0, 40],
]
const L = 'level_ground'
const style = { kind: 'external' as const, thickness: 0.27 }

/** How far off the path the rear axle got at worst, over the poses drawn (m). */
function strayed(poses: { p: Vec2 }[], path: Vec2[]): number {
  const off = (p: Vec2, a: Vec2, b: Vec2) => {
    const d: Vec2 = [b[0] - a[0], b[1] - a[1]]
    const l2 = d[0] ** 2 + d[1] ** 2
    const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l2)) : 0
    return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1])
  }
  return Math.max(...poses.map(({ p }) => Math.min(...path.slice(1).map((b, i) => off(p, path[i], b)))))
}

/**
 * A 10 by 8 m house 22 m back from the street, a garage door in its south wall, and a 4 m wide
 * drive from the street up to it, the garage 3.6 m wide inside (house frame x 2..6; on the block x 7..11, y 0..22).
 */
function site(opts: { door?: number; extra?: Area[]; drive?: Vec2[] } = {}): Plan {
  let plan = emptyPlan({ e: 1005, n: 2022, rotation: 0, ffl: 84 })
  const c: Vec2[] = [
    [0, 0],
    [10, 0],
    [10, 8],
    [0, 8],
  ]
  for (let i = 0; i < 4; i++) plan = addWall(plan, L, c[i], c[(i + 1) % 4], style)
  // The garage: 3.6 m wide inside, between walls either side of its door.
  plan = addWall(plan, L, [2.2, 0], [2.2, 8], { kind: 'internal', thickness: 0.1 })
  plan = addWall(plan, L, [5.8, 0], [5.8, 8], { kind: 'internal', thickness: 0.1 })
  plan = addRoom(plan, L, [4, 4], 'Garage')
  plan = addOpening(plan, plan.walls[0], 'garage', 4, { width: opts.door ?? 2.7, height: 2.1, sill: 0 })
  const drive: Area = {
    id: 'drive',
    level: L,
    name: 'Driveway',
    kind: 'driveway',
    pts: opts.drive ?? [
      [2, -22],
      [6, -22],
      [6, 0],
      [2, 0],
    ],
  }
  return { ...plan, areas: [drive, ...(opts.extra ?? [])] }
}

const swept = (plan: Plan, car = DESIGN_CARS.B85, battleAxe = false) => {
  const s = sweptSite(plan, plan.areas[0], origin, boundary)
  expect(s).not.toBeNull()
  return sweptPath(s!, car, { battleAxe })
}

describe('the design cars', () => {
  it('turn as tight as their turning circles say', () => {
    // Kerb to kerb is the outer front tyre's path at full lock, not the body's corner.
    for (const car of Object.values(DESIGN_CARS)) {
      const r = minRadius(car)
      // Turning left about a centre r to the left of the rear axle: the right front tyre runs on the circle.
      const [, , , rightFront] = wheels(car, { p: [0, 0], h: 0 })
      expect(Math.hypot(rightFront[0], rightFront[1] - r) * 2).toBeCloseTo(car.circle, 6)
      // That takes about the 40° on the inner front wheel the standard says (the body's corner took over 45°).
      const inner = (Math.atan(car.wheelbase / (r + rightFront[1])) * 180) / Math.PI
      expect(inner).toBeGreaterThan(38)
      expect(inner).toBeLessThan(40)
      expect(car.front + car.wheelbase + car.rear).toBeCloseTo(car.length, 6)
    }
    // The rear axle on 4.24 m (it was 3.47 m) and 4.64 m (3.86 m).
    expect(minRadius(DESIGN_CARS.B85)).toBeCloseTo(4.237, 3)
    expect(minRadius(DESIGN_CARS.B99)).toBeCloseTo(4.635, 3)
  })
})

describe('driving in along the drive', () => {
  it('a straight drive square into a garage door passes', () => {
    const r = swept(site())
    expect(r.site.door).not.toBeNull()
    expect(r.drive.reached).toBe(true)
    expect(strayed(r.drive.poses, r.path)).toBeLessThan(0.02)
    expect(r.run.worst).toBe('clear')
    expect(r.run.offPaving).toBeNull()
    // It starts out past the street boundary and ends inside the garage.
    expect(r.drive.poses[0].p[1]).toBeLessThan(0)
    expect(r.park.p[1]).toBeGreaterThan(22)
  })

  it('a straight drive is driven as it always was, straight down its middle', () => {
    // Pinned when drives that bend began to be followed round their bends (drive-roof-02).
    const plan = site()
    const s = sweptSite(plan, plan.areas[0], origin, boundary)!
    expect(s.path).toBeUndefined()
    const { path, park } = drivePath(DESIGN_CARS.B85, s)
    const want: Vec2[] = [
      [9, -4.7],
      [9, 0],
      [9, 19.2],
      [9, 22],
      [9, 23.645],
    ]
    expect(path).toHaveLength(want.length)
    path.forEach((p, i) => {
      expect(p[0]).toBeCloseTo(want[i][0], 4)
      expect(p[1]).toBeCloseTo(want[i][1], 4)
    })
    expect(park.h).toBeCloseTo(Math.PI / 2, 9)
    const r = sweptPath(s, DESIGN_CARS.B85)
    expect(r.drive.poses).toHaveLength(285)
    expect(r.run.closest!.gap).toBeCloseTo(0.415, 6)
  })

  it('a garage door narrower than the car is a hit, and a snug one is tight', () => {
    expect(swept(site({ door: 1.8 })).run.worst).toBe('hit')
    const snug = swept(site({ door: 2.1 }))
    expect(snug.run.worst).toBe('tight')
    expect(snug.run.hits[0].label).toMatch(/garage door/)
  })

  it('a tree beside the drive within 300 mm is tight; one on it is a hit', () => {
    const tree = (x: number, label = 'T1') => {
      const plan = site()
      const s = sweptSite(plan, plan.areas[0], origin, boundary, [{ at: [x, 10], trunk: 0.4, label }])!
      return sweptPath(s, DESIGN_CARS.B85).run
    }
    expect(tree(9).worst).toBe('hit')
    expect(tree(9).hits[0].label).toBe('the tree T1')
    // A label that says it's a tree isn't "the tree Planted tree".
    expect(tree(9, 'Planted tree').hits[0].label).toBe('the planted tree')
    // The car's side is 0.935 m off the centreline (x 9): a trunk edge 0.15 m past it.
    expect(tree(9 + 0.935 + 0.2 + 0.15).worst).toBe('tight')
    expect(tree(9 + 0.935 + 0.2 + 0.5).worst).toBe('clear')
  })

  it('a car through the wall the garage door is in is a hit, whatever else is close by', () => {
    // At rest heading east, its nose 100 mm through the door's wall, the boundary 100 mm off its side.
    const car = DESIGN_CARS.B85
    const pose = { p: [0, 0] as Vec2, h: 0 }
    const nose = car.wheelbase + car.front
    const door = obstacle('wall', 'the side of the garage door', [nose - 0.1, -2], [nose - 0.1, 2], 0, DOOR_CLEARANCE)
    for (const off of [0.1, 0.15]) {
      const side = obstacle('boundary', 'the boundary', [-3, car.width / 2 + off], [5, car.width / 2 + off])
      // The boundary wants more room (300 mm) than the door (150 mm), but only the door touches: it used to read tight at 100 mm.
      expect(poseGap(car, pose, [side, door]).ob).toBe(door)
      const run = measureRun(car, [pose], { obstacles: [side, door], paving: [], lot: [], mouth: [] })
      expect(run.worst).toBe('hit')
      expect(run.hits[0].label).toBe('the side of the garage door')
    }
  })

  it('backing out of the drive crosses no boundary at its mouth, but a fence across it is a hit', () => {
    const plan = site()
    // A boundary with no opening: the drive's mouth is open, the rest isn't.
    const s = sweptSite(plan, plan.areas[0], origin, boundary)!
    expect(s.obstacles.filter(o => o.kind === 'boundary').every(o => Math.max(o.a[0], o.b[0]) <= 7.05 || Math.min(o.a[0], o.b[0]) >= 10.95 || o.a[1] > 0.01 || o.b[1] > 0.01)).toBe(true)
    const fence = { ...s, obstacles: [...s.obstacles, obstacle('boundary', 'a fence', [6, 5], [12, 5])] }
    expect(sweptPath(fence, DESIGN_CARS.B85).run.worst).toBe('hit')
  })
})

describe('a street boundary at a slant', () => {
  it('is open across the whole of the drive’s mouth, cut along it', () => {
    // Rising 3 m and 6 m over the block's width (8.5 and 16.7 degrees): the car used to run into it.
    for (const rise of [3, 6]) {
      const lot: Vec2[] = [
        [0, 0],
        [20, rise],
        [20, 40],
        [0, 40],
      ]
      const y = (x: number) => (rise * x) / 20 - 22
      const plan = site({
        drive: [
          [2, y(7)],
          [6, y(11)],
          [6, 0],
          [2, 0],
        ],
      })
      const s = sweptSite(plan, plan.areas[0], origin, lot)!
      expect(s.width).toBeCloseTo(4, 2)
      const [r] = sweptChecks(sweptPath(s, DESIGN_CARS.B85), '', false)
      expect(r.status).toBe('pass')
    }
  })
})

describe('bends', () => {
  // A drive straight up, then a right-angle bend east; a wall on the outside of the bend.
  const path = (r: number) => roundCorners([[0, -12], [0, 0], [12, 0]], r)
  const bend = (outer: number) => ({
    obstacles: [obstacle('wall', 'the wall', [-5, outer], [15, outer]), obstacle('wall', 'the wall', [-2.5, -12], [-2.5, outer])],
    paving: [] as Vec2[][],
    lot: [] as Vec2[],
  })

  it('a tight corner fails: the car can’t turn sharply enough and runs into the wall', () => {
    const car = DESIGN_CARS.B85
    const d = followPath(car, path(2.5))
    expect(strayed(d.poses, path(2.5))).toBeGreaterThan(0.3)
    expect(measureRun(car, d.poses, bend(2.5)).worst).toBe('hit')
  })

  it('a bend the ordinary car (B85) makes, the large car (B99) doesn’t', () => {
    const b85 = followPath(DESIGN_CARS.B85, path(2.5))
    const b99 = followPath(DESIGN_CARS.B99, path(2.5))
    // The wall 3.8 m outside the bend: room to spare for the B85, not for the B99.
    expect(measureRun(DESIGN_CARS.B85, b85.poses, bend(3.8)).worst).toBe('clear')
    expect(measureRun(DESIGN_CARS.B99, b99.poses, bend(3.8)).worst).toBe('tight')
    // At 3.5 m the B99 runs into it; the B85 only comes close.
    expect(measureRun(DESIGN_CARS.B85, b85.poses, bend(3.5)).worst).toBe('tight')
    expect(measureRun(DESIGN_CARS.B99, b99.poses, bend(3.5)).worst).toBe('hit')
  })

  it('the large car fails on a real drive where the ordinary one passes: a short garage', () => {
    // The garage's back wall 5.75 m in from the door's line: room for a B85 with 300 mm to spare, not a B99.
    let plan = site()
    plan = addWall(plan, L, [2.2, 5.75 + 0.135 + 0.05], [5.8, 5.75 + 0.135 + 0.05], { kind: 'internal', thickness: 0.1 })
    expect(swept(plan, DESIGN_CARS.B85).run.worst).toBe('clear')
    expect(swept(plan, DESIGN_CARS.B99).run.worst).not.toBe('clear')
  })
})

describe('leaving forwards (a battle-axe lot)', { timeout: 30000 }, () => {
  it('a drive just wide enough for the car has nowhere to turn', () => {
    const r = swept(site(), DESIGN_CARS.B85, true)
    expect(r.turn).toBeNull()
  })

  it('a turning bay beside the garage lets it back out, turn and leave forwards', () => {
    const bay: Area = {
      id: 'bay',
      level: L,
      name: 'Turning bay',
      kind: 'slab',
      pts: [
        [6, -7],
        [12, -7],
        [12, 0],
        [6, 0],
      ],
    }
    const t0 = performance.now()
    const r = swept(site({ extra: [bay] }), DESIGN_CARS.B85, true)
    expect(performance.now() - t0).toBeLessThan(5000)
    expect(r.turn).toBeTruthy()
    // As it was before drives that bend were followed round their bends.
    expect(r.turn!.moves).toBe(4)
    expect(r.turn!.poses).toHaveLength(167)
    expect(r.turn!.run.worst).not.toBe('hit')
    // It ends facing the street.
    const last = r.turn!.poses[r.turn!.poses.length - 1]
    expect(Math.sin(last.h)).toBeLessThan(-0.95)
  })
})

describe('the rows in Review › Checks', { timeout: 30000 }, () => {
  const rows = (plan: Plan, battleAxe = false, car = DESIGN_CARS.B85) => sweptChecks(swept(plan, car, battleAxe), '', battleAxe)

  it('a straight drive passes; a door too narrow fails; a snug one is to confirm', () => {
    const [r] = rows(site())
    expect(r.title).toBe('B85 car can drive in')
    expect(r.status).toBe('pass')
    expect(r.value).toMatch(/^Drives into the garage with room to spare/)
    expect(rows(site({ door: 1.8 }))[0].status).toBe('fail')
    expect(rows(site({ door: 1.8 }))[0].value).toMatch(/^Runs into the side of the garage door/)
    expect(rows(site({ door: 2.1 }))[0].status).toBe('warn')
  })

  it('names the car picked', () => {
    expect(rows(site(), false, DESIGN_CARS.B99)[0].title).toBe('B99 car can drive in')
  })

  it('asks for leaving forwards only on a battle-axe lot, and fails it with nowhere to turn', () => {
    expect(rows(site()).map(r => r.id)).toEqual(['drive-swept'])
    const ba = rows(site(), true)
    expect(ba.map(r => r.id)).toEqual(['drive-swept', 'drive-leave'])
    expect(ba[1].status).toBe('fail')
    expect(ba[1].source.clause).toBe('Housing Code cl 3.16(3)')
  })
})

describe('what’s in the way is named, and picked by Go to fix', { timeout: 30000 }, () => {
  const rw = (id: string, a: Vec2, b: Vec2) => ({ id, level: L, a, b, thickness: 0.2, kind: 'retaining' as const, retain: { high: 'left' as const } })

  it('names the retaining wall the car runs into, as the walls list does, and points at it', async () => {
    const { retainingNames } = await import('../wallNames')
    const { fixOf } = await import('../../checks/targets')
    // A wall across the drive, 10 m out from the garage (house frame y -10).
    const base = site()
    const plan = { ...base, walls: [...base.walls, rw('across', [1, -10], [7, -10])] }
    const names = retainingNames(plan, { origin, boundary })
    const s = sweptSite(plan, plan.areas[0], origin, boundary, [], { names })!
    const [r] = sweptChecks(sweptPath(s, DESIGN_CARS.B85), '', false)
    expect(r.status).toBe('fail')
    expect(r.value).toBe(`Runs into the ${names.get('across')} on the way into the garage`)
    expect(r.walls).toEqual(['across'])
    expect(fixOf(r)).toMatchObject({ where: 'Design › Ground › Retaining walls', sel: 'across' })
  })

  it('says which side or corner of the house is in the way', () => {
    // Each face of the house by the side it's on, each end by its corner; the wall with the door is the door's.
    const plan = site({ door: 1.8 })
    const s = sweptSite(plan, plan.areas[0], origin, boundary)!
    expect(s.obstacles.some(o => o.label === 'the house’s east wall')).toBe(true)
    expect(s.obstacles.some(o => o.label === 'the side of the garage door')).toBe(true)
    expect(s.obstacles.some(o => /^the house’s (south-east|south-west|north-east|north-west) corner$/.test(o.label))).toBe(true)
  })

  it('counts a wall the earthworks need but nobody has drawn, and says so', () => {
    const plan = site()
    // An implied wall across the drive, on the block (survey frame) 10 m out from the garage.
    const s = sweptSite(plan, plan.areas[0], origin, boundary, [], { implied: [{ path: [[6, 12], [12, 12]], name: 'South yard wall' }] })!
    const [r] = sweptChecks(sweptPath(s, DESIGN_CARS.B85), '', false)
    expect(r.status).toBe('fail')
    expect(r.value).toBe('Runs into the South yard wall the earthworks need (not drawn yet) on the way into the garage')
    expect(r.note).toContain('That wall isn’t drawn, but the earthworks need it there')
    expect(r.fixAt).toBe('walls')
    // Without it, the same drive passes: the check no longer passes only because the wall isn't drawn.
    expect(sweptChecks(sweptPath(sweptSite(plan, plan.areas[0], origin, boundary)!, DESIGN_CARS.B85), '', false)[0].status).toBe('pass')
  })

  it('on a battle-axe lot with nowhere to turn, says what hems the car in', () => {
    const [, leave] = sweptChecks(swept(site(), DESIGN_CARS.B85, true), '', true)
    expect(leave.status).toBe('fail')
    expect(leave.value).toMatch(/: hemmed in by .+ and .+$/)
  })
})
