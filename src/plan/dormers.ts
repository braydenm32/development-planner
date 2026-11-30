// Where a dormer can go on a roof, and a new one's settings (the roof builds it: ./roof.ts).

import { create } from 'zustand'
import type { Vec2 } from '../lib/geom'
import { newId, type Dormer, type Plan, type Roof } from './model'
import { roofGeometry, simplifyRing } from './roof'

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']

/** The roof's sides a dormer can stand on: every edge but a gable end, named by its length and the way it faces. */
export function dormerSides(plan: Plan, roof: Roof): { id: number; label: string; length: number }[] {
  const n = roof.pts.length
  const gableEnd = (i: number) => (roof.type === 'gable' || roof.type === 'dutch') && !!roof.gables[i]
  const kept = new Set(simplifyRing(roof.pts).edges)
  return roof.pts.flatMap((a, i) => {
    if (gableEnd(i) || !kept.has(i)) return []
    const b = roof.pts[(i + 1) % n]
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (length < 1) return []
    // Outward from the outline (it runs anticlockwise), turned into the site's frame by the house's rotation.
    const t = ((plan.placement?.rotation ?? 0) * Math.PI) / 180
    const ox = (b[1] - a[1]) / length
    const oy = -(b[0] - a[0]) / length
    const ex = ox * Math.cos(t) - oy * Math.sin(t)
    const ny = ox * Math.sin(t) + oy * Math.cos(t)
    const bearing = ((Math.atan2(ex, ny) * 180) / Math.PI + 360) % 360
    return [{ id: i, label: `${length.toFixed(1)} m side, facing ${COMPASS[Math.round(bearing / 45) % 8]}`, length }]
  })
}

/** A new dormer: in the middle of the longest side that has none yet, or of the longest side when every side has one. */
export function newDormer(plan: Plan, roof: Roof): Dormer | null {
  const sides = dormerSides(plan, roof)
  if (!sides.length) return null
  const used = new Set((roof.dormers ?? []).map(d => d.edge))
  const free = sides.filter(s => !used.has(s.id))
  const side = (free.length ? free : sides).reduce((a, b) => (b.length > a.length + 1e-9 ? b : a))
  return { id: newId('dormer'), edge: side.id, at: 0.5, width: DORMER_WIDTH, type: 'gable', pitch: roof.pitch }
}

/** The width a new dormer starts at (m). */
export const DORMER_WIDTH = 1.8

/** The side of the roof a point on the plan is nearest (within `tol`, m), and how far along it (0 to 1). */
export function dormerSideAt(plan: Plan, roof: Roof, p: Vec2, tol: number): { edge: number; at: number; length: number } | null {
  const n = roof.pts.length
  let best: { edge: number; at: number; length: number; d: number } | null = null
  for (const s of dormerSides(plan, roof)) {
    const a = roof.pts[s.id]
    const b = roof.pts[(s.id + 1) % n]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)))
    const d = Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1])
    // A click inside the roof reaches its side a little further in than one outside it: the dormer stands on the roof.
    if (d <= tol && (!best || d < best.d)) best = { edge: s.id, at: t, length: s.length, d }
  }
  return best && { edge: best.edge, at: best.at, length: best.length }
}

/**
 * A dormer put down by a click on the plan (`p`, house frame): on the roof side nearest it, its middle
 * where the click was along that side (kept far enough from the corners for its width); null when
 * the click isn't near a side a dormer can stand on.
 */
export function dormerAtClick(plan: Plan, roof: Roof, p: Vec2, tol: number): Dormer | null {
  const side = dormerSideAt(plan, roof, p, tol)
  if (!side) return null
  const width = Math.min(DORMER_WIDTH, Math.max(0.6, side.length - 0.4))
  const half = width / 2 / side.length
  const at = Math.round(Math.min(1 - half, Math.max(half, side.at)) * 1000) / 1000
  return { id: newId('dormer'), edge: side.edge, at, width, type: 'gable', pitch: roof.pitch }
}

// ---------------------------------------------------------------------------
// Whether a dormer fits, and the roof pitch it needs when it doesn't.

/** The steepest roof the app looks to for a dormer that doesn't fit (°). */
const STEEPEST = 60

export type DormerFit = { fits: true } | { fits: false; why: string; pitch: number | null }

/**
 * Whether the roof builds this dormer, alone on it. One that doesn't fit (a shallow roof has too
 * little height over the wall line for its front wall and its own roof) says why, and the lowest
 * whole-degree pitch up to 60° at which the roof would take it as it is: null when none would.
 */
export function dormerFit(roof: Roof, d: Dormer): DormerFit {
  const at = (pitch: number) => roofGeometry({ ...roof, pitch, dormers: [d] })
  const g = at(roof.pitch)
  if (g.error || !g.issues?.length) return { fits: true }
  const why = g.issues[0].replace(/^Dormer \d+ is left out\. /, '')
  if (/gable end/.test(why)) return { fits: false, why, pitch: null }
  for (let p = Math.floor(roof.pitch) + 1; p <= STEEPEST; p++) {
    const t = at(p)
    if (!t.error && !t.issues?.length) return { fits: false, why, pitch: p }
  }
  return { fits: false, why, pitch: null }
}

/** What a dormer that doesn't fit says, plainly: that it isn't built, why, and the pitch that would take it. */
export function dormerMisfitText(roof: Roof, fit: Exclude<DormerFit, { fits: true }>, name = 'This dormer'): string {
  const pitch = `${Number(roof.pitch.toFixed(1))}°`
  if (fit.pitch !== null) return `${name} doesn’t fit at this roof’s ${pitch} pitch, so it isn’t built. A dormer this size needs a roof of at least ${fit.pitch}°: make the roof steeper, or the dormer narrower or its front wall lower.`
  if (/gable end/.test(fit.why)) return `${name} isn’t built: it’s on a gable end. Put it on a sloping side.`
  return `${name} doesn’t fit on its side of the roof at ${pitch}, or at any pitch up to ${STEEPEST}°, so it isn’t built. Make it narrower or its front wall lower, or move it along.`
}

// ---------------------------------------------------------------------------
// Placing one by a click: the roof's card arms it, the plan's next click on that roof's side puts it down.

export const useDormerPlace = create<{ roof: string | null }>(() => ({ roof: null }))
export const placeDormer = (roof: string | null) => useDormerPlace.setState({ roof })
