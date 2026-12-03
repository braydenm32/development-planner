// A floor on piers, framed: piers under bearers, joists across the bearers, and the flooring on
// the joists. Laid out from each outline that sits on piers (./platforms pierOutlines), with the
// level's own sizes and spacings or the usual ones. The 3D view, the plan and the print draw it
// once the level's "Show the framing" is on; until then the floor is one solid plate, as before.

import type { Vec2 } from '../lib/geom'
import { levelById, type FloorFraming, type Plan } from './model'
import { pierOutlines } from './platforms'

/** Particleboard flooring on the joists (m). */
export const FLOORING = 0.02

/**
 * The usual framing for a house floor on piers in NSW: 2/140 × 45 bearers (90 × 140) at 1.8 m on
 * piers 1.8 m apart, 140 × 45 joists at 450 mm, 200 mm square piers. With the flooring that's the
 * 300 mm the floor structure has always been drawn as.
 */
const FRAMING_DEFAULTS: Required<Omit<FloorFraming, 'show'>> = {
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

export type Framing = Required<Omit<FloorFraming, 'show'>> & { show: boolean }

/** A level's framing settings, each one its own or the usual one. */
export function levelFraming(plan: Pick<Plan, 'levels'>, levelId: string): Framing {
  const own = levelById(plan as Plan, levelId)?.framing ?? {}
  const pick = <K extends keyof typeof FRAMING_DEFAULTS>(k: K) => {
    const v = own[k]
    return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : FRAMING_DEFAULTS[k]
  }
  return {
    show: own.show === true,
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

/** The piers, bearers and joists under every part of a level that sits on piers; empty when none does. */
export function subfloorFraming(plan: Plan, levelId: string): SubfloorFraming {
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
  return `${n(fr.piers.length, 'pier')} · ${n(fr.bearers.length, 'bearer')}, ${len(fr.bearers).toFixed(1)} m · ${n(fr.joists.length, 'joist')}, ${len(fr.joists).toFixed(1)} m`
}
