import { ENGINEER_TEXT } from '../checks/engineer'
import { pointInPolygon, segmentDistance, type Vec2 } from '../lib/geom'
import type { Heightfield } from '../lib/terrain'
import { buildingOutline, planarFaces } from './geometry'
import { levelBuildsAs } from './floorTypes'
import { floorRL, isRetaining, levelById, padLevelOf, sortedLevels, toSite, wallDir, wallLength, type Plan, type Retain, type Wall } from './model'
import { housePadRL, MIN_BENCH, sideRL } from './platforms'
import { seatAlong, wallsOnTop } from './wallOnRetaining'

/** How far a retaining wall stands above the ground it holds back (m). */
export const RETAINING_FREEBOARD = 0.1

/**
 * Walls holding back more than this need an engineer (m): the one figure the checks use too
 * (src/checks/engineer.ts), so the panel, the plan, the strip and the checks agree.
 */
export { ENGINEER_HEIGHT, needsEngineer } from '../checks/engineer'

/** What the amber flag says, as the hc-retaining check does; not legal advice. */
export const engineerNote = (h: number) =>
  `Holds back ${h.toFixed(2)} m. Under the NSW Housing Code a wall holding back over ${ENGINEER_TEXT} needs a professional engineer's certificate. Check with your council or certifier; this isn't legal advice.`

/** A house further than this from a retaining wall isn't next to it (m). */
const HOUSE_REACH = 8

export type Side = 'left' | 'right'
export const otherSide = (s: Side): Side => (s === 'left' ? 'right' : 'left')

export interface RetainingProfile {
  wall: Wall
  length: number
  /** Distance along the wall (m) and the finished ground level just off each face. */
  samples: { s: number; left: number; right: number }[]
  /** Greatest difference in ground level from one side to the other (m). */
  maxHeight: number
  /** Area of exposed face, from the lower ground to the higher (m²). */
  faceArea: number
  /** Lowest and highest RL of the top of the wall. */
  top: [number, number]
  /**
   * The side holding back the higher ground, looking from the wall's start to its end; null when level.
   * A wall told which side it holds keeps that side.
   */
  high: Side | null
}

/**
 * RL of the top of the wall where the ground either side is `x`: its own top, or the higher ground
 * plus the freeboard. A top set below the earth it holds stands at that earth there: a wall can't
 * hold back earth above its top (TI-08).
 */
export function topAt(w: Pick<Wall, 'retain'>, x: { left: number; right: number }): number {
  const ground = Math.max(x.left, x.right)
  return w.retain?.top !== undefined ? Math.max(w.retain.top, ground) : ground + RETAINING_FREEBOARD
}

/** Ground changed by more than this (m) beside a wall isn't carried back to its face along the natural slope. */
const FACE_TOUCHED = 0.15

/** The ground either side of a retaining wall, sampled along it, at its faces. */
export function retainingProfile(w: Wall, plan: Plan, origin: Vec2, ground: Heightfield): RetainingProfile {
  const len = wallLength(w)
  const d = wallDir(w)
  const n: Vec2 = [-d[1], d[0]]
  // Far enough off the face to read the ground beside the wall, not the step at it (the grid blends
  // the two sides there).
  const face = w.thickness / 2
  const off = face + Math.max(0.3, ground.cell * 1.4)
  const level = (p: Vec2) => {
    const s = toSite(p, plan.placement, origin)
    return ground.sample(s[0], s[1])
  }
  // The ground at the face itself (CE-10), so a wall on a slope isn't overstated by the slope times
  // the gap. Natural ground has no step to blend: it's read at the face. On finished ground, where
  // the reading clear of the wall is still natural ground, it's carried back to the face along the
  // natural ground's own slope. Levelled ground (a pad, a bench) is flat there anyway, and a batter
  // isn't carried back, as it can start anywhere between.
  const nat = ground.natural
  const natAt = (p: Vec2) => {
    const s = toSite(p, plan.placement, origin)
    return nat!.sample(s[0], s[1])
  }
  const atFace = (c: Vec2, dir: Vec2, sign: number) => {
    const pt = (x: number): Vec2 => [c[0] + dir[0] * x * sign, c[1] + dir[1] * x * sign]
    if (!nat) return level(pt(face))
    const g = level(pt(off))
    const n0 = natAt(pt(off))
    // All of the natural slope where the ground is natural, none where it's been changed by more
    // than FACE_TOUCHED, and in between a share of it, so a reading never jumps.
    const share = Math.max(0, 1 - Math.abs(g - n0) / FACE_TOUCHED)
    return g + (natAt(pt(face)) - n0) * share
  }
  const steps = Math.max(1, Math.ceil(len / 0.25))
  const samples: RetainingProfile['samples'] = []
  for (let i = 0; i <= steps; i++) {
    const s = (len * i) / steps
    const c: Vec2 = [w.a[0] + d[0] * s, w.a[1] + d[1] * s]
    samples.push({ s, left: atFace(c, n, 1), right: atFace(c, n, -1) })
  }
  let maxHeight = 0
  let faceArea = 0
  let lean = 0
  let lo = Infinity
  let hi = -Infinity
  samples.forEach((p, i) => {
    const h = Math.abs(p.left - p.right)
    maxHeight = Math.max(maxHeight, h)
    lean += p.left - p.right
    const top = topAt(w, p)
    lo = Math.min(lo, top)
    hi = Math.max(hi, top)
    if (i > 0) faceArea += ((h + Math.abs(samples[i - 1].left - samples[i - 1].right)) / 2) * (p.s - samples[i - 1].s)
  })
  lean /= samples.length
  const high = w.retain?.high ?? (lean > 0.02 ? 'left' : lean < -0.02 ? 'right' : null)
  return { wall: w, length: len, samples, maxHeight, faceArea, top: [lo, hi], high }
}

/** Compass bearing (degrees from north) that one side of a wall faces. */
export function sideBearing(w: Pick<Wall, 'a' | 'b'>, side: Side, plan: Plan): number {
  const d = wallDir(w)
  const n: Vec2 = side === 'left' ? [-d[1], d[0]] : [d[1], -d[0]]
  // Turn from the house's frame to the site's (x east, y north).
  const t = (plan.placement.rotation * Math.PI) / 180
  const e = n[0] * Math.cos(t) - n[1] * Math.sin(t)
  const no = n[0] * Math.sin(t) + n[1] * Math.cos(t)
  return ((Math.atan2(e, no) * 180) / Math.PI + 360) % 360
}

/** The most the wall stands above the lower ground beside it: the face seen from the low side (m). */
export function exposedHeight(p: RetainingProfile): number {
  let h = 0
  for (const x of p.samples) h = Math.max(h, topAt(p.wall, x) - Math.min(x.left, x.right))
  return h
}

/** The highest ground beside the wall on one side (m). */
export const highestOn = (p: RetainingProfile, side: Side) => Math.max(...p.samples.map(x => x[side]))
/** The lowest ground beside the wall on one side (m). */
export const lowestOn = (p: RetainingProfile, side: Side) => Math.min(...p.samples.map(x => x[side]))

/** A closed mesh: corners in the house frame, a level (RL) for each, and triangles facing out. */
export interface RetainingSolid {
  pts: Vec2[]
  z: number[]
  tris: number[]
}

/**
 * The wall as a solid whose top follows the ground it holds back (or stands at its own top RL), from `bottom` up.
 * `poly` is the wall's outline from wallPolygons: start right, end right, end left, start left.
 * `caps` holds, for each sample, an RL the top stops at (see houseCaps), or null; `raise`, an RL it
 * rises to at least (see seatTops), or null.
 */
export function retainingSolid(poly: Vec2[], p: RetainingProfile, bottom: number, caps: (number | null)[] = [], raise: (number | null)[] = []): RetainingSolid {
  const [ar, br, bl, al] = poly
  const lerp = (a: Vec2, b: Vec2, f: number): Vec2 => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
  const n = p.samples.length - 1
  const pts: Vec2[] = []
  const z: number[] = []
  // Four corners per sample: right bottom, right top, left bottom, left top.
  p.samples.forEach((x, i) => {
    const top = Math.max(Math.min(topAt(p.wall, x), caps[i] ?? Infinity), raise[i] ?? -Infinity, bottom + 0.01)
    const r = lerp(ar, br, i / n)
    const l = lerp(al, bl, i / n)
    pts.push(r, r, l, l)
    z.push(bottom, top, bottom, top)
  })
  const RB = (i: number) => 4 * i
  const RT = (i: number) => 4 * i + 1
  const LB = (i: number) => 4 * i + 2
  const LT = (i: number) => 4 * i + 3
  const tris: number[] = []
  for (let i = 0; i < n; i++) {
    const j = i + 1
    tris.push(RT(i), RT(j), LT(j), RT(i), LT(j), LT(i)) // top
    tris.push(RB(i), LB(j), RB(j), RB(i), LB(i), LB(j)) // bottom
    tris.push(RB(i), RB(j), RT(j), RB(i), RT(j), RT(i)) // right face
    tris.push(LB(i), LT(j), LB(j), LB(i), LT(i), LT(j)) // left face
  }
  tris.push(RB(0), LT(0), LB(0), RB(0), RT(0), LT(0)) // start
  tris.push(RB(n), LB(n), LT(n), RB(n), LT(n), RT(n)) // end
  return { pts, z, tris }
}

/**
 * Where a retaining wall runs hard against the house, the house wall holds back the ground above
 * its floor, so the retaining wall only stands up to the floor: an edge beam under the house wall,
 * not a ledge outside it that rises and falls with the bank. For each sample of `p`, the floor RL
 * it stops at there, or null where the house isn't against it.
 */
export function houseCaps(p: RetainingProfile, plan: Plan): (number | null)[] {
  const w = p.wall
  const wl = padLevelOf(plan, w)
  const own = wl !== undefined && levelById(plan, wl) ? wl : undefined
  const ownRings = own !== undefined ? houseRings(plan, own) : []
  const rings = ownRings.length ? ownRings : houseRings(plan)
  if (!rings.length) return p.samples.map(() => null)
  const floorLevel = ownRings.length ? own : sortedLevels(plan)[0]?.id
  const floor = floorRL(plan, floorLevel)
  const d = wallDir(w)
  const n: Vec2 = [-d[1], d[0]]
  // Just past the wall's face: the house's outside face is there when the wall is against it.
  const reach = w.thickness / 2 + HOUSE_TOUCH
  const inHouse = (q: Vec2) => rings.some(r => pointInPolygon(q[0], q[1], r))
  // Round a corner the house is off at an angle, so the distance to its outline counts too.
  const nearHouse = (q: Vec2) => rings.some(r => r.some((v, k) => segmentDistance(q, v, r[(k + 1) % r.length]) <= reach))
  return p.samples.map(x => {
    const c: Vec2 = [w.a[0] + d[0] * x.s, w.a[1] + d[1] * x.s]
    const against = inHouse([c[0] + n[0] * reach, c[1] + n[1] * reach]) || inHouse([c[0] - n[0] * reach, c[1] - n[1] * reach]) || inHouse(c) || nearHouse(c)
    return against ? floor : null
  })
}

/**
 * Where a house wall stands on the retaining wall, the retaining wall rises to that wall's floor:
 * it's the house's lower (subfloor) wall up to the floor, and the house wall goes on from there.
 * For each sample of `p`, that floor's RL, or null where no house wall stands on it.
 */
export function seatTops(p: RetainingProfile, plan: Plan): (number | null)[] {
  const on = wallsOnTop(plan, p.wall.id)
  if (!on.length) return p.samples.map(() => null)
  const spans = on.map(h => ({ span: seatAlong(p.wall, h), floor: floorRL(plan, h.level) })).filter(x => x.span)
  return p.samples.map(x => {
    let best: number | null = null
    for (const { span, floor } of spans) if (x.s >= span![0] - 0.01 && x.s <= span![1] + 0.01) best = best === null ? floor : Math.max(best, floor)
    return best
  })
}

/** How close the house's outside face has to be to a retaining wall's face for the house to be against it (m). */
const HOUSE_TOUCH = 0.15

/**
 * Every retaining wall in the plan, measured against the finished ground: the ones the totals, the
 * strip and the checks count. A wall drawn inside the house holds no earth, so it isn't one of them.
 */
export function retainingProfiles(plan: Plan, origin: Vec2, ground: Heightfield): RetainingProfile[] {
  // The strip, Costs, the checks and the plan all ask for the same plan on the same ground: kept for each plan.
  const mine = keptProfiles.get(plan)
  const kept = mine?.find(k => k.origin === origin && k.ground === ground)
  if (kept) return kept.out
  const out = profilesOf(plan, origin, ground)
  const list = mine ?? []
  list.push({ origin, ground, out })
  if (list.length > 3) list.shift()
  if (!mine) keptProfiles.set(plan, list)
  return out
}

/** Each plan's profiles, by the origin and the ground (the finished ground, or without the drives for the checks). */
const keptProfiles = new WeakMap<Plan, { origin: Vec2; ground: Heightfield; out: RetainingProfile[] }[]>()

function profilesOf(plan: Plan, origin: Vec2, ground: Heightfield): RetainingProfile[] {
  const rings = new Map<string, Vec2[][]>()
  const ringsOf = (level: string) => rings.get(level) ?? rings.set(level, houseRings(plan, level)).get(level)!
  return plan.walls
    .filter(w => isRetaining(w) && wallLength(w) > 1e-3 && !insideHouse(w, plan, ringsOf(padLevelOf(plan, w))))
    .map(w => retainingProfile(w, plan, origin, ground))
}

// ---------------------------------------------------------------------------
// Setting a retaining wall's levels.

/**
 * Outside of a floor's walls, in the house frame: the wall's own level's, so a wall beside an upper
 * split level meets that part of the house. With no level, or one with no walls, the lowest floor's.
 */
export function houseRings(plan: Plan, level?: string): Vec2[][] {
  const outline = (id: string) => buildingOutline(planarFaces(plan.walls.filter(w => w.level === id && !isRetaining(w)))).outlines
  const own = level !== undefined && levelById(plan, level) ? outline(level) : []
  if (own.length) return own
  const ground = sortedLevels(plan)[0]
  return ground ? outline(ground.id) : []
}

/** The levels built on the ground that have an outline: the parts of the house a retaining wall can be beside, lowest first. */
export function padLevels(plan: Plan): string[] {
  return sortedLevels(plan)
    .filter(l => levelBuildsAs(plan, l.id) !== 'framed' && plan.walls.some(w => w.level === l.id && !isRetaining(w)))
    .map(l => l.id)
    .filter(id => buildingOutline(planarFaces(plan.walls.filter(w => w.level === id && !isRetaining(w)))).outlines.length > 0)
}

/** Parts of the house about as near as each other (m): then the wall's own level is kept. */
const NEAR_TIE = 0.05

/**
 * The level whose part of the house a retaining wall is nearest: the one it sits beside, whatever
 * level was open when it was drawn. Its own level when that is as near as any (or nothing is built
 * on the ground yet); with a tie between others, the lower.
 */
export function nearestPadLevel(plan: Plan, w: Pick<Wall, 'a' | 'b' | 'level'>): string {
  const dist = padLevelDistances(plan, w)
  if (!dist.size) return w.level
  const levels = [...dist.keys()]
  const min = Math.min(...dist.values())
  if (dist.has(w.level) && dist.get(w.level)! <= min + NEAR_TIE) return w.level
  return levels.find(id => dist.get(id)! <= min + NEAR_TIE) ?? w.level
}

/** How far a wall comes to each part of the house on the ground (m, 0 where it's inside it), lowest level first. */
function padLevelDistances(plan: Plan, w: Pick<Wall, 'a' | 'b'>): Map<string, number> {
  const levels = padLevels(plan)
  const far = (id: string) => {
    const rings = buildingOutline(planarFaces(plan.walls.filter(x => x.level === id && !isRetaining(x)))).outlines
    let best = Infinity
    for (let i = 0; i <= 8; i++) {
      const p: Vec2 = [w.a[0] + ((w.b[0] - w.a[0]) * i) / 8, w.a[1] + ((w.b[1] - w.a[1]) * i) / 8]
      for (const r of rings) {
        if (pointInPolygon(p[0], p[1], r)) best = 0
        else for (let k = 0; k < r.length; k++) best = Math.min(best, segmentDistance(p, r[k], r[(k + 1) % r.length]))
      }
    }
    return best
  }
  return new Map(levels.map(id => [id, far(id)]))
}

/**
 * The part of the house a retaining wall's card says it's beside: the level whose pad its levels
 * follow when it has any ('pad' on a side, or a level picked), else the nearest part of the house
 * on the ground, wherever it was drawn. `near` is false when that part is further than HOUSE_REACH
 * away (and the wall isn't levelled to a pad): the wall is out in the yard, beside no part of the house.
 */
export function besideLevel(plan: Plan, w: Pick<Wall, 'a' | 'b' | 'level' | 'retain'>): { level: string; near: boolean; follows: boolean } {
  const follows = !!w.retain && (w.retain.pad !== undefined || w.retain.highLevel === 'pad' || w.retain.lowLevel === 'pad')
  const dist = padLevelDistances(plan, w)
  const level = follows ? padLevelOf(plan, w) : nearestPadLevel(plan, w)
  // A wall levelled to a pad is beside that pad, wherever its outline is measured from.
  return { level, near: follows || (dist.get(level) ?? Infinity) <= HOUSE_REACH, follows }
}

/**
 * Whether a retaining wall's card offers "House wall on top": only for a wall within reach of the
 * house, or one a house wall already stands on, not for a wall out in the yard (GROUND-10).
 */
export function offersHouseOnTop(plan: Plan, w: Wall): boolean {
  return besideLevel(plan, w).near || wallsOnTop(plan, w.id).length > 0
}

/** How far into the house a wall's face has to reach before the house counts as being on that side (m). */
const HOUSE_DEPTH = 0.5
/** A wall further than this inside the house's outline is inside the house, not along its wall (m). */
const INSIDE_DEPTH = 0.4

/**
 * True when a retaining wall stands wholly inside the house, clear of its outside walls: there is
 * no earth there for it to hold back. A wall along the house's own wall line isn't inside.
 */
export function insideHouse(w: Pick<Wall, 'a' | 'b'> & { level?: string; retain?: Retain }, plan: Plan, rings = houseRings(plan, padLevelOf(plan, w))): boolean {
  if (!rings.length) return false
  for (let i = 0; i <= 6; i++) {
    const f = i / 6
    const p: Vec2 = [w.a[0] + (w.b[0] - w.a[0]) * f, w.a[1] + (w.b[1] - w.a[1]) * f]
    const ring = rings.find(r => pointInPolygon(p[0], p[1], r))
    if (!ring) return false
    for (let k = 0; k < ring.length; k++) if (segmentDistance(p, ring[k], ring[(k + 1) % ring.length]) < INSIDE_DEPTH) return false
  }
  return true
}

/** What the panel says about a wall inside the house. */
export const INSIDE_HOUSE_NOTE = 'This wall is inside the house, so there is no earth to hold back. Move it outside the house walls, or delete it.'

/**
 * How far the house is from one face of the wall, looking square off it from points along it,
 * or null when it isn't within HOUSE_REACH on that side.
 */
export function houseGap(w: Pick<Wall, 'a' | 'b' | 'thickness'> & { level?: string; retain?: Retain }, plan: Plan, side: Side, rings = houseRings(plan, padLevelOf(plan, w))): number | null {
  const len = wallLength(w)
  if (len < 1e-3 || !rings.length) return null
  const d = wallDir(w)
  const n: Vec2 = side === 'left' ? [-d[1], d[0]] : [d[1], -d[0]]
  const inHouse = (p: Vec2) => rings.some(r => pointInPolygon(p[0], p[1], r))
  let best = Infinity
  for (let i = 0; i <= 10; i++) {
    const s = len * (0.05 + 0.09 * i)
    const c: Vec2 = [w.a[0] + d[0] * s + n[0] * (w.thickness / 2), w.a[1] + d[1] * s + n[1] * (w.thickness / 2)]
    if (inHouse(c)) {
      // The wall stands in the house's own wall line: the house is on the side it carries on into,
      // hard against the wall; on the other side it's only the house wall's outer skin.
      if (inHouse([c[0] + n[0] * HOUSE_DEPTH, c[1] + n[1] * HOUSE_DEPTH])) best = 0
      continue
    }
    for (const r of rings) {
      for (let k = 0; k < r.length; k++) {
        const p = r[k]
        const q = r[(k + 1) % r.length]
        // c + n·t = p + (q − p)·u
        const e: Vec2 = [q[0] - p[0], q[1] - p[1]]
        const den = n[0] * -e[1] - n[1] * -e[0]
        if (Math.abs(den) < 1e-12) continue
        const f: Vec2 = [p[0] - c[0], p[1] - c[1]]
        const t = (f[0] * -e[1] - f[1] * -e[0]) / den
        const u = (n[0] * f[1] - n[1] * f[0]) / den
        if (t >= 0 && u >= 0 && u <= 1) best = Math.min(best, t)
      }
    }
  }
  return best <= HOUSE_REACH ? best : null
}

const mm = (v: number) => Math.round(v * 1000) / 1000

/** How far off each face the natural ground is read to tell which side is uphill (m). */
const UPHILL_REACH = 1
/** The ground that far off one face has to stand this much above the other side's to be the uphill side (m). */
const UPHILL_CLEAR = 0.05

/**
 * The side of a wall the natural ground rises to, read UPHILL_REACH off each face all along it; null
 * where the ground is level across it. Across the wall's own thickness alone (retainingProfile) a
 * gentle slope reads as level: 200 mm of a 1 in 20 slope is 10 mm.
 */
export function uphillSide(w: Pick<Wall, 'a' | 'b' | 'thickness'>, plan: Plan, origin: Vec2, natural: Heightfield): Side | null {
  const len = wallLength(w)
  if (len < 1e-3) return null
  const d = wallDir(w)
  const off = w.thickness / 2 + UPHILL_REACH
  const steps = Math.max(1, Math.ceil(len / 0.5))
  let lean = 0
  for (let i = 0; i <= steps; i++) {
    const s = (len * i) / steps
    const at = (sign: number) => {
      const q = toSite([w.a[0] + d[0] * s - d[1] * off * sign, w.a[1] + d[1] * s + d[0] * off * sign], plan.placement, origin)
      return natural.sample(q[0], q[1])
    }
    lean += at(1) - at(-1)
  }
  lean /= steps + 1
  return lean > UPHILL_CLEAR ? 'left' : lean < -UPHILL_CLEAR ? 'right' : null
}

/**
 * What a new retaining wall holds, before it's asked: the side whose natural ground is higher (or `high`),
 * read at its faces and, on a gentler slope, a metre off them (uphillSide), unless the house pad beside
 * it stands above or below the ground there.
 * When the house is on the other side, that side is cut to the house pad out to the house; when the
 * house is on the earth side and its pad stands above the open side, the wall holds up the pad,
 * levelled out to the house. The house and its pad are those of the level the wall is beside: for
 * a new wall the nearest part of the house on the ground (nearestPadLevel), whatever level was open
 * when it was drawn; a wall that already holds something keeps the one it has.
 */
export function retainDefaults(w: Wall, plan: Plan, origin: Vec2, natural: Heightfield, high?: Side): Retain {
  const prof = retainingProfile({ ...w, retain: undefined }, plan, origin, natural)
  const wl = w.retain ? padLevelOf(plan, w) : nearestPadLevel(plan, w)
  const rings = houseRings(plan, wl)
  const gap = { left: houseGap(w, plan, 'left', rings), right: houseGap(w, plan, 'right', rings) }
  const pad = housePadRL(plan, wl)
  if (!high) {
    if (prof.high) high = prof.high
    else {
      // Gentler than about 1 in 10: beside the house, its pad decides first. The house's side holds
      // back where its pad is filled up above the ground here, the side away from it where the pad
      // is dug down below it. Otherwise (the pad about level with the ground, or no house beside the
      // wall) the side the ground rises to a metre off its faces, and on level ground the side away
      // from the house.
      const house: Side | null = gap.left !== null && (gap.right === null || gap.left <= gap.right) ? 'left' : gap.right !== null ? 'right' : null
      const ground = prof.samples.reduce((t, x) => t + (x.left + x.right) / 2, 0) / prof.samples.length
      if (house && pad > ground + 0.05) high = house
      else if (house && pad < ground - 0.05) high = otherSide(house)
      else high = uphillSide(w, plan, origin, natural) ?? (house ? otherSide(house) : 'left')
    }
  }
  const low = otherSide(high)
  const r: Retain = { high }
  if (wl !== w.level) r.pad = wl
  const lowGap = gap[low]
  const highGap = gap[high]
  if (lowGap !== null && pad < highestOn(prof, high) - 0.05) {
    // Cut to the pad only when that leaves the high side higher.
    r.lowLevel = 'pad'
    r.lowBench = Math.max(MIN_BENCH, mm(lowGap))
  } else if (highGap !== null && pad > highestOn(prof, low) + 0.05) {
    // The house is behind the wall on its filled pad: the wall holds the pad up.
    r.highLevel = 'pad'
  }
  if (highGap !== null) r.highBench = Math.max(MIN_BENCH, mm(highGap))
  return r
}

/**
 * The levels for the one height question: the wall holds back `h` at its tallest. Only the earth side
 * changes. It becomes level ground `h` above the open side: above the open side's own level when it has
 * one, otherwise above the lowest finished ground in front of the wall (`prof`, on the finished ground),
 * which is left as it is. A wall holding up the house pad keeps following the floor while `h` is the
 * pad's own height. The answer is kept as `askedHeight`, so the panel shows what was typed.
 */
export function levelsForHeight(r: Retain, plan: Plan, prof: RetainingProfile, h: number): Retain {
  const wl = padLevelOf(plan, { level: prof.wall.level, retain: r })
  const low = otherSide(r.high)
  const base = r.lowLevel !== undefined ? sideRL(plan, r.lowLevel, wl) : lowestOn(prof, low)
  const level = mm(base + h)
  const keepPad = r.highLevel === 'pad' && Math.abs(level - housePadRL(plan, wl)) < 0.01
  return { ...r, highLevel: keepPad ? 'pad' : level, askedHeight: mm(h) }
}

/**
 * The height the wall comes to where the house's pad stops it holding back the height asked for: at
 * its tallest, the ground behind is a level of the house's own pad, not the level asked for. The card
 * offers that height, so the level behind the wall (and its fill) comes back down to the pad. Null
 * where something else is why: a taller wall there is a longer one, not a lower one.
 */
export function heldByPad(r: Retain | undefined, prof: RetainingProfile, plan: Plan, natural?: RetainingProfile): number | null {
  const asked = r?.askedHeight
  if (!r || asked === undefined || asked - prof.maxHeight < 0.03 || r.highLevel === undefined || spillsRound(r, prof, natural)) return null
  const set = sideRL(plan, r.highLevel, padLevelOf(plan, { level: prof.wall.level, retain: r }))
  const pads = plan.levels.map(l => housePadRL(plan, l.id)).filter(p => Math.abs(p - set) > 0.03)
  const low = otherSide(r.high)
  const tallest = prof.samples.filter(x => x[r.high] - x[low] >= prof.maxHeight - 1e-3)
  return tallest.length && tallest.every(x => pads.some(p => Math.abs(x[r.high] - p) < 0.03)) ? Math.round(prof.maxHeight * 100) / 100 : null
}

/** The earth behind spilling round the wall's ends raises the open side in front of it. */
const spillsRound = (r: Retain, prof: RetainingProfile, natural?: RetainingProfile) => {
  const low = otherSide(r.high)
  return !!natural && prof.samples.some((x, i) => x[low] - (natural.samples[i]?.[low] ?? x[low]) > 0.05)
}

/**
 * Why the wall's measured height isn't the height asked for, or null when it is (within 30 mm).
 * The finished ground has the last word: other levelled ground (the house pad, a slab, painted ground)
 * can meet the wall, and the ground in front can rise and fall along it.
 */
export function heightNote(r: Retain | undefined, prof: RetainingProfile, plan: Plan, natural?: RetainingProfile): string | null {
  const asked = r?.askedHeight
  if (!r || asked === undefined || Math.abs(prof.maxHeight - asked) < 0.03) return null
  const got = prof.maxHeight.toFixed(2)
  const low = otherSide(r.high)
  const wl = padLevelOf(plan, { level: prof.wall.level, retain: r })
  const pad = housePadRL(plan, wl)
  const set = r.highLevel !== undefined ? sideRL(plan, r.highLevel, wl) : null
  const off = set !== null ? prof.samples.filter(x => Math.abs(x[r.high] - set) > 0.03) : []
  const spills = spillsRound(r, prof, natural)
  const why =
    spills
      ? ": earth behind it spills round the wall's ends and raises the ground in front (a longer wall, or return walls, would stop it)"
      : heldByPad(r, prof, plan, natural) !== null || (off.length && off.every(x => Math.abs(x[r.high] - pad) < 0.03))
      ? ': the house pad meets the wall there'
      : off.length
        ? houseGap(prof.wall, plan, r.high) !== null
          ? ': the house pad and its earth slopes set the ground behind it'
          : ': other levelled ground meets the wall there'
        : highestOn(prof, low) - lowestOn(prof, low) > 0.03
          ? ': the ground in front rises and falls along it'
          : ''
  // The height box shows the real height; the note keeps what was typed (TI-06).
  return prof.maxHeight < asked ? `You asked for ${asked.toFixed(2)} m. Most the ground allows here is ${got} m${why}.` : `You asked for ${asked.toFixed(2)} m. It holds back ${got} m at its tallest${why}.`
}

/** How one side's finished ground differs from the natural ground along the wall (m, both ≥ 0), and which way it mostly goes. */
export function sideChange(finished: RetainingProfile, natural: RetainingProfile, side: Side): { cut: number; fill: number; net: number } {
  let cut = 0
  let fill = 0
  let net = 0
  finished.samples.forEach((x, i) => {
    const d = x[side] - (natural.samples[i]?.[side] ?? x[side])
    cut = Math.max(cut, -d)
    fill = Math.max(fill, d)
    net += d
  })
  return { cut, fill, net: net / Math.max(1, finished.samples.length) }
}

/**
 * How one side's finished ground differs from the natural ground at one point along the wall (`at`,
 * m from its start): what a section drawn there shows, so its labels match its drawing (NU-12).
 */
export function sideChangeAt(finished: RetainingProfile, natural: RetainingProfile, side: Side, at: number): { cut: number; fill: number; net: number } {
  let i = 0
  finished.samples.forEach((x, k) => {
    if (Math.abs(x.s - at) < Math.abs(finished.samples[i].s - at)) i = k
  })
  const x = finished.samples[i]
  const d = x ? x[side] - (natural.samples[i]?.[side] ?? x[side]) : 0
  return { cut: Math.max(0, -d), fill: Math.max(0, d), net: d }
}

/** The ground across a retaining wall at its tallest point, for a section drawing. */
export interface RetainingSection {
  /** Distance square off the wall (m), positive on the high side. */
  xs: number[]
  natural: number[]
  finished: number[]
  /** RL of the top of the wall here. */
  top: number
  /** Half the wall's thickness (m). */
  half: number
  /** Where the section passes under the house, as spans of xs. */
  house: [number, number][]
  /** House pad and floor RLs, for drawing the slab. */
  pad: number
  floor: number
  /** Distance along the wall of the section (m). */
  at: number
}

export function retainingSection(w: Wall, plan: Plan, origin: Vec2, natural: Heightfield, finished: Heightfield, reach = 6): RetainingSection {
  const prof = retainingProfile(w, plan, origin, finished)
  const high: Side = prof.high ?? 'left'
  // The tallest point; the middle one of equals, so a level wall is cut through its middle.
  const tallest = prof.samples.filter(x => Math.abs(x.left - x.right) >= prof.maxHeight - 1e-3)
  const at = tallest[Math.floor(tallest.length / 2)] ?? prof.samples[0]
  const d = wallDir(w)
  const sign = high === 'left' ? 1 : -1
  const n: Vec2 = [-d[1] * sign, d[0] * sign]
  const c: Vec2 = [w.a[0] + d[0] * at.s, w.a[1] + d[1] * at.s]
  const wl = padLevelOf(plan, w)
  const rings = houseRings(plan, wl)
  const xs: number[] = []
  const nat: number[] = []
  const fin: number[] = []
  const house: [number, number][] = []
  const step = 0.1
  // Next to the wall the grid blends the ground on its two sides; the finished ground there is read where
  // the wall's height is, just clear of it on the same side.
  const off = w.thickness / 2 + Math.max(0.3, finished.cell * 1.4)
  const site = (x: number) => toSite([c[0] + n[0] * x, c[1] + n[1] * x], plan.placement, origin)
  let start: number | null = null
  for (let x = -reach; x <= reach + 1e-9; x += step) {
    const p: Vec2 = [c[0] + n[0] * x, c[1] + n[1] * x]
    const q = toSite(p, plan.placement, origin)
    const f = Math.abs(x) < off ? site(x < 0 ? -off : off) : q
    xs.push(x)
    nat.push(natural.sample(q[0], q[1]))
    fin.push(finished.sample(f[0], f[1]))
    const under = rings.some(r => pointInPolygon(p[0], p[1], r))
    if (under && start === null) start = x
    if (!under && start !== null) {
      house.push([start, x - step])
      start = null
    }
  }
  if (start !== null) house.push([start, reach])
  return { xs, natural: nat, finished: fin, top: topAt(w, at), half: w.thickness / 2, house, pad: housePadRL(plan, wl), floor: floorRL(plan, levelById(plan, wl) ? wl : undefined), at: at.s }
}
