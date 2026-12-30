// Where a new outdoor area's top goes, and which level it goes with. An area out in the yard
// starts from the natural ground under it, never from the house's floor: a slab or paving at the
// level that balances its own cut and fill, a deck just clear of the highest ground, a lawn or
// garden bed on the ground as it is. One that touches the house starts a step below the floor of
// the room it touches, and goes with that room's level; the rest go with the site. The area's
// card offers the same choices again (topChoices), and Level this area makes a lawn flat.

import { pointInPolygon, type Vec2 } from '../lib/geom'
import { buildingOutline, closestOnSegment, faceAround, planarFaces } from './geometry'
import {
  areaKind,
  areaTopRL,
  DECK_DEPTH,
  floorRL,
  houseWalls,
  levelById,
  SLAB_THICKNESS,
  sortedLevels,
  toSite,
  type Area,
  type AreaKind,
  type Placement,
  type Plan,
  type Room,
} from './model'
import { rlText } from '../shell/format'

/** A step down from a floor to an outdoor slab or deck that touches the house (m). */
export const AREA_STEP = 0.15

/** The gap left under a deck's frame over the highest ground under it, when it's out in the yard (m). */
const DECK_GAP = 0.15

/** How near the house's outside an area's edge has to come to touch it (m). */
const TOUCH = 0.3

/** A slab or lawn only steps down from a floor that is no higher than this above the ground where they meet (m): not an upper floor. */
const FLOOR_OVER_GROUND = 1.2

/** How finely the ground under an area, and its edge, is read (m). */
const STEP = 0.5

type Ground = { sample: (x: number, y: number) => number }

/** To 10 mm. */
const cm = (v: number) => Math.round(v * 100) / 100

/** The natural ground under an outline (house frame): its mean, lowest and highest; null with none read. */
export function groundUnderArea(pts: Vec2[], placement: Placement, origin: Vec2, natural: Ground): { mean: number; min: number; max: number } | null {
  if (pts.length < 3) return null
  const xs = pts.map(p => p[0])
  const ys = pts.map(p => p[1])
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  let sum = 0
  let n = 0
  let min = Infinity
  let max = -Infinity
  const read = (p: Vec2) => {
    const s = toSite(p, placement, origin)
    const z = natural.sample(s[0], s[1])
    if (!Number.isFinite(z)) return
    sum += z
    n++
    min = Math.min(min, z)
    max = Math.max(max, z)
  }
  // Across the inside on a grid, centred so a small area still gets read.
  const nx = Math.max(1, Math.ceil((x1 - x0) / STEP))
  const ny = Math.max(1, Math.ceil((y1 - y0) / STEP))
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const p: Vec2 = [x0 + ((i + 0.5) * (x1 - x0)) / nx, y0 + ((j + 0.5) * (y1 - y0)) / ny]
      if (pointInPolygon(p[0], p[1], pts)) read(p)
    }
  if (!n) for (const p of pts) read(p)
  if (!n) return null
  // The highest and lowest along the edge too: a deck must clear its corners.
  for (const p of pts) {
    const s = toSite(p, placement, origin)
    const z = natural.sample(s[0], s[1])
    if (Number.isFinite(z)) {
      min = Math.min(min, z)
      max = Math.max(max, z)
    }
  }
  return { mean: sum / n, min, max }
}

/** The top that balances an area's own cut and fill: a slab's (its bed at the mean ground), or a levelled lawn's. To 10 mm. */
export function balancedTop(kind: AreaKind, ground: { mean: number }): number {
  return cm(ground.mean + (kind === 'slab' ? SLAB_THICKNESS : 0))
}

/** A deck's top just clear of the highest ground under it: its frame and a gap. To 10 mm, up. */
export function clearTop(ground: { max: number }): number {
  return Math.ceil((ground.max + DECK_DEPTH + DECK_GAP) * 100 - 1e-6) / 100
}

/** The level and room an outline touches, where it meets the house. */
export interface AreaTouch {
  level: string
  /** The room it touches, when one of the level's rooms is there. */
  room: Room | null
}

/** Points every half metre or so along an outline's edges. */
function edgePoints(pts: Vec2[]): Vec2[] {
  const out: Vec2[] = []
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % pts.length]
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP))
    for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n])
  }
  return out
}

/** How far a point is from an outline's edge (0 inside it). */
function distTo(p: Vec2, ring: Vec2[]): number {
  if (pointInPolygon(p[0], p[1], ring)) return 0
  let best = Infinity
  for (let i = 0; i < ring.length; i++) best = Math.min(best, closestOnSegment(p, ring[i], ring[(i + 1) % ring.length]).dist)
  return best
}

/**
 * Which level's outside walls an outline (house frame) comes up against, and the room there.
 * The level showing wins when it's one of them, else the one it runs along furthest. For a slab or
 * lawn (`onGround`) only a floor near the ground there counts, not an upper floor over it.
 * Null when it's clear of the house.
 */
export function touchedLevel(plan: Plan, pts: Vec2[], showing: string, ground?: { at: (p: Vec2) => number; onGround: boolean }): AreaTouch | null {
  if (pts.length < 3) return null
  const along = edgePoints(pts)
  const found: { level: string; hits: Vec2[] }[] = []
  for (const l of sortedLevels(plan)) {
    const rings = buildingOutline(planarFaces(houseWalls(plan.walls.filter(w => w.level === l.id)))).outlines
    if (!rings.length) continue
    const hits = along.filter(p => rings.some(r => distTo(p, r) <= TOUCH))
    if (!hits.length) continue
    if (ground?.onGround) {
      const floor = floorRL(plan, l.id)
      const z = hits.map(ground.at).filter(Number.isFinite)
      if (z.length && floor - z.reduce((t, v) => t + v, 0) / z.length > FLOOR_OVER_GROUND) continue
    }
    found.push({ level: l.id, hits })
  }
  if (!found.length) return null
  const pick = found.find(f => f.level === showing) ?? found.reduce((a, b) => (b.hits.length > a.hits.length ? b : a))
  // The room whose walls are nearest where it meets the house.
  const faces = planarFaces(houseWalls(plan.walls.filter(w => w.level === pick.level))).filter(f => f.area > 0)
  const mid = pick.hits[Math.floor(pick.hits.length / 2)]
  let room: Room | null = null
  let best = Infinity
  for (const r of plan.rooms.filter(x => x.level === pick.level)) {
    const f = faceAround(r.at, faces)
    if (!f) continue
    const d = distTo(mid, f.pts)
    if (d < best) {
      best = d
      room = r
    }
  }
  return { level: pick.level, room }
}

/** What a room or level is called in "a step below the Living floor". */
function floorWords(plan: Plan, t: AreaTouch): string {
  const name = t.room?.name.trim() || levelById(plan, t.level)?.name || 'house'
  return /\bfloor$/i.test(name) ? `the ${name}` : `the ${name} floor`
}

/** The same in a card's narrow list, where the level after it must stay in sight: "A step below Living" (draw-19). */
const floorShort = (plan: Plan, t: AreaTouch): string => t.room?.name.trim() || floorWords(plan, t)

/** The fields a new area starts with, past its id, name, outline and kind. */
export interface NewAreaFields {
  level: string
  site?: true
  top?: number
  rl?: number
  /** What was chosen for its top and why, to say once it's drawn; null when there's nothing to say. */
  said: string | null
}

/**
 * Where a new area goes: which level it goes with, and its top (see the file's note). `showing` is
 * the level showing as it's drawn; `natural` the natural ground. With no ground under it, a slab
 * or deck starts at the showing level's floor, as before.
 */
export function newAreaFields(plan: Plan, kind: AreaKind, pts: Vec2[], showing: string, origin: Vec2, natural: Ground | null): NewAreaFields {
  const at = (p: Vec2) => {
    const s = toSite(p, plan.placement, origin)
    return natural ? natural.sample(s[0], s[1]) : NaN
  }
  const touch = touchedLevel(plan, pts, showing, natural ? { at, onGround: kind !== 'deck' } : undefined)
  const lowest = sortedLevels(plan)[0]?.id ?? showing
  const home = touch ? { level: touch.level } : { level: lowest, site: true as const }
  if (kind === 'garden') return { ...home, said: null }
  if (kind === 'driveway') return { ...home, top: 0, said: null }
  if (touch) {
    const top = floorRL(plan, touch.level) - AREA_STEP
    return { ...home, top: -AREA_STEP, said: `Its top is a step (${Math.round(AREA_STEP * 1000)} mm) below ${floorWords(plan, touch)}, at ${rlText(top)}. Change it on its card.` }
  }
  const g = natural ? groundUnderArea(pts, plan.placement, origin, natural) : null
  if (!g) return { level: showing, ...(home.site ? { site: true } : {}), top: 0, said: null }
  if (kind === 'deck') {
    const top = clearTop(g)
    return { ...home, rl: top, said: `Its top is at ${rlText(top)}, just clear of the highest ground under it. Change it on its card.` }
  }
  const top = balancedTop(kind, g)
  return { ...home, rl: top, said: `Its top is at ${rlText(top)}, where its own cut and fill balance. Change it on its card.` }
}

/** One of the tops an area's card offers. */
export interface TopChoice {
  id: 'step' | 'floor' | 'balance' | 'clear'
  label: string
  /** The top it gives (RL). */
  rl: number
  /** The fields that set it. */
  patch: Partial<Area>
}

/**
 * The tops an area's card offers: a step below the floor it touches, or level with it, for a slab or deck; the level
 * that balances its own cut and fill, for a slab or a levelled lawn; just clear of the ground, for a deck.
 */
export function topChoices(plan: Plan, a: Area, origin: Vec2, natural: Ground | null): TopChoice[] {
  const kind = areaKind(a)
  const out: TopChoice[] = []
  const at = (p: Vec2) => {
    const s = toSite(p, plan.placement, origin)
    return natural ? natural.sample(s[0], s[1]) : NaN
  }
  if (kind === 'slab' || kind === 'deck') {
    const touch = touchedLevel(plan, a.pts, a.level, natural ? { at, onGround: kind !== 'deck' } : undefined)
    if (touch) {
      const floor = floorRL(plan, touch.level)
      out.push({ id: 'step', label: `A step below ${floorShort(plan, touch)} (RL ${(floor - AREA_STEP).toFixed(2)})`, rl: floor - AREA_STEP, patch: stepPatch(plan, a, touch.level) })
      out.push({ id: 'floor', label: `Level with ${floorShort(plan, touch)} (RL ${floor.toFixed(2)})`, rl: floor, patch: stepPatch(plan, a, touch.level, 0) })
    }
  }
  const g = natural ? groundUnderArea(a.pts, plan.placement, origin, natural) : null
  if (g && (kind === 'slab' || kind === 'garden')) {
    const rl = balancedTop(kind, g)
    out.push({ id: 'balance', label: `Its cut and fill balance (RL ${rl.toFixed(2)})`, rl, patch: { rl } })
  }
  if (g && kind === 'deck') {
    const rl = clearTop(g)
    out.push({ id: 'clear', label: `Clear of the ground (RL ${rl.toFixed(2)})`, rl, patch: { rl } })
  }
  return out
}

/**
 * A step below a level's floor (or `step` below it), measured from that floor so it stays a step below it when the floor
 * moves: when the area goes with that level, or with the site. One that goes with another level
 * keeps going with it, at that RL.
 */
function stepPatch(plan: Plan, a: Pick<Area, 'level' | 'site'>, level: string, step = AREA_STEP): Partial<Area> {
  if (a.level === level || a.site) return { level, top: step ? -step : 0, rl: undefined }
  return { rl: Math.round((floorRL(plan, level) - step) * 1000) / 1000 }
}

/**
 * A new type for an area: its top starts again as a new one of that type would (newAreaFields),
 * keeping what it goes with. A lawn or bed follows the ground; a driveway keeps its levels.
 */
export function kindPatch(plan: Plan, a: Area, kind: AreaKind, origin: Vec2, natural: Ground | null): Partial<Area> {
  if (kind === 'garden') return { kind, rl: undefined }
  if (kind === 'driveway') return { kind }
  const f = newAreaFields(plan, kind, a.pts, a.level, origin, natural)
  if (!f.said) return { kind }
  if (f.rl !== undefined) return { kind, rl: f.rl }
  return { kind, ...stepPatch(plan, a, f.level) }
}

/** Which of the choices an area's top is at now, or null for a level of its own. */
export function chosenTop(plan: Plan, a: Area, choices: TopChoice[]): TopChoice | null {
  const now = areaTopRL(plan, a)
  return choices.find(c => Math.abs(c.rl - now) < 0.005) ?? null
}

/** An area's top typed as an RL: its own RL when it has one or goes with the site, else measured from its level's floor, as before. */
export function typedTop(plan: Plan, a: Area, rl: number): Partial<Area> {
  if (a.rl !== undefined || a.site) return { rl: Math.round(rl * 1000) / 1000 }
  return { top: Math.round((rl - floorRL(plan, a.level)) * 1000) / 1000 }
}

/**
 * Belongs with: the site (null) or a level. Nothing moves: an area given a level keeps its top
 * where it was, measured from that level's floor unless it has an RL of its own.
 */
export function belongsWith(plan: Plan, a: Area, level: string | null): Partial<Area> {
  if (level === null) return { site: true }
  const patch: Partial<Area> = { site: undefined, level }
  if (a.rl === undefined) patch.top = Math.round((areaTopRL(plan, a) - floorRL(plan, level)) * 1000) / 1000
  return patch
}
