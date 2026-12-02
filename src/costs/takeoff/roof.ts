// What the roof trade counts in the plan, for its build-up (../buildup/roof.ts): each roof that
// builds, as the estimate's roofing line counts them (q.roofs), with its sloping area and the true
// length of its eaves, ridges, hips, valleys, barges (the sloping edges of gable ends) and the
// edges where it meets a wall. Worked out for the estimate only, from the settled plan.
//
// The lengths are read off the roof's own solid (roofGeometry's mesh, built from the pitch): its
// upward faces are the roof's surface, and each edge of that surface is sorted by how the faces
// either side of it meet, so a ridge, hip or valley is measured on the slope, not as seen from above.

import { floorRL, type Plan, type Roof } from '../../plan/model'
import type { DesignQuantities } from '../../plan/quantities'
import { roofGeometry, roofSide, simplifyRing, type RoofGeometry } from '../../plan/roof'
import { roofEavesRL } from '../../plan/roofline'

/** The lengths along a roof's edges and creases, measured on the slope (m). */
export interface RoofEdges {
  /** Its low edges, where the gutters go. */
  eaves: number
  /** Level creases at the top, where two faces meet. */
  ridges: number
  /** Sloping creases that stand out, from a corner up to a ridge. */
  hips: number
  /** Sloping creases that run in, where two faces drain into each other. */
  valleys: number
  /** Sloping (or high) edges that end in the open: the rakes of gable ends, the sides and top of a skillion. */
  barges: number
  /** Edges where the roof meets a wall: against a storey above, or at the foot of a gablet. */
  flashings: number
}

export interface RoofPiece extends RoofEdges {
  id: string
  /** Sloping area, to 0.1 m² as the estimate counts it. */
  area: number
  /** How many downpipes its gutters take, at least two (see DOWNPIPE_EVERY). */
  downpipes: number
  /** How far each downpipe runs, from the eaves down to the lowest floor (m). */
  drop: number
}

export interface RoofTakeoff extends RoofEdges {
  /** Every roof that builds, as the roofing line counts them. */
  roofs: RoofPiece[]
  /** Their sloping area added up, as the roofing line has it (m²). */
  area: number
  /** Downpipes on every roof. */
  downpipes: number
  /** Downpipe length on every roof (m). */
  downpipeLength: number
}

/** One downpipe for each this many metres of gutter, and at least two a roof (a common roof plumber's rule). */
export const DOWNPIPE_EVERY = 12
/** A downpipe runs at least this far (m), from a single storey's eaves into the stormwater pipe. */
export const MIN_DROP = 2.4

type P3 = [number, number, number]

const EDGE_KEYS: (keyof RoofEdges)[] = ['eaves', 'ridges', 'hips', 'valleys', 'barges', 'flashings']
const none = (): RoofEdges => ({ eaves: 0, ridges: 0, hips: 0, valleys: 0, barges: 0, flashings: 0 })

/** Points closer than this are one point (m). */
const WELD = 1e-4
/** A face whose normal points up less than this is upright (a wall of the solid), not roof surface. */
const UPRIGHT = 0.01
/** Heights closer than this are level (m). */
const LEVEL = 1e-3

/** How far plan point p is from the segment a–b. */
function offSegment(p: P3, a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const l2 = dx * dx + dy * dy
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))
}

/** The lengths along one roof's edges and creases, read off its solid. */
export function roofEdges(roof: Roof, g: RoofGeometry): RoofEdges {
  const out = none()
  const pos = g.mesh.pos
  const tris = g.mesh.tris
  if (g.error || !tris.length) return out
  // Weld the solid's corners, so faces built apart still share their edges.
  const key = new Map<string, number>()
  const pts: P3[] = []
  const at: number[] = []
  for (let i = 0; i < pos.length / 3; i++) {
    const p: P3 = [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]]
    const k = `${Math.round(p[0] / WELD)},${Math.round(p[1] / WELD)},${Math.round(p[2] / WELD)}`
    let j = key.get(k)
    if (j === undefined) {
      j = pts.length
      pts.push(p)
      key.set(k, j)
    }
    at.push(j)
  }
  // Each face's corners and its outward normal.
  const faces: { v: [number, number, number]; n: P3 }[] = []
  for (let t = 0; t < tris.length; t += 3) {
    const v: [number, number, number] = [at[tris[t]], at[tris[t + 1]], at[tris[t + 2]]]
    if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) continue
    const [a, b, c] = v.map(i => pts[i])
    const u: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const w: P3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const n: P3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    const l = Math.hypot(...n)
    if (!(l > 1e-12)) continue
    faces.push({ v, n: [n[0] / l, n[1] / l, n[2] / l] })
  }
  const top = (f: (typeof faces)[number]) => f.n[2] > UPRIGHT
  const upright = (f: (typeof faces)[number]) => Math.abs(f.n[2]) <= UPRIGHT
  // Every edge and the faces on it.
  const edges = new Map<string, { a: number; b: number; on: number[] }>()
  faces.forEach((f, i) => {
    for (let k = 0; k < 3; k++) {
      const a = f.v[k]
      const b = f.v[(k + 1) % 3]
      const id = a < b ? `${a}:${b}` : `${b}:${a}`
      const e = edges.get(id)
      if (e) e.on.push(i)
      else edges.set(id, { a: Math.min(a, b), b: Math.max(a, b), on: [i] })
    }
  })
  // The plan edges of the outline where the roof meets the wall of a storey: flashed, whatever their slope.
  const simple = simplifyRing(roof.pts)
  const walled = roof.sides?.some(s => s === 'wall')
    ? simple.edges.flatMap((e, k) => (roofSide(roof, e) === 'wall' && g.outline[k] && g.outline[(k + 1) % g.outline.length] ? [[g.outline[k], g.outline[(k + 1) % g.outline.length]] as const] : []))
    : []
  const third = (f: (typeof faces)[number], a: number, b: number) => pts[f.v.find(x => x !== a && x !== b)!]

  for (const { a, b, on } of edges.values()) {
    const tops = on.filter(i => top(faces[i]))
    if (!tops.length) continue
    const A = pts[a]
    const B = pts[b]
    const len = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2])
    const level = Math.abs(A[2] - B[2]) < LEVEL
    if (tops.length >= 2) {
      // Two roof faces: how the second stands against the first's plane says what the crease is.
      const f = faces[tops[0]]
      const C = third(faces[tops[1]], a, b)
      const s = f.n[0] * (C[0] - A[0]) + f.n[1] * (C[1] - A[1]) + f.n[2] * (C[2] - A[2])
      if (Math.abs(s) < WELD) continue // one plane: no crease
      if (s < 0) out[level ? 'ridges' : 'hips'] += len
      else out.valleys += len
      continue
    }
    // An edge of the roof's surface.
    const C = third(faces[tops[0]], a, b)
    const hi = Math.max(A[2], B[2])
    const others = on.filter(i => !top(faces[i])).map(i => faces[i])
    if (walled.some(([p, q]) => offSegment(A, p, q) < 1e-3 && offSegment(B, p, q) < 1e-3)) out.flashings += len
    else if (level && C[2] >= A[2] - WELD) out.eaves += len
    else if (others.some(o => upright(o) && third(o, a, b)[2] > hi + WELD)) out.flashings += len
    else if (others.some(o => !upright(o))) out[level ? 'flashings' : 'valleys'] += len
    else out.barges += len
  }
  return out
}

/** Each roof that builds, as the roofing line counts it, with its edges, gutters and downpipes. */
export function roofTakeoff(plan: Plan, q: DesignQuantities): RoofTakeoff | null {
  const ids = new Set(q.roofs.ids)
  if (!ids.size) return null
  const low = floorRL(plan)
  const out: RoofTakeoff = { ...none(), roofs: [], area: q.roofs.area, downpipes: 0, downpipeLength: 0 }
  for (const r of plan.roofs) {
    if (!ids.has(r.id)) continue
    const g = roofGeometry(r)
    if (g.error) continue
    const e = roofEdges(r, g)
    const downpipes = e.eaves > 0 ? Math.max(2, Math.ceil(e.eaves / DOWNPIPE_EVERY - 1e-9)) : 0
    const drop = Math.max(MIN_DROP, roofEavesRL(plan, r) - low)
    out.roofs.push({ id: r.id, area: Math.round(g.area * 10) / 10, ...e, downpipes, drop })
    for (const k of EDGE_KEYS) out[k] += e[k]
    out.downpipes += downpipes
    out.downpipeLength += downpipes * drop
  }
  return out.roofs.length ? out : null
}
