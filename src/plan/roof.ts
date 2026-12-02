import { pointInPolygon, signedArea, type Vec2 } from '../lib/geom'
import { triangulate } from '../lib/triangulate'
import { buildingOutline, planarFaces } from './geometry'
import type { Dormer, Roof, RoofSide, Wall } from './model'
import { straightSkeleton } from './skeleton'

/** Depth of the roof at its edge (fascia and roof sheeting), m. */
export const ROOF_EDGE = 0.15
/** Total depth of a flat roof, m. */
export const FLAT_ROOF = 0.3

/** A closed solid: xyz triples in the plan's frame, z measured up from the top of the walls. */
export interface RoofMesh {
  pos: number[]
  tris: number[]
}

export interface RoofGeometry {
  /** Outline including the overhang. */
  outline: Vec2[]
  /** Ridges, hips and valleys seen from above. */
  lines: [Vec2, Vec2][]
  mesh: RoofMesh
  /** Highest point above the top of the walls. */
  height: number
  /** Area of the sloping roof surface. */
  area: number
  /** Why the roof could not be built, if it couldn't. */
  error: string | null
  /** What was left off a roof that built (a dormer that doesn't fit), to say beside it. */
  issues?: string[]
}

const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]]
const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1]
const cross = (a: Vec2, b: Vec2) => a[0] * b[1] - a[1] * b[0]
const unit = (v: Vec2): Vec2 => {
  const l = Math.hypot(v[0], v[1]) || 1
  return [v[0] / l, v[1] / l]
}

/** Drop repeated points and corners where the outline runs straight on. Returns the
 * kept points and, for each kept edge, the index of the original edge it starts with. */
export function simplifyRing(pts: Vec2[]): { pts: Vec2[]; edges: number[] } {
  let idx = pts.map((_, i) => i)
  for (let changed = true; changed && idx.length >= 3; ) {
    changed = false
    for (let k = 0; k < idx.length; k++) {
      const a = pts[idx[(k - 1 + idx.length) % idx.length]]
      const b = pts[idx[k]]
      const c = pts[idx[(k + 1) % idx.length]]
      const u = sub(b, a)
      const v = sub(c, b)
      const lu = Math.hypot(u[0], u[1])
      const lv = Math.hypot(v[0], v[1])
      const straight = lu > 1e-6 && lv > 1e-6 && Math.abs(cross(u, v)) / (lu * lv) < 1e-6 && dot(u, v) > 0
      if (lv <= 1e-6 || straight) {
        // drop b: the edge a->b carries on to c
        idx = idx.filter((_, i) => i !== k)
        changed = true
        break
      }
    }
  }
  // Each kept point starts the edge that leaves it.
  return { pts: idx.map(i => pts[i]), edges: idx }
}

/** Move every edge of a counter-clockwise ring outwards by d, or each edge i by d[i]. */
export function growRing(pts: Vec2[], d: number | number[]): Vec2[] {
  const n = pts.length
  const by = (i: number) => (typeof d === 'number' ? d : (d[i] ?? 0))
  if (typeof d === 'number' ? Math.abs(d) < 1e-9 : d.every(x => Math.abs(x) < 1e-9)) return pts.map(p => [p[0], p[1]] as Vec2)
  return pts.map((p, i) => {
    const prev = pts[(i - 1 + n) % n]
    const next = pts[(i + 1) % n]
    const u = unit(sub(p, prev))
    const v = unit(sub(next, p))
    const nu: Vec2 = [u[1], -u[0]] // right of the edge = outside
    const nv: Vec2 = [v[1], -v[0]]
    const du = by((i - 1 + n) % n)
    const dv = by(i)
    const den = cross(u, v)
    if (Math.abs(den) < 1e-9) return [p[0] + nu[0] * Math.max(du, dv), p[1] + nu[1] * Math.max(du, dv)] as Vec2
    // intersection of the two shifted edge lines
    const a: Vec2 = [p[0] + nu[0] * du, p[1] + nu[1] * du]
    const b: Vec2 = [p[0] + nv[0] * dv, p[1] + nv[1] * dv]
    const s = cross(sub(b, a), v) / den
    return [a[0] + u[0] * s, a[1] + u[1] * s] as Vec2
  })
}

/** How each edge of a roof's outline meets its wall line (see Roof.sides): open eaves unless it says. */
export const roofSide = (roof: Pick<Roof, 'sides'>, i: number): RoofSide => roof.sides?.[i] ?? 'eaves'

/** A roof with a low side to choose on the plan: a skillion, or a flat roof with a fall. */
export const hasLowSide = (roof: Pick<Roof, 'type' | 'fall'>) => roof.type === 'skillion' || fallTan(roof) > 0

/** A roof with markers on its edges to click: gable or hipped ends, or the low side. */
export const hasRoofMarkers = (roof: Pick<Roof, 'type' | 'fall'>) => roof.type === 'gable' || roof.type === 'dutch' || hasLowSide(roof)

/** Whether a roof meets a storey on any side, so it has no overhang there. */
export const meetsStorey = (roof: Pick<Roof, 'sides'>) => !!roof.sides?.some(s => s === 'wall' || s === 'gutter')

/** Outer outlines (outside face of the walls) of the buildings on one level, counter-clockwise. */
export function levelOutlines(walls: Wall[]): Vec2[][] {
  return buildingOutline(planarFaces(walls))
    .outlines.map(o => simplifyRing([...o].reverse()).pts)
    .filter(o => o.length >= 3 && signedArea(o) > 0)
}

/** The outline of the building around point p, or null. */
export function outlineAround(walls: Wall[], p: Vec2): Vec2[] | null {
  return levelOutlines(walls).find(o => pointInPolygon(p[0], p[1], o)) ?? null
}

/** Gable ends for a new gable roof: the short end edges of each wing. */
export function defaultGables(pts: Vec2[]): boolean[] {
  const n = pts.length
  const len = pts.map((p, i) => Math.hypot(pts[(i + 1) % n][0] - p[0], pts[(i + 1) % n][1] - p[1]))
  const convex = pts.map((p, i) => cross(sub(p, pts[(i - 1 + n) % n]), sub(pts[(i + 1) % n], p)) > 0)
  const ends = pts.map((_, i) => convex[i] && convex[(i + 1) % n])
  let g = pts.map((_, i) => ends[i] && len[i] < len[(i - 1 + n) % n] - 1e-6 && len[i] < len[(i + 1) % n] - 1e-6)
  if (!g.some(Boolean)) {
    // e.g. a square: take the first end edge and any end edge running the opposite way
    const first = ends.findIndex(Boolean)
    if (first >= 0) {
      const d = unit(sub(pts[(first + 1) % n], pts[first]))
      g = pts.map((p, i) => {
        if (!ends[i]) return false
        const e = unit(sub(pts[(i + 1) % n], p))
        return i === first || dot(d, e) < -0.999
      })
    }
  }
  // Two gables can't share a corner.
  for (let i = 0; i < n; i++) if (g[i] && g[(i + 1) % n]) g[(i + 1) % n] = false
  return g
}

/**
 * Click a gable roof's end marker: a hipped end becomes a gable and a gable end becomes hipped.
 * Two gable ends can't share a corner, so a new gable hips the ends either side of it; `hipped`
 * says how many that changed, for the plan to say so.
 */
export function toggleGable(gables: boolean[], n: number, m: number): { gables: boolean[]; hipped: number } {
  const g = Array.from({ length: n }, (_, i) => !!gables[i])
  g[m] = !g[m]
  let hipped = 0
  if (g[m])
    for (const j of [(m + 1) % n, (m - 1 + n) % n])
      if (j !== m && g[j]) {
        g[j] = false
        hipped++
      }
  return { gables: g, hipped }
}

/** The steepest fall a flat roof takes (degrees): any more and it's a skillion. */
export const MAX_FALL = 10

/** A flat roof's fall as a slope (rise over run); 0 for one that's dead level, as flat roofs were drawn before falls. */
export const fallTan = (roof: Pick<Roof, 'type' | 'fall'>) =>
  roof.type === 'flat' && typeof roof.fall === 'number' && Number.isFinite(roof.fall) && roof.fall > 0 ? Math.tan((Math.min(roof.fall, MAX_FALL) * Math.PI) / 180) : 0

/** "1 in 57": a fall in degrees as people say it. */
export const fallText = (deg: number) => `1 in ${Math.round(1 / Math.tan((Math.min(deg, MAX_FALL) * Math.PI) / 180))}`

/** A slope typed as "1 in 60" (or "1:60") read as degrees; anything else is left for the box to read. */
export function slopeAsDegrees(typed: string): string {
  const m = typed.match(/^\s*1\s*(?:in|:)\s*(\d+(?:\.\d+)?)\s*$/i)
  const n = m ? Number(m[1]) : NaN
  return n > 0 ? ((Math.atan(1 / n) * 180) / Math.PI).toFixed(2) : typed
}

const pitchTan = (pitch: number) => Math.tan((Math.min(Math.max(pitch, 1), 75) * Math.PI) / 180)

/** How far a sloping roof's surface drops from the wall line to the outer edge of its overhang (m). */
export const eaveDrop = (roof: Pick<Roof, 'type' | 'pitch' | 'overhang'>) => (roof.type === 'flat' ? 0 : Math.max(0, roof.overhang) * pitchTan(roof.pitch))

/**
 * How far the roof's surface sits above its usual height over the wall line: its own `plateLift`,
 * or for a roof saved before eaves were taken at the wall plate, the drop of its overhang (the
 * eaves level used to be applied out at the overhang's edge, which put the roof that much higher).
 */
export const roofPlateLift = (roof: Pick<Roof, 'type' | 'pitch' | 'overhang' | 'plateLift'>) =>
  roof.type === 'flat' ? 0 : typeof roof.plateLift === 'number' && Number.isFinite(roof.plateLift) ? roof.plateLift : eaveDrop(roof)

/**
 * An older roof keeps its height at the wall when its overhang, pitch or type changes: the lift
 * it had is written down first, so from then on a wider overhang runs down past the wall instead
 * of lifting the ridge. Roofs that already say (every new one) come back as they are.
 */
export function keepPlateLift(before: Roof, after: Roof): Roof {
  if (after.plateLift !== undefined || before.plateLift !== undefined) return after
  if (before.overhang === after.overhang && before.pitch === after.pitch && before.type === after.type) return after
  return { ...after, plateLift: Math.round(roofPlateLift(before) * 1000) / 1000 }
}

class MeshBuilder {
  pos: number[] = []
  tris: number[] = []
  add(x: number, y: number, z: number): number {
    this.pos.push(x, y, z)
    return this.pos.length / 3 - 1
  }
  /** Add a triangle, flipped if needed so it faces along `out`. */
  tri(a: number, b: number, c: number, out: [number, number, number]) {
    const P = this.pos
    const ux = P[3 * b] - P[3 * a]
    const uy = P[3 * b + 1] - P[3 * a + 1]
    const uz = P[3 * b + 2] - P[3 * a + 2]
    const vx = P[3 * c] - P[3 * a]
    const vy = P[3 * c + 1] - P[3 * a + 1]
    const vz = P[3 * c + 2] - P[3 * a + 2]
    const nx = uy * vz - uz * vy
    const ny = uz * vx - ux * vz
    const nz = ux * vy - uy * vx
    if (nx * out[0] + ny * out[1] + nz * out[2] >= 0) this.tris.push(a, b, c)
    else this.tris.push(a, c, b)
  }
  /** Triangulate a planar polygon given its 2D coordinates in some frame of its plane. */
  polygon(ids: number[], flat: Vec2[], out: [number, number, number]) {
    for (const [a, b, c] of triangulate(flat)) this.tri(ids[a], ids[b], ids[c], out)
  }
  /** A planar polygon given in 3D: flattened onto the plane it's in, then triangulated. */
  polygon3(ids: number[], pts: [number, number, number][], out: [number, number, number]) {
    // Drop the axis the plane faces most along.
    const ax = Math.abs(out[0]) >= Math.abs(out[1]) && Math.abs(out[0]) >= Math.abs(out[2]) ? 0 : Math.abs(out[1]) >= Math.abs(out[2]) ? 1 : 2
    const keep = [0, 1, 2].filter(k => k !== ax)
    this.polygon(ids, pts.map(p => [p[keep[0]], p[keep[1]]] as Vec2), out)
  }
  /** Bottom face and vertical sides of a prism whose top corners are `top`. */
  base(ring: Vec2[], top: number[]) {
    const bottom = ring.map(p => this.add(p[0], p[1], 0))
    this.polygon(bottom, ring, [0, 0, -1])
    const n = ring.length
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      const d = unit(sub(ring[j], ring[i]))
      const out: [number, number, number] = [d[1], -d[0], 0]
      this.tri(bottom[i], bottom[j], top[j], out)
      this.tri(bottom[i], top[j], top[i], out)
    }
  }
  /**
   * The underside and sides of a roof whose top corners (`top`, at heights `topZ`) are round
   * `ring`, the outline with its overhang. Over the walls (`inner`, the eaves line, corner for
   * corner with `ring`) it's flat at z = 0, the top of the walls. Where the overhang runs down
   * below that, its underside follows it down from the wall line, keeping the roof's depth at
   * the edge. A roof that stays above the walls all round is the plain prism it always was.
   */
  under(inner: Vec2[], ring: Vec2[], top: number[], topZ: number[], edge: number) {
    const low = topZ.map(z => Math.min(0, z - edge))
    if (inner.length !== ring.length || low.every(z => z > -1e-9)) return this.base(ring, top)
    const outer = ring.map((p, i) => this.add(p[0], p[1], low[i]))
    const mid = inner.map(p => this.add(p[0], p[1], 0))
    this.polygon(mid, inner, [0, 0, -1])
    const n = ring.length
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      this.tri(mid[i], mid[j], outer[j], [0, 0, -1])
      this.tri(mid[i], outer[j], outer[i], [0, 0, -1])
      const d = unit(sub(ring[j], ring[i]))
      const out: [number, number, number] = [d[1], -d[0], 0]
      this.tri(outer[i], outer[j], top[j], out)
      this.tri(outer[i], top[j], top[i], out)
    }
  }
}

const cache = new WeakMap<Roof, RoofGeometry>()

/** `edge` is the roof's depth at the eaves; printing asks for a thicker one at small scales. */
export function roofGeometry(roof: Roof, edge = ROOF_EDGE): RoofGeometry {
  if (edge !== ROOF_EDGE) return buildRoof(roof, edge)
  const hit = cache.get(roof)
  if (hit) return hit
  const g = buildRoof(roof, edge)
  cache.set(roof, g)
  return g
}

function failed(outline: Vec2[], error: string): RoofGeometry {
  return { outline, lines: [], mesh: { pos: [], tris: [] }, height: 0, area: 0, error }
}

function buildRoof(roof: Roof, edge: number): RoofGeometry {
  const simple = simplifyRing(roof.pts)
  if (simple.pts.length < 3) return failed(roof.pts, 'The roof outline needs at least three corners.')
  if (signedArea(simple.pts) <= 0) return failed(roof.pts, 'The roof outline crosses itself.')
  // Each kept edge's side: where it meets a storey there's no overhang.
  const sides = simple.edges.map(e => roofSide(roof, e))
  const outline = growRing(simple.pts, roof.sides ? sides.map(sd => (sd === 'eaves' ? roof.overhang : 0)) : roof.overhang)
  if (signedArea(outline) <= 0) return failed(outline, 'The roof outline crosses itself.')
  const n = outline.length
  const m = new MeshBuilder()
  const tan = pitchTan(roof.pitch)
  // The roof is built up from the outer edge of its overhang; this puts its surface over the wall
  // line where it belongs (the roof's depth above the eaves line, plus any lift an older roof keeps).
  // A roof that meets a storey on some side sits on its walls with a level soffit all round, its
  // surface its own depth above the eaves line at the edge of each overhang: so it's as deep where
  // it meets that storey's wall, with no overhang, as at its eaves.
  const shift = meetsStorey(roof) ? 0 : roofPlateLift(roof) - eaveDrop(roof)

  if (roof.type === 'flat' || roof.type === 'skillion') {
    let heights = outline.map(() => Math.max(FLAT_ROOF, edge))
    const fall = roof.type === 'flat' ? fallTan(roof) : tan
    if (roof.type === 'skillion' || fall > 0) {
      // the kept edge that the chosen low edge became part of
      const low = keptEdge(simple.edges, roof.lowEdge)
      const a = outline[low]
      const nrm = unit(sub(outline[(low + 1) % n], a))
      const inward: Vec2 = [-nrm[1], nrm[0]]
      if (roof.type === 'skillion') heights = outline.map(p => edge + dot(sub(p, a), inward) * tan + shift)
      else heights = outline.map((p, i) => heights[i] + dot(sub(p, a), inward) * fall)
    }
    const top = outline.map((p, i) => m.add(p[0], p[1], heights[i]))
    m.under(simple.pts, outline, top, heights, edge)
    const normal: [number, number, number] = [0, 0, 1]
    m.polygon(top, outline, normal)
    const area = Math.abs(signedArea(outline)) / Math.cos(Math.atan(fall))
    return { outline, lines: [], mesh: m, height: Math.max(...heights), area, error: null }
  }

  // Hip, gable and Dutch gable roofs: every edge slopes at the pitch, except gable ends which stand
  // upright, and sides against the wall of a storey above, which the roof rises to and stops at.
  const z0 = edge + shift
  const ends = simple.edges.map(e => (roof.type === 'gable' || roof.type === 'dutch') && !!roof.gables[e])
  for (let i = 0; i < n; i++) if (ends[i] && ends[(i + 1) % n]) ends[(i + 1) % n] = false
  const walls = sides.map(sd => sd === 'wall')
  const upright = ends.map((g, i) => g || walls[i])
  let built: SkeletonRoof | string
  if (roof.type === 'dutch' && ends.some(Boolean) && !walls.some(Boolean)) built = dutchRoof(m, outline, ends, tan, z0, roof.gablet ?? DEFAULT_GABLET)
  else built = skeletonRoof(m, outline, upright, tan, z0)
  if (typeof built === 'string') return failed(outline, built)
  m.under(
    simple.pts,
    outline,
    built.corners,
    outline.map(() => z0),
    edge,
  )
  // Dormers on the sloping faces: each adds its own roof and covers a little of the main one.
  let area = built.area
  const lines = [...built.lines]
  const issues: string[] = []
  ;(roof.dormers ?? []).forEach((d, k) => {
    const i = keptEdge(simple.edges, d.edge)
    const r = walls[i] ? 'That side meets the wall of the storey above: put it on a sloping side.' : ends[i] ? 'It’s on a gable end: put it on a sloping side.' : addDormer(m, d, simple.pts, i, built.faces[i], tan, z0 + (sides[i] === 'eaves' ? Math.max(0, roof.overhang) : 0) * tan)
    if (typeof r === 'string') issues.push(`Dormer ${k + 1} is left out. ${r}`)
    else {
      area += r.area
      lines.push(...r.lines)
    }
  })
  return { outline, lines, mesh: m, height: built.top, area, error: null, ...(issues.length ? { issues } : {}) }
}

/** The kept edge (of simplifyRing's) that the plan's edge `e` became part of. */
function keptEdge(edges: number[], e: number): number {
  let k = edges.length - 1
  for (let j = 0; j < edges.length; j++) if (edges[j] <= e) k = j
  return k
}

interface SkeletonRoof {
  /** Mesh ids of the outline's corners, at the eaves, for the underside to join. */
  corners: number[]
  area: number
  lines: [Vec2, Vec2][]
  top: number
  /** Each outline edge's sloping face as plan polygons (none for a gable end), for dormers to stand in. */
  faces: Vec2[][][]
}

/** A hip or gable roof on `poly` (counter-clockwise), its eaves at height z0; `ends` are upright gable ends. */
function skeletonRoof(m: MeshBuilder, poly: Vec2[], ends: boolean[], tan: number, z0: number, corners?: number[]): SkeletonRoof | string {
  const n = poly.length
  const speeds = ends.map(g => (g ? 0 : 1 / tan))
  let sk
  try {
    sk = straightSkeleton(poly, speeds)
  } catch (e) {
    return (e as Error).message
  }
  const ids = sk.nodes.map((nd, k) => (corners && k < n ? corners[k] : m.add(nd.p[0], nd.p[1], z0 + nd.t)))
  let area = 0
  const faces: Vec2[][][] = poly.map(() => [])
  sk.faces.forEach((face, i) => {
    const p = poly[i]
    const d = unit(sub(poly[(i + 1) % n], p))
    const inward: Vec2 = [-d[1], d[0]]
    const out: [number, number, number] = [-inward[0], -inward[1], speeds[i]]
    const flat = face.map(k => [dot(sub(sk.nodes[k].p, p), d), sk.nodes[k].t] as Vec2)
    m.polygon(
      face.map(k => ids[k]),
      flat,
      out,
    )
    if (speeds[i] > 0) {
      const plan = face.map(k => sk.nodes[k].p)
      area += Math.abs(signedArea(plan)) / Math.cos(Math.atan(tan))
      faces[i].push(plan)
    }
  })

  // Lines worth drawing: skip ones on a gable end, or between two faces in one plane.
  const facesOf = (a: number, b: number) => sk.faces.flatMap((f, i) => (f.includes(a) && f.includes(b) ? [i] : []))
  const lines: [Vec2, Vec2][] = []
  for (const [a, b] of sk.arcs) {
    const fs = facesOf(a, b)
    if (fs.some(i => ends[i])) continue
    if (fs.length === 2) {
      const [i, j] = fs
      const di = unit(sub(poly[(i + 1) % n], poly[i]))
      const dj = unit(sub(poly[(j + 1) % n], poly[j]))
      const inPlane = dot(di, dj) > 0.9999 && Math.abs(cross(di, sub(poly[j], poly[i]))) < 1e-6
      if (inPlane) continue
    }
    lines.push([sk.nodes[a].p, sk.nodes[b].p])
  }
  return { corners: ids.slice(0, n), area, lines, top: z0 + Math.max(...sk.nodes.map(nd => nd.t)), faces }
}

/** How tall a Dutch gable's gablet is when the roof doesn't say (m). */
export const DEFAULT_GABLET = 0.8
/** The smallest and largest gablet the panel takes (m). */
export const MIN_GABLET = 0.2
export const MAX_GABLET = 3

/**
 * A Dutch gable: a hip roof up to a little below where its hips would first meet, and on top of
 * that a gable roof whose chosen ends stand upright as small gables (gablets) `gablet` m tall.
 * Its long faces run on in one plane, so seen from above it covers just what the hip roof would.
 * A gablet as tall as the roof is a plain gable roof.
 */
function dutchRoof(m: MeshBuilder, outline: Vec2[], ends: boolean[], tan: number, z0: number, gablet: number): SkeletonRoof | string {
  const n = outline.length
  let hip
  try {
    hip = straightSkeleton(outline, outline.map(() => 1 / tan))
  } catch (e) {
    return (e as Error).message
  }
  // Where the hips first meet: below that, the hip roof is a plain ring round the outline.
  const first = Math.min(...hip.nodes.slice(n).map(nd => nd.t))
  const cut = first - Math.max(MIN_GABLET, gablet)
  if (!(cut > 1e-3)) return skeletonRoof(m, outline, ends, tan, z0)
  const inner = growRing(outline, -cut / tan)
  const upper = skeletonRoof(m, inner, ends, tan, z0 + cut)
  if (typeof upper === 'string') return upper
  const corners = outline.map(p => m.add(p[0], p[1], z0))
  const cos = Math.cos(Math.atan(tan))
  let area = upper.area
  const lines: [Vec2, Vec2][] = [...upper.lines]
  const faces = upper.faces.map(f => [...f])
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    const p = outline[i]
    const d = unit(sub(outline[j], p))
    const inward: Vec2 = [-d[1], d[0]]
    const quad = [outline[i], outline[j], inner[j], inner[i]]
    const ids = [corners[i], corners[j], upper.corners[j], upper.corners[i]]
    m.polygon(
      ids,
      quad.map((q, k) => [dot(sub(q, p), d), k < 2 ? 0 : cut] as Vec2),
      [-inward[0], -inward[1], 1 / tan],
    )
    area += Math.abs(signedArea(quad)) / cos
    faces[i].push(quad)
    // The hips up to the cut, and the foot of each gablet.
    lines.push([outline[i], inner[i]])
    if (ends[i]) lines.push([inner[i], inner[j]])
  }
  return { corners, area, lines, top: upper.top, faces }
}

/** How far a dormer's front wall stands in from the wall line (m), and how tall it is above the roof there (m), unless the dormer sets its own. */
export const DORMER_SETBACK = 0.6
export const DORMER_FRONT = 1.2

type P3 = [number, number, number]

/**
 * A dormer on the face of wall-line edge `i` (`wall` is the roof's eaves line, `faces` that
 * face's plan polygons), as a closed solid standing on the face, whose height at the wall line
 * is `zWall`. Returns the roof area it adds (its own roof less the main roof it covers) and its
 * lines for the plan, or why it doesn't fit.
 */
function addDormer(m: MeshBuilder, dm: Dormer, wall: Vec2[], i: number, faces: Vec2[][], tan: number, zWall: number): { area: number; lines: [Vec2, Vec2][] } | string {
  const A = wall[i]
  const B = wall[(i + 1) % wall.length]
  const L = Math.hypot(B[0] - A[0], B[1] - A[1])
  const d = unit(sub(B, A))
  const nrm: Vec2 = [-d[1], d[0]]
  const at = (u: number, v: number): Vec2 => [A[0] + d[0] * u + nrm[0] * v, A[1] + d[1] * u + nrm[1] * v]
  const main = (v: number) => zWall + v * tan
  const half = Math.max(0.1, dm.width) / 2
  const uc = Math.min(1, Math.max(0, dm.at)) * L
  const [u1, u2] = [uc - half, uc + half]
  const s = Math.max(0, dm.setback ?? DORMER_SETBACK)
  const h = Math.max(0.1, dm.front ?? DORMER_FRONT)
  const td = pitchTan(dm.pitch)
  const zf = main(s)
  const zt = zf + h
  const P = (u: number, v: number, z: number): P3 => [...at(u, v), z]
  let pts: P3[]
  let solids: { f: number[]; out: P3 }[]
  let foot: Vec2[]
  let own: number
  let lines: [Vec2, Vec2][]
  const up: P3 = [-nrm[0] * tan, -nrm[1] * tan, 1]
  if (dm.type === 'shed') {
    if (td >= tan - 1e-3) return 'A shed dormer’s pitch must be lower than the roof’s.'
    const vb = s + h / (tan - td)
    const zb = zt + (vb - s) * td
    // 0 F1, 1 F2, 2 T1, 3 T2, 4 B1, 5 B2
    pts = [P(u1, s, zf), P(u2, s, zf), P(u1, s, zt), P(u2, s, zt), P(u1, vb, zb), P(u2, vb, zb)]
    solids = [
      { f: [0, 1, 3, 2], out: [-nrm[0], -nrm[1], 0] },
      { f: [0, 2, 4], out: [-d[0], -d[1], 0] },
      { f: [1, 5, 3], out: [d[0], d[1], 0] },
      { f: [2, 3, 5, 4], out: [-nrm[0] * td, -nrm[1] * td, 1] },
      { f: [0, 4, 5, 1], out: [-up[0], -up[1], -up[2]] },
    ]
    foot = [at(u1, s), at(u2, s), at(u2, vb), at(u1, vb)]
    own = (2 * half * (vb - s)) / Math.cos(Math.atan(td))
    lines = foot.map((p, k) => [p, foot[(k + 1) % 4]] as [Vec2, Vec2])
  } else {
    const zr = zt + half * td
    const ve = s + h / tan
    const vr = s + (zr - zf) / tan
    // 0 F1, 1 F2, 2 T1, 3 T2, 4 R, 5 E1, 6 E2, 7 Rb
    pts = [P(u1, s, zf), P(u2, s, zf), P(u1, s, zt), P(u2, s, zt), P(uc, s, zr), P(u1, ve, zt), P(u2, ve, zt), P(uc, vr, zr)]
    solids = [
      { f: [0, 1, 3, 4, 2], out: [-nrm[0], -nrm[1], 0] },
      { f: [0, 2, 5], out: [-d[0], -d[1], 0] },
      { f: [1, 6, 3], out: [d[0], d[1], 0] },
      { f: [2, 4, 7, 5], out: [-d[0] * td, -d[1] * td, 1] },
      { f: [3, 6, 7, 4], out: [d[0] * td, d[1] * td, 1] },
      { f: [0, 5, 7, 6, 1], out: [-up[0], -up[1], -up[2]] },
    ]
    foot = [at(u1, s), at(u2, s), at(u2, ve), at(uc, vr), at(u1, ve)]
    const side = Math.abs(signedArea([at(u1, s), at(uc, s), at(uc, vr), at(u1, ve)]))
    own = (2 * side) / Math.cos(Math.atan(td))
    const ridge: [Vec2, Vec2] = [at(uc, s), at(uc, vr)]
    lines = [...foot.map((p, k) => [p, foot[(k + 1) % foot.length]] as [Vec2, Vec2]), ridge]
  }
  // It stands wholly on its face: every corner of its footprint (a hair inside) on that face.
  const c = foot.reduce((t, p) => [t[0] + p[0] / foot.length, t[1] + p[1] / foot.length], [0, 0] as Vec2)
  const inside = foot.every(p => {
    const q: Vec2 = [p[0] + (c[0] - p[0]) * 0.01, p[1] + (c[1] - p[1]) * 0.01]
    return faces.some(f => pointInPolygon(q[0], q[1], f))
  })
  if (!inside) return 'It doesn’t fit on its side of the roof: make it narrower or its pitch lower, or move it along. A steeper roof has more room for one.'
  const ids = pts.map(p => m.add(p[0], p[1], p[2]))
  for (const { f, out } of solids) m.polygon3(f.map(k => ids[k]), f.map(k => pts[k]), out)
  const covered = Math.abs(signedArea(foot)) / Math.cos(Math.atan(tan))
  return { area: own - covered, lines }
}
