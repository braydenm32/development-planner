// Roof the house in one go (U16), and Roof this building: every level gets a roof over the part of
// it that has no other level built over it, at its own ceiling. A two-storey house with a smaller
// upper floor gets the main roof over the upper floor and a lower roof over the part of the ground
// floor that sticks out, rising to the upper floor's wall and stopping there (a hip, skillion or
// whatever New roofs says, with no overhang against the wall). A level wholly under another gets
// none, and a plain two-storey box gets the one roof it always did. Run again, it replaces the
// roofs it made before and keeps the ones drawn by hand.

import { centroidOf, pointInPolygon, signedArea, type Vec2 } from '../lib/geom'
import { inAny, meanWidth, regionRings, snapRings } from '../lib/regions'
import { planarFaces, roomShape } from './geometry'
import { floorRL, houseWalls, levelById, newId, sortedLevels, type Plan, type Roof, type RoofSide } from './model'
import { defaultGables, levelOutlines, roofGeometry, simplifyRing } from './roof'
import { roofFollowsWalls, sameRing } from './roofFollow'
import { ceilingRL, levelsSharingCeiling, roofEavesRL, wallsUnderRoofline } from './roofline'
import type { RoofDefaults } from './store'

/** How far (m) an upper floor can be drawn off the walls below and still count as standing on them. */
const SNAP = 0.05
/** Narrower than this (m) on average, a strip is a wall's thickness or a drawing slip, not a part to roof (or a part roofed over). */
const SLIVER = 0.4
/** Smaller than this (m²), a part isn't worth a roof of its own. */
const SMALLEST = 1
/** How far out (m) from a roof's edge to look for what it meets. */
const PROBE = 0.1
/** Levels this much apart (m) are at different heights. */
const STEP = 0.05

/** One roof "Roof this building" would make: part or all of one level's outline. */
export interface RoofPiece {
  /** The level it goes on: the lowest of those whose ceilings line up, as one roof covers them all. */
  level: string
  /** Its wall line, counter-clockwise. */
  pts: Vec2[]
  /** How each edge meets what's beside it (Roof.sides). */
  sides: RoofSide[]
  /** The level's whole outline, so it's named by its level; otherwise it's a lower roof over part of it. */
  whole: boolean
  /** The outline of the building on that level it's part of. */
  from: Vec2[]
  /** RL of the lowest ceiling of the storeys it rises to the wall of: it must stay under that. */
  cap: number
}

const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]]
const ccw = (r: Vec2[]) => (signedArea(r) < 0 ? [...r].reverse() : r)

/** Each level's own outlines (outside faces of its house walls), worked out once per plan. */
const ownCache = new WeakMap<Plan, Map<string, Vec2[][]>>()
function ownOutlines(plan: Plan, level: string): Vec2[][] {
  let m = ownCache.get(plan)
  if (!m) ownCache.set(plan, (m = new Map()))
  let o = m.get(level)
  if (!o) m.set(level, (o = levelOutlines(houseWalls(plan.walls.filter(w => w.level === level)))))
  return o
}

/** The area two outlines share (m²). */
function overlapArea(a: Vec2[], b: Vec2[]): number {
  return regionRings([a, b], p => pointInPolygon(p[0], p[1], a) && pointInPolygon(p[0], p[1], b)).reduce((t, r) => t + signedArea(r), 0)
}

/** A region with holes in it cut into pieces without any: a line through each hole, along its longest side. */
function cutHoles(outer: Vec2[], holes: Vec2[][], inside: (p: Vec2) => boolean, depth = 0): Vec2[][] {
  if (!holes.length || depth > 4) return [outer]
  const h = holes[0]
  const c = centroidOf(h)
  let u: Vec2 = [1, 0]
  let best = 0
  h.forEach((p, i) => {
    const d = sub(h[(i + 1) % h.length], p)
    const l = Math.hypot(d[0], d[1])
    if (l > best) {
      best = l
      u = [d[0] / l, d[1] / l]
    }
  })
  const xs = outer.map(p => p[0])
  const ys = outer.map(p => p[1])
  const L = 2 * Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) + 1
  const cut: [Vec2, Vec2] = [
    [c[0] - u[0] * L, c[1] - u[1] * L],
    [c[0] + u[0] * L, c[1] + u[1] * L],
  ]
  const side = (p: Vec2) => (p[0] - c[0]) * -u[1] + (p[1] - c[1]) * u[0]
  return [1, -1].flatMap(sg => {
    const half = (p: Vec2) => inside(p) && sg * side(p) > 0
    const rings = regionRings([outer, ...holes], half, [cut])
    const outs = rings.filter(r => signedArea(r) > 0)
    const hs = rings.filter(r => signedArea(r) < 0)
    return outs.flatMap(o =>
      cutHoles(
        o,
        hs.filter(x => pointInPolygon(x[0][0], x[0][1], o)),
        half,
        depth + 1,
      ),
    )
  })
}

const piecesCache = new WeakMap<Plan, RoofPiece[]>()

/**
 * Every roof Roof this building makes for the whole house: for each level (or levels whose
 * ceilings line up), the part of each of its buildings with rooms in it that no level above
 * covers, and how each edge of it meets what's beside it. Worked out once per plan.
 */
export function houseRoofPieces(plan: Plan): RoofPiece[] {
  let hit = piecesCache.get(plan)
  if (!hit) piecesCache.set(plan, (hit = findPieces(plan)))
  return hit
}

function findPieces(plan: Plan): RoofPiece[] {
  const out: RoofPiece[] = []
  const seen = new Set<string>()
  for (const level of sortedLevels(plan)) {
    if (seen.has(level.id)) continue
    const group = new Set(levelsSharingCeiling(plan, level.id).map(l => l.id))
    for (const id of group) seen.add(id)
    const rep = level.id
    const floor = floorRL(plan, rep)
    const eaves = ceilingRL(plan, rep)
    const others = plan.levels.filter(l => !group.has(l.id))
    // Levels built over this one, and levels beside it whose walls stand where its eaves are.
    const over = others.filter(l => floorRL(plan, l.id) > floor + STEP && ceilingRL(plan, l.id) > eaves + STEP)
    const beside = others.filter(l => floorRL(plan, l.id) < eaves - STEP && ceilingRL(plan, l.id) > eaves + STEP)
    // A building with rooms in it, on this level or one under it (a storey added over a roofed one may have none yet).
    const rooms = plan.rooms.filter(r => group.has(r.level) || floorRL(plan, r.level) < floor)
    for (const from of levelOutlines(wallsUnderRoofline(plan, rep))) {
      if (!rooms.some(r => pointInPolygon(r.at[0], r.at[1], from))) continue
      const above = over.flatMap(l => snapRings(ownOutlines(plan, l.id), [from], SNAP).map(ring => ({ ring: ccw(ring), ceiling: ceilingRL(plan, l.id) })))
      const aboveRings = above.map(a => a.ring)
      // What's covered, less any strip a wall's width or so (two levels sharing the wall between them).
      const covered = aboveRings.length
        ? regionRings([from, ...aboveRings], p => pointInPolygon(p[0], p[1], from) && inAny(aboveRings, p)).filter(r => signedArea(r) > 0 && meanWidth(r) >= SLIVER && signedArea(r) >= SMALLEST)
        : []
      let parts: Vec2[][]
      if (!covered.length) parts = [from]
      else {
        const open = (p: Vec2) => pointInPolygon(p[0], p[1], from) && !inAny(covered, p)
        const rings = regionRings([from, ...covered], open)
        const holes = rings.filter(r => signedArea(r) < 0)
        parts = rings.filter(r => signedArea(r) > 0).flatMap(o => cutHoles(o, holes.filter(h => pointInPolygon(h[0][0], h[0][1], o)), open))
      }
      const besideRings = beside.flatMap(l => ownOutlines(plan, l.id))
      for (const raw of parts) {
        const pts = simplifyRing(ccw(raw)).pts
        if (pts.length < 3 || signedArea(pts) < SMALLEST || meanWidth(pts) < SLIVER) continue
        let cap = Infinity
        const sides = pts.map((p, i): RoofSide => {
          const q = pts[(i + 1) % pts.length]
          const d = sub(q, p)
          const len = Math.hypot(d[0], d[1]) || 1
          const probes = [0.25, 0.5, 0.75].map((t): Vec2 => [p[0] + d[0] * t + (d[1] / len) * PROBE, p[1] + d[1] * t - (d[0] / len) * PROBE])
          // Just outside it is more of this level: the storey over it stands there (or it's where a ring was cut in two).
          if (probes.filter(x => pointInPolygon(x[0], x[1], from)).length >= 2) {
            for (const a of above) if (probes.some(x => pointInPolygon(x[0], x[1], a.ring))) cap = Math.min(cap, a.ceiling)
            return 'wall'
          }
          return probes.some(x => inAny(besideRings, x)) ? 'gutter' : 'eaves'
        })
        out.push({ level: rep, pts, sides, whole: raw === from, from, cap })
      }
    }
  }
  return out
}

/** "Double garage and Entry": the rooms a part of a level covers most of, biggest share first. */
function roomsUnder(plan: Plan, levels: Set<string>, pts: Vec2[]): string[] {
  const area = signedArea(pts)
  const shares: { name: string; a: number }[] = []
  for (const id of levels) {
    const faces = planarFaces(houseWalls(plan.walls.filter(w => w.level === id)))
    for (const room of plan.rooms.filter(r => r.level === id)) {
      const shape = roomShape(room, faces)
      if (!shape) continue
      const a = overlapArea(pts, ccw(shape.inner))
      if (a >= area * 0.15) shares.push({ name: room.name.trim() || 'Room', a })
    }
  }
  return [...new Set(shares.sort((x, y) => y.a - x.a).map(s => s.name))]
}

/** What a lower roof over part of a level is called. */
export function lowerRoofName(plan: Plan, piece: Pick<RoofPiece, 'level' | 'pts'>): string {
  const levels = new Set(levelsSharingCeiling(plan, piece.level).map(l => l.id))
  const names = roomsUnder(plan, levels, piece.pts)
  // Not andList: three or more rooms read "A, B and more".
  const what =
    names.length === 0
      ? (levelById(plan, piece.level)?.name ?? 'the house')
      : names.length === 1
        ? names[0]
        : names.length === 2
          ? `${names[0]} and ${names[1]}`
          : `${names[0]}, ${names[1]} and more`
  return `Lower roof over ${what}`
}

/** Whether a roof is one Roof this building made (or would make: a roof following its walls), so running it again may replace it. */
export const madeByRoofTool = (plan: Plan, roof: Roof) => !!roof.auto || roofFollowsWalls(plan, roof)

/** A roof for a piece, with the New roofs settings. */
function pieceRoof(plan: Plan, piece: RoofPiece, d: RoofDefaults): Roof {
  const { pts, sides } = piece
  const n = pts.length
  const len = pts.map((p, i) => Math.hypot(pts[(i + 1) % n][0] - p[0], pts[(i + 1) % n][1] - p[1]))
  const open = sides.map(s => s === 'eaves')
  const meets = sides.some(s => s !== 'eaves')
  // The low side: the open edge across from the wall it rises to (the longest such), else the longest open edge, else the longest.
  const dir = (i: number): Vec2 => [(pts[(i + 1) % n][0] - pts[i][0]) / (len[i] || 1), (pts[(i + 1) % n][1] - pts[i][1]) / (len[i] || 1)]
  const facing = (i: number) => sides.some((s, j) => s === 'wall' && dir(i)[0] * dir(j)[0] + dir(i)[1] * dir(j)[1] < -0.99)
  const pick = (ok: (i: number) => boolean) => len.reduce((best, l, i) => (ok(i) && (best < 0 || l > len[best]) ? i : best), -1)
  const lowEdge = meets ? [pick(i => open[i] && facing(i)), pick(i => open[i]), pick(() => true)].find(i => i >= 0)! : len.indexOf(Math.max(...len))
  const gables = defaultGables(pts).map((g, i) => g && open[i])
  return {
    id: newId('roof'),
    level: piece.level,
    pts: pts.map(p => [p[0], p[1]] as Vec2),
    type: d.type,
    pitch: d.pitch,
    overhang: d.overhang,
    gables,
    lowEdge,
    plateLift: 0,
    auto: true,
    ...(meets ? { sides } : {}),
    ...(d.type === 'flat' && d.fall ? { fall: d.fall } : {}),
    ...(piece.whole ? {} : { name: lowerRoofName(plan, piece) }),
  }
}

/**
 * A roof that rises to the wall of a storey above must stay under that storey's ceiling (a deep
 * lean-to would climb past it): one that doesn't slopes up away from the wall instead, and one that
 * won't build that way either gets a hip.
 */
function fitPieceRoof(plan: Plan, piece: RoofPiece, roof: Roof, keepType = false): Roof {
  const tooTall = (r: Roof) => {
    const g = roofGeometry(r)
    // A shape the roof can't close up over (walls on several sides in a row) counts as too tall.
    return !!g.error || !closed(g.mesh.tris) || roofEavesRL(plan, r) + g.height > piece.cap - 0.1
  }
  if (!roof.sides?.includes('wall') || !tooTall(roof)) return roof
  const sloped: Roof = { ...roof, sides: roof.sides.map(s => (s === 'wall' ? 'gutter' : s)) }
  if (keepType || (!roofGeometry(sloped).error && (sloped.type !== 'skillion' || !tooTall(sloped)))) return sloped
  const hip: Roof = { ...sloped, type: 'hip' }
  return roofGeometry(hip).error ? sloped : hip
}

/** Whether every edge of a mesh is shared by exactly two of its triangles, one each way: a closed solid. */
function closed(tris: number[]): boolean {
  const seen = new Map<string, number>()
  for (let t = 0; t < tris.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const key = `${tris[t + k]},${tris[t + ((k + 1) % 3)]}`
      seen.set(key, (seen.get(key) ?? 0) + 1)
    }
  for (const [key, n] of seen) {
    const [a, b] = key.split(',')
    if (n !== 1 || seen.get(`${b},${a}`) !== 1) return false
  }
  return true
}

/** A point inside a ring (its middle, or failing that one just inside its first edge). */
function pointIn(ring: Vec2[]): Vec2 {
  const c = centroidOf(ring)
  if (pointInPolygon(c[0], c[1], ring)) return c
  const r = ccw(ring)
  const [a, b] = [r[0], r[1]]
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
  return [(a[0] + b[0]) / 2 - ((b[1] - a[1]) / l) * 0.01, (a[1] + b[1]) / 2 + ((b[0] - a[0]) / l) * 0.01]
}

/** How far round `b` starts from `a`: a[i] is b[i + k]. -1 when they aren't the same ring. */
function ringOffset(a: Vec2[], b: Vec2[]): number {
  const n = a.length
  if (n !== b.length) return -1
  const near = (p: Vec2, q: Vec2) => Math.abs(p[0] - q[0]) <= 1e-3 && Math.abs(p[1] - q[1]) <= 1e-3
  for (let k = 0; k < n; k++) if (a.every((p, i) => near(p, b[(i + k) % n]))) return k
  return -1
}

/** How much of a ring another one covers, from 0 to 1. */
const coverShare = (ring: Vec2[], by: Vec2[]) => overlapArea(ccw(ring), ccw(by)) / (Math.abs(signedArea(ring)) || 1)

/**
 * The plan with the house roofed (or with `near`, just the building clicked, on every level it has):
 * the roofs it made before are replaced, and those drawn by hand kept (a part one of them already
 * covers gets no second roof). A roof already just as it would be made is left as it is, with its
 * type and pitch. The same plan when there's nothing to change.
 */
export function roofTheHouse(plan: Plan, d: RoofDefaults, near?: { level: string; at: Vec2 }): Plan {
  let pieces = houseRoofPieces(plan)
  let scope: Vec2[][] | null = null
  if (near) {
    const here = levelOutlines(wallsUnderRoofline(plan, near.level)).find(o => pointInPolygon(near.at[0], near.at[1], o))
    if (!here) return plan
    const froms = [...new Set(pieces.map(p => p.from))].filter(f => overlapArea(ccw(f), ccw(here)) > 0.01)
    pieces = pieces.filter(p => froms.includes(p.from))
    scope = [here, ...froms]
  }
  const inScope = (r: Roof) => !scope || (r.pts.length >= 3 && inAny(scope, pointIn(r.pts)))
  const sameGroup = (a: string, b: string) => a === b || levelsSharingCeiling(plan, a).some(l => l.id === b)
  const mine = (r: Roof) => madeByRoofTool(plan, r)
  const kept = new Set<string>()
  const changed = new Map<string, Roof>()
  const added: Roof[] = []
  for (const piece of pieces) {
    const same = plan.roofs.find(r => !kept.has(r.id) && sameGroup(r.level, piece.level) && sameRing(r.pts, piece.pts))
    if (same) {
      kept.add(same.id)
      if (!mine(same)) continue
      // Its type, pitch and overhang stay; how it meets the walls beside it and its name are brought up to date.
      const k = ringOffset(same.pts, piece.pts)
      let next: Roof = { ...same, auto: true }
      const sides = k >= 0 ? same.pts.map((_, i) => piece.sides[(i + k) % same.pts.length]) : []
      if (sides.some(sd => sd !== 'eaves')) next.sides = sides
      else delete next.sides
      next = fitPieceRoof(plan, piece, next, true)
      if (piece.whole) delete next.name
      else next.name = lowerRoofName(plan, piece)
      // Marking it as made by this alone isn't a change worth a step.
      if (JSON.stringify({ ...next, auto: same.auto }) !== JSON.stringify(same)) changed.set(same.id, next)
      continue
    }
    // Roofs drawn by hand already over most of it: those are its roof.
    if (plan.roofs.filter(r => !mine(r) && sameGroup(r.level, piece.level)).reduce((t, r) => t + coverShare(piece.pts, r.pts), 0) > 0.5) continue
    added.push(fitPieceRoof(plan, piece, pieceRoof(plan, piece, d)))
  }
  const gone = plan.roofs.filter(r => !kept.has(r.id) && mine(r) && inScope(r)).map(r => r.id)
  if (!added.length && !changed.size && !gone.length) return plan
  return {
    ...plan,
    roofs: [...plan.roofs.filter(r => !gone.includes(r.id)).map(r => changed.get(r.id) ?? r), ...added],
  }
}

/** A roof with its corners moved by hand: it's the person's own now, so running Roof this building again keeps it. */
export function reshapedByHand(roof: Roof, pts: Vec2[]): Roof {
  const out: Roof = { ...roof, pts }
  delete out.auto
  return out
}
