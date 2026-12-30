import { describe, expect, it } from 'vitest'
import { pointInPolygon, signedArea, type Vec2 } from '../../lib/geom'
import { isWatertight } from '../../lib/terrainMesh'
import type { Roof, RoofType } from '../model'
import { addRoof, updateRoof } from '../ops'
import { defaultGables, fallText, FLAT_ROOF, slopeAsDegrees, levelOutlines, ROOF_EDGE, roofGeometry, roofPlateLift } from '../roof'
import { straightSkeleton } from '../skeleton'
import { garageFloor } from './fixtures'

const rect: Vec2[] = [
  [0, 0],
  [10, 0],
  [10, 4],
  [0, 4],
]
const L: Vec2[] = [
  [0, 0],
  [10, 0],
  [10, 4],
  [4, 4],
  [4, 10],
  [0, 10],
]
const T: Vec2[] = [
  [-1, 0],
  [1, 0],
  [1, 5],
  [5, 5],
  [5, 8],
  [-5, 8],
  [-5, 5],
  [-1, 5],
]
const U: Vec2[] = [
  [0, 0],
  [10, 0],
  [10, 8],
  [7, 8],
  [7, 3],
  [3, 3],
  [3, 8],
  [0, 8],
]

const roof = (pts: Vec2[], type: RoofType, patch: Partial<Roof> = {}): Roof => ({
  id: 'r',
  level: 'level_ground',
  pts,
  type,
  pitch: 45,
  overhang: 0,
  gables: defaultGables(pts),
  lowEdge: 0,
  ...patch,
})

/** Plan area of each face, which together must cover the outline exactly. */
function faceArea(pts: Vec2[], speeds: number[]): number {
  const s = straightSkeleton(pts, speeds)
  return s.faces.reduce((t, f) => t + signedArea(f.map(k => s.nodes[k].p)), 0)
}

describe('straight skeleton', () => {
  it('puts a hip roof ridge down the middle of a rectangle', () => {
    const s = straightSkeleton(rect, [1, 1, 1, 1])
    const inner = s.nodes.slice(4)
    expect(inner.map(n => [n.p[0], n.p[1], n.t])).toEqual(
      expect.arrayContaining([
        [2, 2, 2],
        [8, 2, 2],
      ]),
    )
    expect(inner).toHaveLength(2)
  })

  it('runs the ridge out to upright gable ends', () => {
    const s = straightSkeleton(rect, [1, 0, 1, 0])
    const inner = s.nodes.slice(4).map(n => [n.p[0], n.p[1], n.t])
    expect(inner).toEqual(
      expect.arrayContaining([
        [0, 2, 2],
        [10, 2, 2],
      ]),
    )
  })

  it.each([
    ['rectangle', rect],
    ['L', L],
    ['T', T],
    ['U', U],
  ] as const)('covers a %s shape exactly with its faces', (_, pts) => {
    expect(faceArea([...pts], pts.map(() => 1))).toBeCloseTo(signedArea([...pts]), 9)
  })

  it('meets wings of different widths with a valley', () => {
    // T: a 2 m stem meets a 3 m bar; the stem's ridge is lower than the bar's.
    const s = straightSkeleton([...T], T.map(() => 1))
    const heights = s.nodes.slice(T.length).map(n => n.t)
    expect(Math.min(...heights)).toBeCloseTo(1, 9)
    expect(Math.max(...heights)).toBeCloseTo(1.5, 9)
  })
})

describe('roofs', () => {
  it.each(['hip', 'gable', 'skillion', 'flat'] as const)('builds a closed %s roof solid', type => {
    for (const pts of [rect, L, T, U]) {
      const g = roofGeometry(roof([...pts], type, { overhang: 0.45 }))
      expect(g.error).toBeNull()
      expect(isWatertight(g.mesh.tris)).toBe(true)
    }
  })

  it('reaches the expected height for its pitch', () => {
    // 4 m wide at 45° with no overhang: ridge 2 m above the eaves.
    expect(roofGeometry(roof(rect, 'hip')).height).toBeCloseTo(2 + ROOF_EDGE, 9)
    expect(roofGeometry(roof(rect, 'gable')).height).toBeCloseTo(2 + ROOF_EDGE, 9)
    // a skillion rises across the full width from its low edge
    expect(roofGeometry(roof(rect, 'skillion', { lowEdge: 0 })).height).toBeCloseTo(4 + ROOF_EDGE, 9)
  })

  it('measures the sloping roof area', () => {
    // every face slopes at 45°, so the roof is √2 times the plan area
    expect(roofGeometry(roof(rect, 'hip')).area).toBeCloseTo(40 * Math.SQRT2, 6)
    // the overhang adds to both
    const g = roofGeometry(roof(rect, 'hip', { overhang: 0.5 }))
    expect(g.area).toBeCloseTo(11 * 5 * Math.SQRT2, 6)
  })

  describe('gable ends on a house with wings (roofs-interior-13)', () => {
    const height = (pts: Vec2[]) => roofGeometry(roof(pts, 'gable')).height
    /** The middle of each gable end, to say which they are. */
    const at = (pts: Vec2[]) => defaultGables(pts).flatMap((g, i) => (g ? [pts[i].map((v, k) => (v + pts[(i + 1) % pts.length][k]) / 2)] : []))
    const shapes: Record<string, { pts: Vec2[]; ends: number[][] }> = {
      L: { pts: [[0, 0], [12, 0], [12, 6], [6, 6], [6, 12], [0, 12]], ends: [[12, 3], [3, 12]] },
      T: { pts: [[0, 0], [16, 0], [16, 6], [11, 6], [11, 14], [5, 14], [5, 6], [0, 6]], ends: [[16, 3], [8, 14], [0, 3]] },
      plus: { pts: [[5, 0], [11, 0], [11, 5], [16, 5], [16, 11], [11, 11], [11, 16], [5, 16], [5, 11], [0, 11], [0, 5], [5, 5]], ends: [[8, 0], [16, 8], [8, 16], [0, 8]] },
    }
    it.each(Object.keys(shapes))('puts one on the end of each wing of an %s, no higher than its hip roof', name => {
      const { pts, ends } = shapes[name]
      expect(at(pts)).toEqual(ends)
      expect(height(pts)).toBeCloseTo(roofGeometry(roof(pts, 'hip')).height, 6)
    })
  })

  it('puts gable ends on the short ends of each wing', () => {
    expect(defaultGables(rect)).toEqual([false, true, false, true])
    // L: the ends of both wings
    expect(defaultGables(L)).toEqual([false, true, false, false, true, false])
  })

  it('draws ridges and hips but not lines inside one roof plane', () => {
    const hip = roofGeometry(roof(rect, 'hip'))
    expect(hip.lines).toHaveLength(5) // ridge and four hips
    const gable = roofGeometry(roof(rect, 'gable'))
    expect(gable.lines).toHaveLength(1) // just the ridge
  })

  describe('the eaves level at the wall plate', () => {
    // 10 × 4 m walls at 45°: the ridge is 2 m above the plate, whatever the overhang.
    const zs = (r: Roof) => roofGeometry(r).mesh.pos.filter((_, i) => i % 3 === 2)

    it.each(['hip', 'gable'] as const)('keeps a %s roof’s ridge where it is as the overhang widens, and runs the eave down past the plate', type => {
      for (const overhang of [0, 0.45, 0.9]) {
        const g = roofGeometry(roof(rect, type, { overhang, plateLift: 0 }))
        expect(g.height).toBeCloseTo(2 + ROOF_EDGE, 9)
        expect(Math.max(...zs(roof(rect, type, { overhang, plateLift: 0 })))).toBeCloseTo(2 + ROOF_EDGE, 9)
        // The underside of the eave is the overhang × tan(pitch) below the top of the walls.
        expect(Math.min(...zs(roof(rect, type, { overhang, plateLift: 0 })))).toBeCloseTo(-overhang, 9)
        expect(isWatertight(g.mesh.tris)).toBe(true)
      }
    })

    it('does the same for a skillion: its low side is the roof’s depth above the plate at the wall', () => {
      for (const overhang of [0, 0.45, 0.9]) {
        const g = roofGeometry(roof(rect, 'skillion', { lowEdge: 0, overhang, plateLift: 0 }))
        // It rises 4 m across the walls, and on over the high side's overhang.
        expect(g.height).toBeCloseTo(4 + overhang + ROOF_EDGE, 9)
        expect(isWatertight(g.mesh.tris)).toBe(true)
      }
    })

    it.each(['hip', 'gable', 'skillion'] as const)('builds a closed %s roof on every shape', type => {
      for (const pts of [rect, L, T, U]) {
        const g = roofGeometry(roof([...pts], type, { overhang: 0.6, pitch: 30, plateLift: 0 }))
        expect(g.error).toBeNull()
        expect(isWatertight(g.mesh.tris)).toBe(true)
      }
    })

    it('leaves a roof saved before that at the height it had, and holds it there when its overhang changes', () => {
      // Saved with a 0.5 m overhang at 45°: the eaves level was out at its edge, so the roof sits 0.5 m higher at the wall.
      const old = roof(rect, 'hip', { overhang: 0.5 })
      expect(old.plateLift).toBeUndefined()
      expect(roofPlateLift(old)).toBeCloseTo(0.5, 9)
      expect(roofGeometry(old).height).toBeCloseTo(2.5 + ROOF_EDGE, 9)
      expect(Math.min(...zs(old))).toBe(0)
      // Widening it writes that lift down first: the ridge stays put.
      const plan = { ...garageFloor(), roofs: [old] }
      const wider = updateRoof(plan, 'r', { overhang: 0.9 }).roofs[0]
      expect(wider.plateLift).toBeCloseTo(0.5, 9)
      expect(roofGeometry(wider).height).toBeCloseTo(2.5 + ROOF_EDGE, 9)
      // A change that isn't to its slope leaves it as it was saved.
      expect(updateRoof(plan, 'r', { lowEdge: 1 }).roofs[0].plateLift).toBeUndefined()
      // A flat roof has no slope to lift.
      expect(roofPlateLift(roof(rect, 'flat', { overhang: 0.5 }))).toBe(0)
    })

    it('gives every new roof the eaves level at the wall plate', () => {
      const p = addRoof(garageFloor(), 'level_ground', rect, { type: 'hip', pitch: 45, overhang: 0.6 })
      expect(p.roofs[0].plateLift).toBe(0)
      expect(roofGeometry(p.roofs[0]).height).toBeCloseTo(2 + ROOF_EDGE, 9)
    })
  })

  it('roofs the garage floor from the outside of its walls', () => {
    const plan = garageFloor()
    const outlines = levelOutlines(plan.walls)
    expect(outlines).toHaveLength(1)
    const outline = outlines.find(o => pointInPolygon(3.8, 7, o))!
    // garage and east wing, out to the outside face of the walls
    expect(Math.abs(signedArea(outline))).toBeGreaterThan(70)
    const p = addRoof(plan, 'level_ground', outline, { type: 'hip', pitch: 22.5, overhang: 0.45 })
    const g = roofGeometry(p.roofs[0])
    expect(g.error).toBeNull()
    expect(isWatertight(g.mesh.tris)).toBe(true)
  })
})

describe('a flat roof’s fall', () => {
  const flat = (patch: Partial<Roof> = {}) => roof(rect, 'flat', { overhang: 0.3, lowEdge: 0, ...patch })

  it('is dead level when it has none, as flat roofs always were', () => {
    const before = roofGeometry(flat())
    const none = roofGeometry(flat({ fall: 0 }))
    expect(before.height).toBeCloseTo(FLAT_ROOF, 9)
    expect(none.height).toBe(before.height)
    expect(none.area).toBe(before.area)
    expect(none.mesh.pos).toEqual(before.mesh.pos)
  })

  it('falls towards its low side, and its sloping area grows a little with it', () => {
    const level = roofGeometry(flat())
    const g = roofGeometry(flat({ fall: 2 }))
    // Across 4 m plus the overhang both sides, from the low side (y = 0) up.
    const run = 4 + 0.6
    expect(g.height).toBeCloseTo(FLAT_ROOF + run * Math.tan((2 * Math.PI) / 180), 9)
    expect(g.area).toBeCloseTo(level.area / Math.cos((2 * Math.PI) / 180), 9)
    expect(isWatertight(g.mesh.tris)).toBe(true)
    // The other way round when its low side is the far edge.
    const back = roofGeometry(flat({ fall: 2, lowEdge: 2 }))
    const zAt = (geo: typeof g, y: number) => Math.max(...geo.outline.flatMap((p, i) => (Math.abs(p[1] - y) < 1e-6 ? [geo.mesh.pos[3 * i + 2]] : [])))
    expect(zAt(back, -0.3)).toBeGreaterThan(zAt(back, 4.3))
  })

  it('reads 1 in N as degrees and says it back that way', () => {
    expect(Number(slopeAsDegrees('1 in 60'))).toBeCloseTo((Math.atan(1 / 60) * 180) / Math.PI, 2)
    expect(Number(slopeAsDegrees('1:50'))).toBeCloseTo((Math.atan(1 / 50) * 180) / Math.PI, 2)
    expect(slopeAsDegrees('1.5')).toBe('1.5')
    expect(fallText(1)).toBe('1 in 57')
  })

  it('is what a new flat roof takes from New roofs', () => {
    const p = addRoof(garageFloor(), 'level_ground', rect, { type: 'flat', pitch: 22.5, overhang: 0.3, fall: 1.5 })
    expect(p.roofs[0].fall).toBe(1.5)
    const hip = addRoof(garageFloor(), 'level_ground', rect, { type: 'hip', pitch: 22.5, overhang: 0.3, fall: 1.5 })
    expect(hip.roofs[0].fall).toBeUndefined()
  })
})

describe('a roof that meets a storey', () => {
  it('has no overhang on that side, rises to the wall there, and builds closed whatever its type', () => {
    for (const type of ['hip', 'gable', 'skillion', 'flat', 'dutch'] as const) {
      const r = roof(rect, type, { pitch: 22.5, overhang: 0.45, lowEdge: 0, sides: ['eaves', 'eaves', 'wall', 'eaves'] })
      const g = roofGeometry(r)
      expect(g.error, type).toBeNull()
      expect(isWatertight(g.mesh.tris), type).toBe(true)
      // The back edge (y = 4) stays on the wall line; the others reach out by the overhang.
      expect(Math.max(...g.outline.map(p => p[1])), type).toBeCloseTo(4, 9)
      expect(Math.min(...g.outline.map(p => p[1])), type).toBeCloseTo(-0.45, 9)
    }
    // A hip that dies into the wall: its front face runs all the way up to it.
    const hip = roofGeometry(roof(rect, 'hip', { pitch: 45, overhang: 0, sides: ['eaves', 'eaves', 'wall', 'eaves'] }))
    expect(hip.height).toBeCloseTo(4 + ROOF_EDGE, 9)
  })

  it('leaves a roof with every side open just as it was', () => {
    const open = roof(L, 'hip', { overhang: 0.45, plateLift: 0 })
    const said = { ...open, sides: L.map(() => 'eaves' as const) }
    expect(roofGeometry(said).mesh.pos).toEqual(roofGeometry(open).mesh.pos)
    expect(roofGeometry(said).area).toBe(roofGeometry(open).area)
  })
})
