// Dutch gables, dormers and roofs that follow their walls.

import { beforeEach, describe, expect, it } from 'vitest'
import { signedArea, type Vec2 } from '../../lib/geom'
import { isWatertight } from '../../lib/terrainMesh'
import type { Dormer, Plan, Roof, RoofType, Wall } from '../model'
import { addRoof } from '../ops'
import { defaultGables, DEFAULT_GABLET, DORMER_FRONT, DORMER_SETBACK, ROOF_EDGE, roofGeometry } from '../roof'
import { followWalls, matchEdges, refitRoof, roofFollowsWalls, sameRing } from '../roofFollow'
import { usePlan } from '../store'
import { houseTopRL } from '../../phone/frame'
import { roofEavesRL } from '../roofline'

const L = 'level_ground'
const rect = (w: number, d: number): Vec2[] => [
  [0, 0],
  [w, 0],
  [w, d],
  [0, d],
]
const roof = (pts: Vec2[], type: RoofType, patch: Partial<Roof> = {}): Roof => ({
  id: 'r',
  level: L,
  pts,
  type,
  pitch: 30,
  overhang: 0,
  gables: defaultGables(pts),
  lowEdge: 0,
  plateLift: 0,
  ...patch,
})
const tan30 = Math.tan(Math.PI / 6)
const cos30 = Math.cos(Math.PI / 6)
const length = ([a, b]: [Vec2, Vec2]) => Math.hypot(b[0] - a[0], b[1] - a[1])

describe('a Dutch gable', () => {
  // 12 × 6: the hips of a hip roof meet 3 m in, at 3·tan30 up, and its ridge is 6 m long.
  const pts = rect(12, 6)
  const ends = [false, true, false, true]

  it('runs its ridge out to the gablets: longer than a hip roof’s by twice the gablet’s width', () => {
    const g = roofGeometry(roof(pts, 'dutch', { gables: ends, gablet: 0.6 }))
    expect(g.error).toBeNull()
    // Lines along x at the ridge's height: the ridge, y = 3.
    const ridge = g.lines.filter(([a, b]) => Math.abs(a[1] - 3) < 1e-6 && Math.abs(b[1] - 3) < 1e-6)
    expect(ridge).toHaveLength(1)
    // The gablet is 0.6 m tall, so it reaches 0.6 / tan30 out either side of the ridge.
    expect(length(ridge[0])).toBeCloseTo(12 - 6 + (2 * 0.6) / tan30, 6)
    // Each gablet's foot is a line across the end, as wide as the gablet.
    const feet = g.lines.filter(([a, b]) => Math.abs(a[0] - b[0]) < 1e-9 && a[0] > 0 && a[0] < 12)
    expect(feet).toHaveLength(2)
    for (const f of feet) expect(length(f)).toBeCloseTo((2 * 0.6) / tan30, 6)
  })

  it('stands as tall and covers as much roof as the hip roof it’s cut from', () => {
    const hip = roofGeometry(roof(pts, 'hip'))
    const dutch = roofGeometry(roof(pts, 'dutch', { gables: ends }))
    expect(dutch.height).toBeCloseTo(hip.height, 6)
    expect(dutch.height).toBeCloseTo(ROOF_EDGE + 3 * tan30, 6)
    // Seen from above every part slopes at the pitch: plan area over cos(pitch).
    expect(dutch.area).toBeCloseTo(72 / cos30, 6)
    expect(dutch.area).toBeCloseTo(hip.area, 6)
    expect(isWatertight(dutch.mesh.tris)).toBe(true)
  })

  it('uses the usual gablet when it doesn’t say, and is a plain gable once the gablet is as tall as the roof', () => {
    const plain = roofGeometry(roof(pts, 'dutch', { gables: ends }))
    const said = roofGeometry(roof(pts, 'dutch', { gables: ends, gablet: DEFAULT_GABLET }))
    expect(plain.lines).toEqual(said.lines)
    const tall = roofGeometry(roof(pts, 'dutch', { gables: ends, gablet: 5 }))
    const gable = roofGeometry(roof(pts, 'gable', { gables: ends }))
    expect(tall.area).toBeCloseTo(gable.area, 6)
    expect(tall.lines).toEqual(gable.lines)
  })

  it('with no gablet ends is a hip roof, and builds over an L too', () => {
    expect(roofGeometry(roof(pts, 'dutch', { gables: [false, false, false, false] })).lines).toEqual(roofGeometry(roof(pts, 'hip')).lines)
    const ell: Vec2[] = [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]]
    const g = roofGeometry(roof(ell, 'dutch', { overhang: 0.45 }))
    expect(g.error).toBeNull()
    expect(isWatertight(g.mesh.tris)).toBe(true)
    expect(g.area).toBeCloseTo(Math.abs(signedArea(g.outline)) / cos30, 4)
  })
})

describe('a dormer', () => {
  // 12 × 8 hip roof at 30°: the long south face (edge 0) is deep enough for one.
  const pts = rect(12, 8)
  const dormer = (patch: Partial<Dormer> = {}): Dormer => ({ id: 'd1', edge: 0, at: 0.5, width: 2, type: 'gable', pitch: 30, ...patch })
  const hip = roofGeometry(roof(pts, 'hip'))

  it('a gable dormer adds its own roof and takes off the main roof it stands on (the same, at the roof’s own pitch)', () => {
    const g = roofGeometry(roof(pts, 'hip', { dormers: [dormer()] }))
    expect(g.issues).toBeUndefined()
    // Its two faces slope across it at its pitch, from DORMER_FRONT up to its ridge; it runs back to the main roof.
    const s = DORMER_SETBACK
    const h = DORMER_FRONT
    const half = 1
    const ve = s + h / tan30
    const vr = s + (h + half * tan30) / tan30
    const side = ((vr - s) + (ve - s)) / 2 * half
    const foot = 2 * (ve - s) + half * (vr - ve)
    expect(g.area).toBeCloseTo(hip.area + (2 * side) / cos30 - foot / cos30, 6)
    expect(g.area).toBeCloseTo(hip.area, 6)
    // Steeper than the roof, it has more roof than the slope it covers.
    expect(roofGeometry(roof(pts, 'hip', { dormers: [dormer({ width: 1.2, pitch: 45 })] })).area).toBeGreaterThan(hip.area + 0.1)
    // It never stands above the main roof.
    expect(g.height).toBeCloseTo(hip.height, 9)
    // It shows on the plan: its outline and its ridge.
    expect(g.lines.length).toBe(hip.lines.length + 6)
  })

  it('a shed dormer slopes back into the roof at its lower pitch', () => {
    const g = roofGeometry(roof(pts, 'hip', { dormers: [dormer({ type: 'shed', pitch: 5, width: 3 })] }))
    expect(g.issues).toBeUndefined()
    const t5 = Math.tan(Math.PI / 36)
    const run = DORMER_FRONT / (tan30 - t5)
    expect(g.area).toBeCloseTo(hip.area + (3 * run) / Math.cos(Math.PI / 36) - (3 * run) / cos30, 6)
    expect(g.lines.length).toBe(hip.lines.length + 4)
  })

  it('is left out, and says so, when it doesn’t fit its face or stands on a gable end', () => {
    const wide = roofGeometry(roof(pts, 'hip', { dormers: [dormer({ width: 11 })] }))
    expect(wide.area).toBeCloseTo(hip.area, 9)
    expect(wide.issues?.[0]).toMatch(/Dormer 1 is left out/)
    const steep = roofGeometry(roof(pts, 'hip', { dormers: [dormer({ type: 'shed', pitch: 35 })] }))
    expect(steep.issues?.[0]).toMatch(/lower than the roof/)
    const onEnd = roofGeometry(roof(pts, 'gable', { gables: [false, true, false, true], dormers: [dormer({ edge: 1 })] }))
    expect(onEnd.issues?.[0]).toMatch(/gable end/)
  })

  it('keeps the house’s height and counts in the plan’s roof area', () => {
    const plan = (dormers?: Dormer[]): Plan => ({ ...houseOf(rect(12, 8)), roofs: [roof(rect(12, 8), 'hip', { dormers })] })
    expect(houseTopRL(plan([dormer()]))).toBeCloseTo(houseTopRL(plan()), 9)
    expect(roofEavesRL(plan([dormer()]), plan([dormer()]).roofs[0])).toBeCloseTo(roofEavesRL(plan(), plan().roofs[0]), 9)
  })

  it('counts in the plan’s roof area for the estimate', async () => {
    const { designQuantities } = await import('../quantities')
    // A shed dormer's flatter roof covers the same ground with less roof than the slope it stands on.
    const with1: Plan = { ...houseOf(rect(12, 8)), roofs: [roof(rect(12, 8), 'hip', { dormers: [dormer({ type: 'shed', pitch: 5, width: 3 })] })] }
    const without: Plan = { ...with1, roofs: [roof(rect(12, 8), 'hip')] }
    const a = designQuantities(with1, null, []).roofs.area
    const b = designQuantities(without, null, []).roofs.area
    expect(a).toBeCloseTo(Math.round(roofGeometry(with1.roofs[0]).area * 10) / 10, 6)
    expect(a).toBeLessThan(b)
  })

  it('builds as a closed solid with the roof', () => {
    const g = roofGeometry(roof(pts, 'dutch', { gables: [false, true, false, true], dormers: [dormer(), dormer({ id: 'd2', edge: 2, type: 'shed', pitch: 10 })] }))
    expect(g.issues).toBeUndefined()
    // Each piece is closed in itself: the roof, and every dormer.
    expect(isWatertight(g.mesh.tris)).toBe(true)
  })
})

/** Outside walls round a ring, on the ground level, and a plan around them. */
function wallsRound(ring: Vec2[], id = 'w'): Wall[] {
  return ring.map((a, i) => ({ id: `${id}${i}`, level: L, a, b: ring[(i + 1) % ring.length], thickness: 0.2, kind: 'external' as const }))
}
function houseOf(ring: Vec2[]): Plan {
  return {
    version: 1,
    levels: [{ id: L, name: 'Ground floor', elevation: 0, height: 2.7 }],
    walls: wallsRound(ring),
    openings: [],
    rooms: [],
    areas: [],
    roofs: [],
    stairs: [],
    furniture: [],
    placement: { e: 1000, n: 1000, rotation: 0, ffl: 50 },
  }
}
const roofed = (ring: Vec2[]) => {
  const p = houseOf(ring)
  return addRoof(p, L, [[-0.1, -0.1], [ring[1][0] + 0.1, -0.1], [ring[1][0] + 0.1, ring[2][1] + 0.1], [-0.1, ring[2][1] + 0.1]], { type: 'hip', pitch: 22.5, overhang: 0.45 })
}
/** The plan with its east wall moved `dx` east (both its ends, and the walls that meet them). */
function moveEast(p: Plan, dx: number): Plan {
  const x = Math.max(...p.walls.flatMap(w => [w.a[0], w.b[0]]))
  const shift = (v: Vec2): Vec2 => (Math.abs(v[0] - x) < 1e-9 ? [v[0] + dx, v[1]] : v)
  return { ...p, walls: p.walls.map(w => ({ ...w, a: shift(w.a), b: shift(w.b) })) }
}

describe('a roof that follows its walls', () => {
  const ring = rect(10, 6)

  it('starts out following them: Roof this building puts it on the walls’ outline', () => {
    const p = roofed(ring)
    expect(roofFollowsWalls(p, p.roofs[0])).toBe(true)
  })

  it('takes the walls’ new outline when a wall moves', () => {
    const p = roofed(ring)
    const next = followWalls(moveEast(p, 2), p)
    expect(next.roofs[0].pts.map(q => q[0])).toContain(12.1)
    expect(roofFollowsWalls(next, next.roofs[0])).toBe(true)
    // Its other settings stay.
    expect(next.roofs[0]).toMatchObject({ id: p.roofs[0].id, pitch: 22.5, overhang: 0.45 })
  })

  it('takes in a wing added to the house', () => {
    const p = roofed(ring)
    // A 4 × 3 wing on the north side: the north wall splits round it.
    const walls: Wall[] = [
      ...p.walls.filter(w => w.id !== 'w2'),
      { id: 'n1', level: L, a: [10, 6], b: [7, 6], thickness: 0.2, kind: 'external' },
      { id: 'n2', level: L, a: [7, 6], b: [7, 9], thickness: 0.2, kind: 'external' },
      { id: 'n3', level: L, a: [7, 9], b: [3, 9], thickness: 0.2, kind: 'external' },
      { id: 'n4', level: L, a: [3, 9], b: [3, 6], thickness: 0.2, kind: 'external' },
      { id: 'n5', level: L, a: [3, 6], b: [0, 6], thickness: 0.2, kind: 'external' },
    ]
    const next = followWalls({ ...p, walls }, p)
    expect(next.roofs[0].pts).toHaveLength(8)
    expect(roofGeometry(next.roofs[0]).error).toBeNull()
  })

  it('leaves a roof reshaped by hand where it is', () => {
    const p = roofed(ring)
    const hand = { ...p, roofs: [{ ...p.roofs[0], pts: p.roofs[0].pts.map((q, i): Vec2 => (i === 1 ? [q[0] + 1, q[1]] : q)) }] }
    expect(roofFollowsWalls(hand, hand.roofs[0])).toBe(false)
    const next = followWalls(moveEast(hand, 2), hand)
    expect(next.roofs[0]).toBe(hand.roofs[0])
  })

  it('leaves a roof the same change moved itself, and one whose walls are gone', () => {
    const p = roofed(ring)
    const both = moveEast(p, 2)
    const own: Plan = { ...both, roofs: [{ ...p.roofs[0], pts: p.roofs[0].pts.map((q): Vec2 => [q[0] + 5, q[1]]) }] }
    expect(followWalls(own, p).roofs[0]).toBe(own.roofs[0])
    const gone = { ...p, walls: [] }
    expect(followWalls(gone, p).roofs[0]).toBe(p.roofs[0])
  })

  it('keeps its gable ends and dormers on the walls they were on', () => {
    const p = roofed(ring)
    const r = { ...p.roofs[0], type: 'gable' as const }
    const fitted = refitRoof(r, p.roofs[0].pts.map((q): Vec2 => (q[0] > 5 ? [q[0] + 2, q[1]] : q)))
    expect(fitted.gables).toEqual(r.gables)
    const withDormer = { ...r, dormers: [{ id: 'd', edge: 0, at: 0.5, width: 1.5, type: 'gable' as const, pitch: 22.5 }] }
    const shifted = [...p.roofs[0].pts.slice(1), p.roofs[0].pts[0]]
    expect(matchEdges(r.pts, shifted)).toEqual([1, 2, 3, 0])
    expect(refitRoof(withDormer, shifted).dormers?.[0].edge).toBe(3)
  })

  it('compares outlines whichever corner they start at', () => {
    expect(sameRing(ring, [...ring.slice(2), ...ring.slice(0, 2)])).toBe(true)
    expect(sameRing(ring, [...ring].reverse())).toBe(false)
  })

  describe('with Undo', () => {
    beforeEach(() => usePlan.getState().load(roofed(ring)))
    it('moves with the wall in one step, and one Undo puts both back', () => {
      const before = usePlan.getState().plan!
      usePlan.getState().commit(p => moveEast(p, 2))
      const after = usePlan.getState().plan!
      expect(after.roofs[0].pts).not.toEqual(before.roofs[0].pts)
      expect(usePlan.getState().past).toHaveLength(1)
      usePlan.getState().undo()
      expect(usePlan.getState().plan).toBe(before)
    })
  })
})

describe('older plans', () => {
  it('load as they were: a roof without the new fields builds the same', () => {
    const old = { id: 'r', level: L, pts: rect(10, 6), type: 'gable', pitch: 22.5, overhang: 0.45, gables: [false, true, false, true], lowEdge: 0 } as Roof
    const g = roofGeometry(old)
    expect(g.error).toBeNull()
    expect(g.issues).toBeUndefined()
    expect(g.height).toBeGreaterThan(0)
    // A gable roof's area is its sloping faces: the plan area with the overhang, over cos(pitch).
    expect(g.area).toBeCloseTo(Math.abs(signedArea(g.outline)) / Math.cos((22.5 * Math.PI) / 180), 6)
  })
})

describe('adding a dormer', () => {
  it('goes in the middle of the longest side without one, never on a gable end', async () => {
    const { newDormer, dormerSides } = await import('../dormers')
    const plan = houseOf(rect(12, 8))
    const r = roof(rect(12, 8), 'gable', { gables: [false, true, false, true] })
    expect(dormerSides(plan, r).map(s => s.id)).toEqual([0, 2])
    // The plan's y is north: edge 0 runs along the south side.
    expect(dormerSides(plan, r)[0].label).toBe('12.0 m side, facing south')
    const first = newDormer(plan, r)!
    expect(first).toMatchObject({ edge: 0, at: 0.5, type: 'gable', pitch: 30 })
    expect(newDormer(plan, { ...r, dormers: [first] })!.edge).toBe(2)
  })
})
