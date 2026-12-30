// What the finishes need from the house's 3D surfaces: UVs in real metres laid on each face, so
// brick courses run level and roof ribs run down the slope at their true size, and the outside
// walls' faces sorted into the outside and the inside, so each side can have its own finish.
// Both run once when the house's 3D is built, never per frame.

import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { pointInPolygon, type Vec2 } from '../lib/geom'
import { planarFaces, roomShape, type Face } from '../plan/geometry'
import { floorRL, houseWalls, toSite, type Plan } from '../plan/model'
import { wallTopRL } from '../plan/roofline'
import { floorZoneOf, resolveFinishes, type FloorFinish } from './model'

const UP = new THREE.Vector3(0, 1, 0)

/**
 * Give a non-indexed geometry UVs in metres: on each face, u runs level along it and v runs up its
 * slope (or, on a level face, east and north). Returns the same geometry, for chaining.
 */
export function metreUVs<G extends THREE.BufferGeometry | null>(g: G): G {
  if (!g || g.index) return g
  const pos = g.getAttribute('position')
  const uv = new Float32Array(pos.count * 2)
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  const n = new THREE.Vector3()
  const across = new THREE.Vector3()
  const along = new THREE.Vector3()
  const p = new THREE.Vector3()
  for (let i = 0; i + 2 < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i)
    b.fromBufferAttribute(pos, i + 1)
    c.fromBufferAttribute(pos, i + 2)
    n.subVectors(c, b).cross(p.subVectors(a, b)).normalize()
    const level = Math.abs(n.y) > 0.999 || n.lengthSq() < 0.5
    if (!level) {
      across.crossVectors(UP, n).normalize()
      along.crossVectors(n, across).normalize()
      if (along.y < 0) along.negate()
    }
    for (let k = 0; k < 3; k++) {
      p.fromBufferAttribute(pos, i + k)
      uv[(i + k) * 2] = level ? p.x : p.dot(across)
      uv[(i + k) * 2 + 1] = level ? -p.z : p.dot(along)
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return g
}

/** A level's rooms in the scene (each ring in x and -z), and the heights they're inside between. */
interface RoomLevel {
  y0: number
  y1: number
  rooms: Vec2[][]
}

/** Says whether a point in the scene is inside a room of the house (scene x, y, z), and keeps the rooms it was made from. */
export type InsideTest = ((x: number, y: number, z: number) => boolean) & { levels?: RoomLevel[] }

/** The rooms of each level, in the scene, with the heights their walls stand between. */
export function insideTest(plan: Plan, origin: Vec2, refZ: number): InsideTest {
  const levels = plan.levels.map((l): RoomLevel => {
    const walls = houseWalls(plan.walls.filter(w => w.level === l.id))
    const floor = floorRL(plan, l.id) - refZ
    const top = Math.max(floor + l.height, ...walls.map(w => wallTopRL(plan, w) - refZ))
    const rooms = planarFaces(walls)
      .filter((f: Face) => f.area > 0)
      .map(f => f.pts.map(q => toSite(q, plan.placement, origin)))
    return { y0: floor - 0.05, y1: top + 0.05, rooms }
  })
  const test = (x: number, y: number, z: number) => levels.some(l => y >= l.y0 && y <= l.y1 && l.rooms.some(r => pointInPolygon(x, -z, r)))
  return Object.assign(test, { levels })
}

/** How far in front of a face its side is looked up (m). */
const IN_FRONT = 0.04
/** A cut this close to a triangle's edge (m) isn't worth making. */
const NO_CUT = 1e-3

/** A corner of a piece of a triangle: how far along the face, how high, and its share of each of the triangle's corners. */
interface Corner {
  s: number
  y: number
  w: [number, number, number]
}

/** Cut convex pieces in two where `key` passes each of `at`. */
function cutAt(pieces: Corner[][], key: 's' | 'y', at: number[]): Corner[][] {
  for (const v of at) {
    pieces = pieces.flatMap(pts => {
      const lo: Corner[] = []
      const hi: Corner[] = []
      pts.forEach((p, i) => {
        const q = pts[(i + 1) % pts.length]
        if (p[key] <= v) lo.push(p)
        if (p[key] >= v) hi.push(p)
        if ((p[key] < v && q[key] > v) || (p[key] > v && q[key] < v)) {
          const t = (v - p[key]) / (q[key] - p[key])
          const mix = (a: number, b: number) => a + (b - a) * t
          const c: Corner = { s: mix(p.s, q.s), y: mix(p.y, q.y), w: [mix(p.w[0], q.w[0]), mix(p.w[1], q.w[1]), mix(p.w[2], q.w[2])] }
          lo.push(c)
          hi.push(c)
        }
      })
      return [lo, hi].filter(x => x.length >= 3)
    })
  }
  return pieces
}

/**
 * Sort a non-indexed geometry's faces into two groups for a pair of materials: group 0 faces the
 * outside, group 1 faces into a room. A face looks into a room when a point just in front of it
 * is inside one; tops and ends count as outside unless they do. A face that is outside for part of
 * its length or height and against a room for the rest (a wall running past another level's rooms,
 * or the reveal of an opening) is cut where that changes, so no triangle is drawn in the wrong one.
 */
export function splitInsideFaces<G extends THREE.BufferGeometry | null>(g: G, inside: InsideTest): G {
  if (!g || g.index) return g
  const names = Object.keys(g.attributes)
  const pos = g.getAttribute('position')
  const tris = pos.count / 3
  /** Triangles to draw: the one they come from, and each corner's share of its corners (null: the whole of it). */
  type Tri = { from: number; w: Corner['w'][] | null }
  const out: Tri[] = []
  const inn: Tri[] = []
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const n = new THREE.Vector3()
  const t = new THREE.Vector3()
  const along = new THREE.Vector3()
  for (let i = 0; i < tris; i++) {
    v.forEach((p, k) => p.fromBufferAttribute(pos, i * 3 + k))
    const [a, b, c] = v
    n.subVectors(c, b).cross(t.subVectors(a, b)).normalize()
    if (!(Math.abs(n.y) < 0.5)) {
      out.push({ from: i, w: null })
      continue
    }
    along.crossVectors(UP, n).normalize()
    const whole: Corner[] = v.map((p, k) => ({ s: p.dot(along), y: p.y, w: [k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0] }))
    const s0 = Math.min(...whole.map(p => p.s))
    const s1 = Math.max(...whole.map(p => p.s))
    const y0 = Math.min(...whole.map(p => p.y))
    const y1 = Math.max(...whole.map(p => p.y))
    // Where a room starts or ends, up the face and along the line just in front of it.
    const ys: number[] = []
    const ss: number[] = []
    const fx = a.x + n.x * IN_FRONT
    const fz = a.z + n.z * IN_FRONT
    for (const l of inside.levels ?? []) {
      if (l.y0 >= y1 || l.y1 <= y0) continue
      for (const y of [l.y0, l.y1]) if (y > y0 + NO_CUT && y < y1 - NO_CUT) ys.push(y)
      for (const ring of l.rooms)
        ring.forEach((p, k) => {
          const q = ring[(k + 1) % ring.length]
          const dp = (p[0] - fx) * n.x + (-p[1] - fz) * n.z
          const dq = (q[0] - fx) * n.x + (-q[1] - fz) * n.z
          if (dp > 0 === dq > 0) return
          const m = dp / (dp - dq)
          const s = (p[0] + (q[0] - p[0]) * m) * along.x - (p[1] + (q[1] - p[1]) * m) * along.z
          if (s > s0 + NO_CUT && s < s1 - NO_CUT) ss.push(s)
        })
    }
    const pieces = cutAt(cutAt([whole], 'y', ys), 's', ss)
    const isIn = pieces.map(pts => {
      const share = [0, 1, 2].map(k => pts.reduce((sum, p) => sum + p.w[k], 0) / pts.length)
      t.set(0, 0, 0)
      v.forEach((p, k) => t.addScaledVector(p, share[k]))
      t.addScaledVector(n, IN_FRONT)
      return inside(t.x, t.y, t.z)
    })
    if (isIn.every(x => x === isIn[0])) (isIn[0] ? inn : out).push({ from: i, w: null })
    else
      pieces.forEach((pts, k) => {
        for (let j = 1; j + 1 < pts.length; j++) (isIn[k] ? inn : out).push({ from: i, w: [pts[0].w, pts[j].w, pts[j + 1].w] })
      })
  }
  const order = [...out, ...inn]
  for (const name of names) {
    const attr = g.getAttribute(name) as THREE.BufferAttribute
    const size = attr.itemSize
    const src = attr.array as Float32Array
    const dst = new Float32Array(order.length * 3 * size)
    order.forEach(({ from, w }, k) => {
      const at = from * 3 * size
      if (!w) return dst.set(src.subarray(at, at + 3 * size), k * 3 * size)
      w.forEach((share, j) => {
        for (let e = 0; e < size; e++) dst[(k * 3 + j) * size + e] = share[0] * src[at + e] + share[1] * src[at + size + e] + share[2] * src[at + 2 * size + e]
      })
    })
    g.setAttribute(name, new THREE.BufferAttribute(dst, size, attr.normalized))
  }
  g.clearGroups()
  g.addGroup(0, out.length * 3, 0)
  g.addGroup(out.length * 3, inn.length * 3, 1)
  return g
}

/** The floors' finishes (src/finishes/Floors3D.tsx): each finish in use, with its rooms' floors, inside their walls, as one geometry. */
export function floorGeometries(plan: Plan, origin: Vec2, refZ: number, showLevels: Set<string> | null): Map<FloorFinish, THREE.BufferGeometry> {
  const floors = resolveFinishes(plan.finishes).floors
  const parts = new Map<FloorFinish, THREE.BufferGeometry[]>()
  if (Object.values(floors).every(f => f === 'plain')) return new Map()
  for (const level of plan.levels) {
    if (showLevels && !showLevels.has(level.id)) continue
    const rooms = plan.rooms.filter(r => r.level === level.id && floors[floorZoneOf(r)] !== 'plain')
    if (!rooms.length) continue
    const faces = planarFaces(houseWalls(plan.walls.filter(w => w.level === level.id)))
    const y = floorRL(plan, level.id) - refZ + 0.004
    for (const room of rooms) {
      const shape = roomShape(room, faces)
      if (!shape || shape.inner.length < 3) continue
      const pts = shape.inner.map(p => toSite(p, plan.placement, origin))
      const g = new THREE.ShapeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))))
      g.rotateX(-Math.PI / 2)
      g.translate(0, y, 0)
      const flat = g.toNonIndexed()
      g.dispose()
      flat.deleteAttribute('uv')
      const finish = floors[floorZoneOf(room)]
      parts.set(finish, [...(parts.get(finish) ?? []), flat])
    }
  }
  const out = new Map<FloorFinish, THREE.BufferGeometry>()
  for (const [finish, list] of parts) {
    const m = mergeGeometries(list, false)
    list.forEach(g => g.dispose())
    if (m) out.set(finish, metreUVs(m))
  }
  return out
}
