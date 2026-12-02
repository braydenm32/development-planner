// Moving the house: the driveway keeps its street end and stretches at the house end, the outdoor
// things that touch the house (or touch one that does) go with it, and the rest stay put.

import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import { landOf, type LandPiece } from '../../landscape/model'
import { driveEndPoints } from '../driveway'
import { emptyPlan, toSite, type Area, type Opening, type Plan } from '../model'
import { keptText, moveHouse, thingsWithHouse } from '../moveHouse'
import { addRoom, addWall } from '../ops'
import { usePlan } from '../store'
import { sayKept } from '../../components/houseMove'
import { dismissToast, showToast, useSafety } from '../../safety/store'

// A made-up 20 m by 40 m block, the street along its south side; its survey origin at (1000, 2000).
const origin: Vec2 = [1000, 2000]
const boundary: Vec2[] = [
  [0, 0],
  [20, 0],
  [20, 40],
  [0, 40],
]
const site = { origin, boundary }
const L = 'level_ground'

/**
 * A 10 m by 8 m house 10 m back from the street (its south wall on y 10 of the block, x 5..15),
 * with a garage door in its south wall and a 4 m wide driveway from that door to the street.
 */
function house(areas: Area[] = [], landscape: LandPiece[] = []): Plan {
  let plan = emptyPlan({ e: 1005, n: 2010, rotation: 0, ffl: 84 })
  const c: Vec2[] = [
    [0, 0],
    [10, 0],
    [10, 8],
    [0, 8],
  ]
  for (let i = 0; i < 4; i++) plan = addWall(plan, L, c[i], c[(i + 1) % 4], { kind: 'external', thickness: 0.27 })
  plan = addRoom(plan, L, [5, 4], 'Garage')
  const door: Opening = { id: 'door', wall: plan.walls[0].id, kind: 'garage', offset: 4, width: 2.7, height: 2.1, sill: 0, flipHinge: false, flipSwing: false }
  const drive: Area = {
    id: 'drive',
    level: L,
    name: 'Driveway',
    kind: 'driveway',
    pts: [
      [2, -10],
      [6, -10],
      [6, 0],
      [2, 0],
    ],
  }
  return { ...plan, openings: [door], areas: [drive, ...areas], ...(landscape.length ? { landscape } : {}) }
}

const onSite = (plan: Plan, p: Vec2) => toSite(p, plan.placement, origin)
const ends = (plan: Plan) => driveEndPoints(plan, plan.areas.find(a => a.id === 'drive')!, origin, boundary)!
const close = (a: Vec2, b: Vec2, digits = 3) => {
  expect(a[0]).toBeCloseTo(b[0], digits)
  expect(a[1]).toBeCloseTo(b[1], digits)
}
const area = (id: string, pts: Vec2[], extra: Partial<Area> = {}): Area => ({ id, level: L, name: id, kind: 'slab', pts, ...extra })
const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
]

describe('the driveway when the house moves', () => {
  it('keeps its street end and stretches to the garage when the house moves back', () => {
    const plan = house()
    const before = ends(plan)
    close(before.street, [9, 0])
    close(before.garage, [9, 10])
    const m = moveHouse(plan, { ...plan.placement, n: plan.placement.n + 3 }, site)
    expect(m.kept).toEqual([])
    const after = ends(m.plan)
    // The street end stays at the street; the garage end follows the door; the width is kept.
    close(after.street, [9, 0])
    close(after.garage, [9, 13])
    expect(after.length).toBeCloseTo(13, 6)
    const xs = after.poly.map(p => p[0])
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(4, 6)
    expect(after.atHouse).toBe(true)
  })

  it('shortens when the house moves towards the street', () => {
    const plan = house()
    const m = moveHouse(plan, { ...plan.placement, n: plan.placement.n - 4 }, site)
    const after = ends(m.plan)
    close(after.street, [9, 0])
    close(after.garage, [9, 6])
  })

  it('keeps its join to the garage door when the house slides sideways', () => {
    const plan = house()
    const m = moveHouse(plan, { ...plan.placement, e: plan.placement.e + 1.5, n: plan.placement.n + 2 }, site)
    expect(m.kept).toEqual([])
    const after = ends(m.plan)
    close(after.street, [9, 0])
    close(after.garage, [10.5, 12])
    // Its two ends are the width they were.
    const p = m.plan.areas[0].pts.map(q => onSite(m.plan, q))
    expect(Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1])).toBeCloseTo(4, 6)
    expect(Math.hypot(p[2][0] - p[3][0], p[2][1] - p[3][1])).toBeCloseTo(4, 6)
  })

  it('keeps its street end when the house turns', () => {
    const plan = house()
    const m = moveHouse(plan, { ...plan.placement, rotation: 10 }, site)
    expect(m.kept).toEqual([])
    const p = m.plan.areas[0].pts.map(q => onSite(m.plan, q))
    close(p[0], [7, 0])
    close(p[1], [11, 0])
  })

  it('stays where it was, and says so, when the move leaves it too short', () => {
    const plan = house()
    const was = plan.areas[0].pts.map(q => onSite(plan, q))
    const m = moveHouse(plan, { ...plan.placement, n: plan.placement.n - 9.6 }, site)
    expect(m.kept).toEqual([{ id: 'drive', name: 'Driveway', why: 'short' }])
    m.plan.areas[0].pts.forEach((q, i) => close(onSite(m.plan, q), was[i]))
    expect(keptText(m.kept)).toBe('Driveway stayed where it was: it would be too short. Redraw it to the garage, or Undo the move.')
  })

  it('says so with Undo, and the toast goes (letting go of the plan) once the plan changes or another toast takes its place', () => {
    const plan = house()
    const st = usePlan.getState
    const toast = () => useSafety.getState().toast
    const moveTooFar = () => {
      st().commit(p => moveHouse(p, { ...p.placement, n: p.placement.n - 9.6 }, site).plan)
      sayKept([{ id: 'drive', name: 'Driveway', why: 'short' }])
    }
    st().load(plan)
    moveTooFar()
    expect(toast()?.text).toMatch(/^Driveway stayed where it was/)
    toast()!.undo!()
    expect(st().plan).toBe(plan)
    // Something else changes the plan: the toast goes, so its Undo never undoes that.
    moveTooFar()
    st().commit(p => ({ ...p, openings: [] }))
    expect(toast()).toBeNull()
    // Another toast takes its place: it lets go as it goes.
    moveTooFar()
    expect(toast()?.settle).toBeTypeOf('function')
    showToast({ text: 'Something else' })
    st().commit(p => ({ ...p, openings: [] }))
    expect(toast()?.text).toBe('Something else')
    dismissToast(toast()!.id)
  })

  it('stays where it was when the move would run it through the house', () => {
    const plan = house()
    // Turned a quarter, its garage door facing east from the far side: the drive would cut across the house to reach it.
    const m = moveHouse(plan, { ...plan.placement, e: 1018, n: 2012, rotation: 90 }, site)
    expect(m.kept.map(k => k.why)).toEqual(['house'])
    close(onSite(m.plan, m.plan.areas[0].pts[0]), [7, 0])
  })

  it('keeps its levels, so its grade is worked out again from them', () => {
    const plan = house()
    const withLevels = { ...plan, areas: plan.areas.map(a => ({ ...a, drive: { street: { rl: 80, from: 'typed' as const }, garage: 'slab' as const } })) }
    const m = moveHouse(withLevels, { ...plan.placement, n: plan.placement.n + 3 }, site)
    expect(m.plan.areas[0].drive).toEqual({ street: { rl: 80, from: 'typed' }, garage: 'slab' })
  })
})

describe('what goes with the house', () => {
  // A deck against the north wall, a lawn against the deck, a slab out in the yard, steps down from
  // the deck, a path on from the lawn, a garden bed by the back fence and the fence itself.
  const deck = area('deck', rect(1, 8, 9, 11), { kind: 'deck', top: -0.15 })
  const lawn = area('lawn', rect(0, 11, 10, 15), { kind: 'garden', site: true, rl: 83.4 })
  const yard = area('yard', rect(0, 22, 4, 25), { site: true, rl: 85.2 })
  const abs = (x: number, y: number): Vec2 => [1005 + x, 2010 + y]
  const steps: LandPiece = { id: 'steps', kind: 'steps', pts: [abs(10.4, 4), abs(12, 4)], width: 1.2, material: 'concrete', at: { a: 84, b: 83.2 } }
  const path: LandPiece = { id: 'path', kind: 'path', pts: [abs(5, 15.3), abs(5, 20)], width: 1, paving: 'pavers', from: 83.4 }
  const bed: LandPiece = { id: 'bed', kind: 'bed', pts: [abs(10, 26), abs(14, 26), abs(14, 27), abs(10, 27)], height: 0.4, edge: 'sleeper' }
  const fence: LandPiece = { id: 'fence', kind: 'fence', pts: [abs(-5, 9), abs(-5, 20)], height: 1.8, type: 'colorbond' }
  const plan = house([deck, lawn, yard], [steps, path, bed, fence])

  it('is what touches the house, or touches a thing that does', () => {
    expect([...thingsWithHouse(plan)].sort()).toEqual(['deck', 'lawn', 'path', 'steps'])
  })

  it('moves with it in one change; the rest stays where it is on the block', () => {
    const to = { ...plan.placement, e: plan.placement.e - 2, n: plan.placement.n + 1 }
    const m = moveHouse(plan, to, site)
    expect(m.carried.sort()).toEqual(['deck', 'lawn', 'path', 'steps'])
    const by = (id: string) => m.plan.areas.find(a => a.id === id)!
    // The deck and lawn are in the house's frame: unchanged there, so they moved with it.
    expect(by('deck').pts).toEqual(deck.pts)
    expect(by('lawn').pts).toEqual(lawn.pts)
    // The slab in the yard stays where it was on the block.
    by('yard').pts.forEach((q, i) => close(onSite(m.plan, q), onSite(plan, yard.pts[i])))
    const land = (id: string) => landOf(m.plan).find(p => p.id === id)!
    land('steps').pts.forEach((q, i) => close(q, [steps.pts[i][0] - 2, steps.pts[i][1] + 1]))
    land('path').pts.forEach((q, i) => close(q, [path.pts[i][0] - 2, path.pts[i][1] + 1]))
    expect(land('bed')).toBe(bed)
    expect(land('fence')).toBe(fence)
  })

  it('keeps what each area belongs with and its top: a step below a floor still follows the floor', () => {
    const m = moveHouse(plan, { ...plan.placement, n: plan.placement.n + 1 }, site)
    const by = (id: string) => m.plan.areas.find(a => a.id === id)!
    expect(by('deck')).toMatchObject({ level: L, top: -0.15 })
    expect(by('deck').site).toBeUndefined()
    expect(by('lawn')).toMatchObject({ site: true, rl: 83.4 })
    expect(by('yard')).toMatchObject({ site: true, rl: 85.2 })
  })

  it('takes their levels up or down with a floor that moves with the house; what stays keeps its own', () => {
    const m = moveHouse(plan, { ...plan.placement, n: plan.placement.n + 1, ffl: 84.5 }, site)
    const by = (id: string) => m.plan.areas.find(a => a.id === id)!
    expect(by('lawn').rl).toBeCloseTo(83.9, 6)
    expect(by('yard').rl).toBe(85.2)
    const land = (id: string) => landOf(m.plan).find(p => p.id === id)!
    expect(land('steps')).toMatchObject({ at: { a: 84.5, b: 83.7 } })
    expect(land('path')).toMatchObject({ from: 83.9 })
  })

  it('is one undo step', () => {
    usePlan.getState().load(plan)
    usePlan.getState().commit(p => moveHouse(p, { ...p.placement, n: p.placement.n + 2 }, site).plan)
    expect(usePlan.getState().plan!.placement.n).toBe(2012)
    usePlan.getState().undo()
    expect(usePlan.getState().plan).toBe(plan)
  })

  it('keeps a front path’s street end at the street, as the driveway does, and stretches it to the house', () => {
    // From the front wall (y 10 on the block) out to the street boundary (y 0), clear of the driveway.
    const front: LandPiece = { id: 'front', kind: 'path', pts: [abs(8, 0), abs(8, -10)], width: 1, paving: 'pavers' }
    const p = house([], [front])
    const m = moveHouse(p, { ...p.placement, e: p.placement.e + 1, n: p.placement.n + 2 }, site)
    expect(m.carried).toEqual(['front'])
    const moved = landOf(m.plan)[0].pts
    close(moved[0], [1014, 2012])
    close(moved[1], [1013, 2000])
  })

  it('leaves a plan whose house stays put as it was', () => {
    expect(moveHouse(plan, { ...plan.placement }, site).plan).toBe(plan)
  })
})
