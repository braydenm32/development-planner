// Landscaping in 3D: paths as a paved ribbon at their own levels, outdoor steps as treads, raised
// beds as an edge round their soil, and fences as panels on posts, stepped or raked with the ground.
// They stand on the ground as shown (the finished ground once there's cut and fill); the 3D ground
// itself isn't reshaped for them, so a path set below the ground shows only where it's above it.

import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Vec2 } from '../lib/geom'
import type { Heightfield } from '../lib/terrain'
import { fenceFacts, lineLength, pathFacts, pointAlong, stepsFacts, type Ground } from './calc'
import { landOf, type LandPiece } from './model'

interface Props {
  plan: { landscape?: LandPiece[] }
  origin: Vec2
  refZ: number
  ground: Heightfield
}

/** Scene point for a site-frame point at an RL: x east, y up, z south. */
const V = (p: Vec2, z: number, refZ: number) => [p[0], z - refZ, -p[1]]

/** A solid between two RLs over a site-frame ring. */
function prism(ring: Vec2[], z0: number, z1: number, refZ: number): THREE.BufferGeometry | null {
  if (ring.length < 3 || z1 - z0 < 1e-4) return null
  const shape = new THREE.Shape(ring.map(p => new THREE.Vector2(p[0], p[1])))
  const g = new THREE.ExtrudeGeometry(shape, { depth: z1 - z0, bevelEnabled: false })
  g.rotateX(-Math.PI / 2)
  g.translate(0, z0 - refZ, 0)
  return g.index ? g.toNonIndexed() : g
}

/** A thin upright panel from a to b, its bottom and top at each end, `t` thick. */
function panel(a: Vec2, b: Vec2, bottom: [number, number], top: [number, number], t: number, refZ: number): THREE.BufferGeometry | null {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1])
  if (len < 1e-4) return null
  const n: Vec2 = [(-(b[1] - a[1]) / len) * (t / 2), ((b[0] - a[0]) / len) * (t / 2)]
  const c = (p: Vec2, s: number): Vec2 => [p[0] + n[0] * s, p[1] + n[1] * s]
  const corners = [
    V(c(a, 1), bottom[0], refZ),
    V(c(b, 1), bottom[1], refZ),
    V(c(b, 1), top[1], refZ),
    V(c(a, 1), top[0], refZ),
    V(c(a, -1), bottom[0], refZ),
    V(c(b, -1), bottom[1], refZ),
    V(c(b, -1), top[1], refZ),
    V(c(a, -1), top[0], refZ),
  ]
  const faces = [
    [0, 1, 2, 3],
    [5, 4, 7, 6],
    [4, 0, 3, 7],
    [1, 5, 6, 2],
    [3, 2, 6, 7],
    [4, 5, 1, 0],
  ]
  const pos: number[] = []
  for (const [p, q, r, s] of faces) for (const k of [p, q, r, p, r, s]) pos.push(...corners[k])
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  return g
}

/** A ribbon `w` wide along a line, its level at each point from `z`. */
function ribbon(pts: Vec2[], w: number, z: (s: number, p: Vec2) => number, refZ: number): THREE.BufferGeometry | null {
  const L = lineLength(pts)
  if (L < 1e-3) return null
  const n = Math.max(1, Math.ceil(L / 0.5))
  const pos: number[] = []
  let prev: { l: number[]; r: number[] } | null = null
  for (let i = 0; i <= n; i++) {
    const s = (L * i) / n
    const p = pointAlong(pts, s)
    const q = pointAlong(pts, Math.min(L, s + 0.05))
    const o = pointAlong(pts, Math.max(0, s - 0.05))
    const d = Math.hypot(q[0] - o[0], q[1] - o[1]) || 1
    const nx = (-(q[1] - o[1]) / d) * (w / 2)
    const ny = ((q[0] - o[0]) / d) * (w / 2)
    const h = z(s, p)
    const cur = { l: V([p[0] + nx, p[1] + ny], h, refZ), r: V([p[0] - nx, p[1] - ny], h, refZ) }
    if (prev) pos.push(...prev.l, ...prev.r, ...cur.r, ...prev.l, ...cur.r, ...cur.l)
    prev = cur
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  return g
}

const merge = (list: THREE.BufferGeometry[]) => {
  if (!list.length) return null
  const m = mergeGeometries(list.map(g => (g.index ? g.toNonIndexed() : g)), false)
  list.forEach(g => g.dispose())
  m?.computeVertexNormals()
  return m
}

const FENCE_COLOURS = { colorbond: '#5d6a63', paling: '#9a7650', pool: '#8fa7b8' } as const

export function Landscape3D({ plan, origin, refZ, ground }: Props) {
  const pieces = landOf(plan)
  const geoms = useMemo(() => {
    const local = (p: Vec2): Vec2 => [p[0] - origin[0], p[1] - origin[1]]
    const g: Ground = p => ground.sample(p[0] - origin[0], p[1] - origin[1])
    const paving: THREE.BufferGeometry[] = []
    const steps: THREE.BufferGeometry[] = []
    const edges: THREE.BufferGeometry[] = []
    const soil: THREE.BufferGeometry[] = []
    const fences = { colorbond: [] as THREE.BufferGeometry[], paling: [] as THREE.BufferGeometry[], pool: [] as THREE.BufferGeometry[] }
    const posts: THREE.BufferGeometry[] = []
    const push = (list: THREE.BufferGeometry[], x: THREE.BufferGeometry | null) => x && list.push(x)
    for (const p of pieces) {
      if (p.kind === 'path') {
        const f = pathFacts(p, g)
        const z0 = f.start
        const dir = p.rises ? 1 : -1
        const lift = 0.03
        const level = p.fall ? (s: number) => z0 + (dir * s) / p.fall! + lift : (_s: number, q: Vec2) => g(q) + lift
        push(paving, ribbon(p.pts.map(local), p.width, (s, q) => level(s, [q[0] + origin[0], q[1] + origin[1]]), refZ))
      } else if (p.kind === 'steps') {
        const f = stepsFacts(p, g)
        if (!f.risers) continue
        const from = f.bottom === 'a' ? p.pts[0] : p.pts[1]
        const to = f.bottom === 'a' ? p.pts[1] : p.pts[0]
        const L = f.length || 1
        const u: Vec2 = [(to[0] - from[0]) / L, (to[1] - from[1]) / L]
        const nrm: Vec2 = [(-u[1] * p.width) / 2, (u[0] * p.width) / 2]
        const at = (s: number): Vec2 => [from[0] + u[0] * s, from[1] + u[1] * s]
        const low = Math.min(...[0, L / 2, L].map(s => g(at(s)))) - 0.15
        f.nosings.forEach((s0, i) => {
          const s1 = i + 1 < f.nosings.length ? f.nosings[i + 1] : L
          const a = at(s0)
          const b = at(Math.max(s1, s0 + 0.05))
          const ring: Vec2[] = [
            [a[0] + nrm[0], a[1] + nrm[1]],
            [b[0] + nrm[0], b[1] + nrm[1]],
            [b[0] - nrm[0], b[1] - nrm[1]],
            [a[0] - nrm[0], a[1] - nrm[1]],
          ].map(q => local(q as Vec2))
          push(steps, prism(ring, low, f.zBottom + (i + 1) * f.riser, refZ))
        })
      } else if (p.kind === 'bed') {
        const ring = p.pts.map(local)
        const gs = p.pts.map(g)
        const mean = gs.reduce((t, z) => t + z, 0) / gs.length
        const low = Math.min(...gs) - 0.05
        if (!p.sunk) {
          const top = mean + p.height
          push(soil, prism(ring, low, top - 0.04, refZ))
          if (p.edge !== 'none')
            p.pts.forEach((a, i) => {
              const b = p.pts[(i + 1) % p.pts.length]
              push(edges, panel(local(a), local(b), [low, low], [top, top], p.edge === 'steel' ? 0.02 : 0.1, refZ))
            })
        } else {
          // Sunk: its soil a little below the ground round it, and its edge at the ground.
          push(soil, prism(ring, low - 0.1, Math.min(...gs) + 0.01, refZ))
          if (p.edge !== 'none')
            p.pts.forEach((a, i) => {
              const b = p.pts[(i + 1) % p.pts.length]
              push(edges, panel(local(a), local(b), [g(a) - 0.1, g(b) - 0.1], [g(a) + 0.03, g(b) + 0.03], 0.06, refZ))
            })
        }
      } else if (p.kind === 'fence') {
        const f = fenceFacts(p, g)
        const t = p.type === 'pool' ? 0.03 : 0.04
        for (const q of f.panels) {
          // A stepped panel stands on the higher end's ground; the gap under its low end is a plinth.
          const bottom: [number, number] = p.raked ? [q.ga, q.gb] : [Math.min(q.ga, q.gb), Math.min(q.ga, q.gb)]
          push(fences[p.type], panel(local(q.a), local(q.b), bottom, [q.ta, q.tb], t, refZ))
        }
        const ends = f.panels.flatMap((q, i) => (i === 0 ? [{ p: q.a, top: q.ta, z: q.ga }, { p: q.b, top: q.tb, z: q.gb }] : [{ p: q.b, top: q.tb, z: q.gb }]))
        for (const e of ends) {
          const c = local(e.p)
          const h = 0.045
          push(posts, prism([[c[0] - h, c[1] - h], [c[0] + h, c[1] - h], [c[0] + h, c[1] + h], [c[0] - h, c[1] + h]], e.z - 0.1, Math.max(e.top, e.z + 0.3) + 0.05, refZ))
        }
      }
    }
    return {
      paving: merge(paving),
      steps: merge(steps),
      edges: merge(edges),
      soil: merge(soil),
      colorbond: merge(fences.colorbond),
      paling: merge(fences.paling),
      pool: merge(fences.pool),
      posts: merge(posts),
    }
  }, [pieces, origin, refZ, ground])
  useEffect(() => () => Object.values(geoms).forEach(g => g?.dispose()), [geoms])
  if (!pieces.length) return null
  return (
    <group name="landscaping">
      {geoms.paving && (
        <mesh name="paths" geometry={geoms.paving} receiveShadow>
          <meshStandardMaterial color="#c9bba2" roughness={0.95} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
        </mesh>
      )}
      {geoms.steps && (
        <mesh name="outdoor steps" geometry={geoms.steps} castShadow receiveShadow>
          <meshStandardMaterial color="#bdb5a6" roughness={0.9} />
        </mesh>
      )}
      {geoms.soil && (
        <mesh name="garden beds" geometry={geoms.soil} receiveShadow>
          <meshStandardMaterial color="#5e4a35" roughness={1} />
        </mesh>
      )}
      {geoms.edges && (
        <mesh name="garden bed edges" geometry={geoms.edges} castShadow receiveShadow>
          <meshStandardMaterial color="#8a6a48" roughness={0.9} />
        </mesh>
      )}
      {(['colorbond', 'paling', 'pool'] as const).map(
        k =>
          geoms[k] && (
            <mesh key={k} name={`fence ${k}`} geometry={geoms[k]!} castShadow receiveShadow>
              <meshStandardMaterial color={FENCE_COLOURS[k]} roughness={k === 'pool' ? 0.4 : 0.8} transparent={k === 'pool'} opacity={k === 'pool' ? 0.55 : 1} side={THREE.DoubleSide} />
            </mesh>
          ),
      )}
      {geoms.posts && (
        <mesh name="fence posts" geometry={geoms.posts} castShadow>
          <meshStandardMaterial color="#4a4f52" roughness={0.8} />
        </mesh>
      )}
    </group>
  )
}
