// A floor on piers, framed: piers under bearers, joists across the bearers, and the flooring on
// the joists. Laid out from each outline that sits on piers (./platforms pierOutlines), with the
// level's own sizes and spacings or the usual ones. The 3D view, the plan and the print draw it
// once the level's "Show the framing" is on; until then the floor is one solid plate, as before.
//
// A framed floor (a level well above the ground) bears on the walls of the floors below. Where part
// of it has no floor under it (an upper storey that runs out past the one below), that part is held
// up as the level says: on piers (bearers on piers down to the ground, under the open part only),
// or cantilevered (the joists run out past the walls below, with nothing under them).

import { signedArea, unionArea, type Vec2 } from '../lib/geom'
import { levelBuildsAs } from './floorTypes'
import { buildingOutline, planarFaces } from './geometry'
import { levelById, type FloorFraming, type Plan } from './model'
import { pierOutlines } from './platforms'

/** Particleboard flooring on the joists (m). */
export const FLOORING = 0.02

/**
 * The usual framing for a house floor on piers in NSW: 2/140 × 45 bearers (90 × 140) at 1.8 m on
 * piers 1.8 m apart, 140 × 45 joists at 450 mm, 200 mm square piers. With the flooring that's the
 * 300 mm the floor structure has always been drawn as.
 */
const FRAMING_DEFAULTS: Required<Omit<FloorFraming, 'show' | 'open'>> = {
  angle: 0,
  bearerSpacing: 1.8,
  pierSpacing: 1.8,
  joistSpacing: 0.45,
  bearerWidth: 0.09,
  bearerDepth: 0.14,
  joistWidth: 0.045,
  joistDepth: 0.14,
  pierSize: 0.2,
}

/** How far in from the outside of the walls the outer bearers and the end piers sit (m). */
const EDGE = 0.15

/** How a framed floor's parts with no floor under them are held up. */
export type OpenParts = 'piers' | 'cantilever'

export type Framing = Required<Omit<FloorFraming, 'show' | 'open'>> & { show: boolean; open: OpenParts }

/** A level's framing settings, each one its own or the usual one. */
export function levelFraming(plan: Pick<Plan, 'levels'>, levelId: string): Framing {
  const own = levelById(plan as Plan, levelId)?.framing ?? {}
  const pick = <K extends keyof typeof FRAMING_DEFAULTS>(k: K) => {
    const v = own[k]
    return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : FRAMING_DEFAULTS[k]
  }
  return {
    show: own.show === true,
    open: own.open === 'cantilever' ? 'cantilever' : 'piers',
    angle: own.angle === 90 ? 90 : 0,
    bearerSpacing: pick('bearerSpacing'),
    pierSpacing: pick('pierSpacing'),
    joistSpacing: pick('joistSpacing'),
    bearerWidth: pick('bearerWidth'),
    bearerDepth: pick('bearerDepth'),
    joistWidth: pick('joistWidth'),
    joistDepth: pick('joistDepth'),
    pierSize: pick('pierSize'),
  }
}

/** A bearer or joist: its centreline, its width across it, and its top and bottom below the finished floor (m, negative). */
export interface Member {
  a: Vec2
  b: Vec2
  width: number
  top: number
  bottom: number
}

export interface SubfloorFraming {
  piers: { at: Vec2; size: number; top: number }[]
  bearers: Member[]
  joists: Member[]
  /** Below the finished floor (m): the underside of the bearers, where the piers stop. */
  depth: number
  /**
   * A framed floor's parts with no floor under them, when it has any: their area (m²), how they're
   * held up, and cantilevered, how far the joists reach past their last support (the worst one, with
   * the joist's backspan behind it), and how many joists have no support under them at all.
   */
  open?: { area: number; as: OpenParts; overhang: number; backspan: number; unsupported: number }
}

/** Where the line through `p` along `u` is inside `ring`, as stretches of distance along `u` from `p`. */
function inside(ring: Vec2[], p: Vec2, u: Vec2): [number, number][] {
  const n: Vec2 = [-u[1], u[0]]
  const ts: number[] = []
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % ring.length]
    const da = (a[0] - p[0]) * n[0] + (a[1] - p[1]) * n[1]
    const db = (b[0] - p[0]) * n[0] + (b[1] - p[1]) * n[1]
    // Half-open, so a line through a corner counts it once.
    if (da > 0 === db > 0) continue
    const f = da / (da - db)
    const q: Vec2 = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
    ts.push((q[0] - p[0]) * u[0] + (q[1] - p[1]) * u[1])
  }
  ts.sort((x, y) => x - y)
  const out: [number, number][] = []
  for (let i = 0; i + 1 < ts.length; i += 2) if (ts[i + 1] - ts[i] > 1e-6) out.push([ts[i], ts[i + 1]])
  return out
}

/** `n` + 1 evenly spaced stations from `a` to `b`, no further apart than `step`. */
function stations(a: number, b: number, step: number): number[] {
  if (b - a < 1e-6) return [(a + b) / 2]
  const n = Math.max(1, Math.ceil((b - a) / step - 1e-9))
  return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n)
}

/** Stretches `spans` less the stretches `cuts` (which may overlap), each sorted. */
function without(spans: [number, number][], cuts: [number, number][]): [number, number][] {
  const out: [number, number][] = []
  const cs = [...cuts].sort((a, b) => a[0] - b[0])
  for (const [a, b] of spans) {
    let at = a
    for (const [c0, c1] of cs) {
      if (c1 <= at || c0 >= b) continue
      if (c0 > at) out.push([at, c0])
      at = Math.max(at, c1)
    }
    if (b > at) out.push([at, b])
  }
  return out.filter(([a, b]) => b - a > 1e-6)
}

/** Shorter than this, a stretch with no floor under it is just where walls meet, not a part to hold up (m). */
const SLIVER = 0.3

/** A level's floor outlines: the outside of its walls (retaining walls aside). */
const levelOutlines = (plan: Plan, levelId: string) => buildingOutline(planarFaces(plan.walls.filter(w => w.level === levelId && w.kind !== 'retaining'))).outlines

/** The floors under a level: the outlines of every level lower than it. */
export function floorsBelow(plan: Plan, levelId: string): Vec2[][] {
  const lv = levelById(plan, levelId)
  if (!lv) return []
  return plan.levels.filter(l => l.elevation < lv.elevation).flatMap(l => levelOutlines(plan, l.id))
}

/** The piers, bearers and joists under every part of a level that sits on piers; empty when none does, and on a suspended slab, which is concrete. */
export function subfloorFraming(plan: Plan, levelId: string): SubfloorFraming {
  if (levelBuildsAs(plan, levelId) === 'framed') return framedFloor(plan, levelId)
  const f = levelFraming(plan, levelId)
  const jTop = -FLOORING
  const bTop = jTop - f.joistDepth
  const depth = bTop - f.bearerDepth
  const out: SubfloorFraming = { piers: [], bearers: [], joists: [], depth: -depth }
  const t = (f.angle * Math.PI) / 180
  // Bearers run along u; the joists along v, across them.
  const u: Vec2 = [Math.cos(t), Math.sin(t)]
  const v: Vec2 = [-u[1], u[0]]
  const P = (a: number, b: number): Vec2 => [u[0] * a + v[0] * b, u[1] * a + v[1] * b]
  if (levelBuildsAs(plan, levelId) === 'suspended') return out
  for (const ring of pierOutlines(plan, levelId)) {
    if (ring.length < 3) continue
    const along = ring.map(p => p[0] * u[0] + p[1] * u[1])
    const across = ring.map(p => p[0] * v[0] + p[1] * v[1])
    const [a0, a1] = [Math.min(...along), Math.max(...along)]
    const [b0, b1] = [Math.min(...across), Math.max(...across)]
    // Bearers across the outline, the outer ones just inside its edges.
    for (const b of stations(b0 + EDGE, b1 - EDGE, f.bearerSpacing)) {
      for (const [s0, s1] of inside(ring, P(0, b), u)) {
        out.bearers.push({ a: P(s0, b), b: P(s1, b), width: f.bearerWidth, top: bTop, bottom: depth })
        for (const s of stations(s0 + EDGE, s1 - EDGE, f.pierSpacing)) out.piers.push({ at: P(s, b), size: f.pierSize, top: depth })
      }
    }
    // Joists across the bearers, edge to edge of the outline.
    for (const a of stations(a0 + f.joistWidth / 2, a1 - f.joistWidth / 2, f.joistSpacing)) {
      for (const [s0, s1] of inside(ring, P(a, 0), v)) out.joists.push({ a: P(a, s0), b: P(a, s1), width: f.joistWidth, top: jTop, bottom: bTop })
    }
  }
  return out
}

/**
 * A framed floor: joists over all of it, bearing on the walls below; where part of it has no floor
 * under it, bearers on piers under that part, or the joists cantilevered out over it.
 */
function framedFloor(plan: Plan, levelId: string): SubfloorFraming {
  const f = levelFraming(plan, levelId)
  const jTop = -FLOORING
  const bTop = jTop - f.joistDepth
  const depth = bTop - f.bearerDepth
  const out: SubfloorFraming = { piers: [], bearers: [], joists: [], depth: -depth }
  const rings = levelOutlines(plan, levelId).filter(r => r.length >= 3)
  if (!rings.length) return out
  const below = floorsBelow(plan, levelId).filter(r => r.length >= 3)
  const area = rings.reduce((t, r) => t + Math.abs(signedArea(r)), 0)
  const belowArea = below.length ? unionArea(below) : 0
  const openArea = Math.max(0, unionArea([...rings, ...below]) - belowArea)
  // Rounding in the areas, or walls that only just miss each other, aren't a part to hold up.
  const open = openArea > Math.max(0.05, area * 0.002)
  const t = (f.angle * Math.PI) / 180
  const u: Vec2 = [Math.cos(t), Math.sin(t)]
  const v: Vec2 = [-u[1], u[0]]
  const P = (a: number, b: number): Vec2 => [u[0] * a + v[0] * b, u[1] * a + v[1] * b]
  const under = (p: Vec2, d: Vec2) => below.flatMap(r => inside(r, p, d))
  let overhang = 0
  let backspan = 0
  let unsupported = 0
  for (const ring of rings) {
    const along = ring.map(p => p[0] * u[0] + p[1] * u[1])
    const across = ring.map(p => p[0] * v[0] + p[1] * v[1])
    const [a0, a1] = [Math.min(...along), Math.max(...along)]
    const [b0, b1] = [Math.min(...across), Math.max(...across)]
    if (open && f.open === 'piers') {
      // Bearers on piers under the open parts only: the walls below carry the rest.
      for (const b of stations(b0 + EDGE, b1 - EDGE, f.bearerSpacing)) {
        for (const [s0, s1] of without(inside(ring, P(0, b), u), under(P(0, b), u))) {
          if (s1 - s0 < SLIVER) continue
          out.bearers.push({ a: P(s0, b), b: P(s1, b), width: f.bearerWidth, top: bTop, bottom: depth })
          for (const s of stations(s0 + EDGE, s1 - EDGE, f.pierSpacing)) out.piers.push({ at: P(s, b), size: f.pierSize, top: depth })
        }
      }
    }
    for (const a of stations(a0 + f.joistWidth / 2, a1 - f.joistWidth / 2, f.joistSpacing)) {
      const held = under(P(a, 0), v)
      for (const [s0, s1] of inside(ring, P(a, 0), v)) {
        out.joists.push({ a: P(a, s0), b: P(a, s1), width: f.joistWidth, top: jTop, bottom: bTop })
        if (!open || f.open !== 'cantilever') continue
        // How far this joist reaches past the floor under it, at either end.
        const gaps = without([[s0, s1]], held).filter(([g0, g1]) => g1 - g0 >= SLIVER)
        if (!gaps.length) continue
        const rests = without([[s0, s1]], gaps)
        if (!rests.length) {
          unsupported++
          continue
        }
        const back = rests[rests.length - 1][1] - rests[0][0]
        for (const [g0, g1] of gaps) {
          const end = Math.abs(g0 - s0) < 1e-6 || Math.abs(g1 - s1) < 1e-6
          if (end && g1 - g0 > overhang) [overhang, backspan] = [g1 - g0, back]
        }
      }
    }
  }
  if (open) out.open = { area: openArea, as: f.open, overhang, backspan, unsupported }
  return out
}

/**
 * Cantilevered joists should reach out no more than this share of their backspan (the joist behind
 * the last support): TABMA Technical Note 2's figure for decks and balconies, 30%. Past it, or with
 * nothing under a joist, the floor needs an engineer's design (steel beams, or deeper joists).
 */
const CANTILEVER_SHARE = 0.3

/**
 * A stump or pier no taller than this many times its width, unless designed by an engineer
 * (AS 1684 cl 3.7.3, Stumps and posts, height): 3 m for a 200 mm pier.
 */
const PIER_SLENDERNESS = 15

/** What's wrong with how a framed floor's open parts are held up, in a sentence, or null. */
export function cantileverWarning(fr: SubfloorFraming): string | null {
  const o = fr.open
  if (!o || o.as !== 'cantilever') return null
  if (o.unsupported) return `${o.unsupported === 1 ? 'A joist has' : `${o.unsupported} joists have`} no floor under them anywhere along their length, so they can’t cantilever: turn the joists (Joists run) so they run out over the walls below, or put this part on piers.`
  if (o.overhang > CANTILEVER_SHARE * o.backspan + 1e-6)
    return `The joists reach ${o.overhang.toFixed(2)} m past the walls below, more than ${Math.round(CANTILEVER_SHARE * 100)}% of the ${o.backspan.toFixed(2)} m behind them: a cantilever this long needs an engineer’s design (steel beams, or deeper joists).`
  return null
}

/** A member's footprint on plan: the rectangle round its centreline. */
export function memberFootprint(m: Pick<Member, 'a' | 'b' | 'width'>): Vec2[] {
  const dx = m.b[0] - m.a[0]
  const dy = m.b[1] - m.a[1]
  const len = Math.hypot(dx, dy) || 1
  const h: Vec2 = [(-dy / len) * (m.width / 2), (dx / len) * (m.width / 2)]
  return [
    [m.a[0] - h[0], m.a[1] - h[1]],
    [m.b[0] - h[0], m.b[1] - h[1]],
    [m.b[0] + h[0], m.b[1] + h[1]],
    [m.a[0] + h[0], m.a[1] + h[1]],
  ]
}

/** A pier's footprint on plan. */
export function pierFootprint(p: { at: Vec2; size: number }): Vec2[] {
  const h = p.size / 2
  return [
    [p.at[0] - h, p.at[1] - h],
    [p.at[0] + h, p.at[1] - h],
    [p.at[0] + h, p.at[1] + h],
    [p.at[0] - h, p.at[1] + h],
  ]
}

/** What the framing comes to, for the card: "14 piers · 4 bearers, 31.2 m · 42 joists, 118.6 m". */
export function framingSummary(fr: SubfloorFraming): string {
  const len = (ms: Member[]) => ms.reduce((t, m) => t + Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1]), 0)
  const n = (k: number, one: string) => `${k} ${one}${k === 1 ? '' : 's'}`
  return [
    // A framed floor with no piers under it (on the walls below, or cantilevered) has only its joists.
    ...(fr.piers.length ? [n(fr.piers.length, 'pier')] : []),
    ...(fr.bearers.length ? [`${n(fr.bearers.length, 'bearer')}, ${len(fr.bearers).toFixed(1)} m`] : []),
    `${n(fr.joists.length, 'joist')}, ${len(fr.joists).toFixed(1)} m`,
  ].join(' · ')
}

/**
 * The tallest pier, from the natural ground to its top (m), and its width; null with no piers or no
 * ground to read. `floorRL` is the level's finished floor; `groundAt` the natural ground's RL.
 */
export function tallestPier(fr: SubfloorFraming, floorRL: number, groundAt: (p: Vec2) => number | null): { height: number; size: number } | null {
  let best: { height: number; size: number } | null = null
  for (const p of fr.piers) {
    const g = groundAt(p.at)
    if (g === null) continue
    const height = floorRL + p.top - g
    if (!best || height > best.height) best = { height, size: p.size }
  }
  return best
}

/** A pier too tall for its width to go without an engineer's design, in a sentence, or null. */
export function tallPierWarning(tallest: { height: number; size: number } | null): string | null {
  if (!tallest || tallest.height <= PIER_SLENDERNESS * tallest.size + 0.005) return null
  return `The tallest pier stands about ${tallest.height.toFixed(1)} m out of the ground: more than ${PIER_SLENDERNESS} times its ${Math.round(tallest.size * 1000)} mm width (${(PIER_SLENDERNESS * tallest.size).toFixed(1)} m), so it needs an engineer’s design, with bracing (AS 1684 cl 3.7.3).`
}
