// What a window or glass door looks out at. One in a wall that another level is built against
// (split levels share the wall where they meet) would look into that level's floor or rooms, and
// one whose wall has the ground banked up outside it would look into the earth. Neither is
// stopped: the card and the plan say why, and the person decides.

import { pointInPolygon, type Vec2 } from '../lib/geom'
import { earthAgainstWall } from './keyNumbers'
import { floorRL, FLOOR_STRUCTURE, houseWalls, wallDir, type Opening, type Plan, type Wall } from './model'
import { isGlassDoor } from './openingStyles'
import type { RetainingProfile } from './retaining'
import { levelRings } from './storeys'

export interface Outlook {
  why: 'level' | 'ground'
  /** The level built against it (why = 'level'). */
  level?: string
  text: string
}

/** How far past the wall's face the other side is looked at (m). */
const PAST = 0.2
/** Overlaps smaller than this (m) don't count. */
const SLACK = 0.05

const mm = (m: number) => `${Math.round(m * 1000)} mm`

/** Whether the opening lets light through: a window, or a glass door. */
export const seesOut = (o: Opening): boolean => o.kind === 'window' || isGlassDoor(o)

/** Points just past each face of the wall along the opening's width, by side (+1 left of the wall, -1 right). */
function besideOpening(w: Wall, o: Opening): { side: 1 | -1; pts: Vec2[] }[] {
  const d = wallDir(w)
  const n: Vec2 = [-d[1], d[0]]
  const off = w.thickness / 2 + PAST
  const steps = Math.max(2, Math.ceil(o.width / 0.3))
  const along: Vec2[] = []
  for (let i = 0; i <= steps; i++) {
    const t = o.offset - o.width / 2 + 0.05 + ((o.width - 0.1) * i) / steps
    along.push([w.a[0] + d[0] * t, w.a[1] + d[1] * t])
  }
  return ([1, -1] as const).map(side => ({ side, pts: along.map(p => [p[0] + n[0] * off * side, p[1] + n[1] * off * side] as Vec2) }))
}

const inside = (p: Vec2, rings: Vec2[][]) => rings.some(r => pointInPolygon(p[0], p[1], r))

/**
 * Why a window or glass door can't see out, or null when it can (or it isn't one). `ground` gives
 * the finished ground at a plan point, with the retaining walls' held-back earth, for the earth
 * check; without it only the other levels are looked at.
 */
export function openingOutlook(plan: Plan, o: Opening, ground?: { at: (p: Vec2) => number; retained?: RetainingProfile[] }): Outlook | null {
  if (!seesOut(o)) return null
  const w = plan.walls.find(x => x.id === o.wall)
  if (!w || !houseWalls([w]).length) return null
  const own = levelRings(plan, w.level)
  const floor = floorRL(plan, w.level)
  const bottom = floor + o.sill
  const top = bottom + o.height
  const what = o.kind === 'window' ? 'window' : 'glass door'
  // The outside: whichever side isn't in its own level's rooms (both, for a wall standing on its own).
  const sides = besideOpening(w, o).filter(s => !s.pts.some(p => inside(p, own)))

  for (const l of plan.levels) {
    if (l.id === w.level) continue
    const rings = levelRings(plan, l.id)
    if (!rings.length) continue
    // The other level's floor (with what holds it up) to its ceiling, against the opening's height.
    const lf = floorRL(plan, l.id)
    // Half its height or more: a window whose sill just dips below a lower level's ceiling still sees out over it.
    if (Math.min(top, lf + l.height) - Math.max(bottom, lf - FLOOR_STRUCTURE) < Math.max(SLACK, o.height / 2)) continue
    if (!sides.some(s => s.pts.some(p => inside(p, rings)))) continue
    return {
      why: 'level',
      level: l.id,
      text: `${l.name} is built against the other side of this wall (its floor is at RL ${lf.toFixed(2)}), so this ${what} would look into that level, not outside. Move it to a wall with open air outside, or use a skylight.`,
    }
  }

  if (ground && w.kind === 'external' && sides.length) {
    // earthAgainstWall looks just past both faces of the stretch of wall it's given: here the opening's own width.
    const d = wallDir(w)
    const at = (t: number): Vec2 => [w.a[0] + d[0] * t, w.a[1] + d[1] * t]
    const piece = { ...w, a: at(o.offset - o.width / 2 + 0.05), b: at(o.offset + o.width / 2 - 0.05) }
    const earth = earthAgainstWall(piece, floor, ground.at, ground.retained ?? [])
    if (earth > o.sill + SLACK) {
      const foot = o.kind === 'window' ? `its sill at ${mm(o.sill)}` : 'its foot at the floor'
      return {
        why: 'ground',
        text: `The ground outside comes up to ${mm(earth)} above the floor, over ${foot}, so this ${what} would look into the earth. Move it, or cut the ground back clear of it.`,
      }
    }
  }
  return null
}

/** Every window and glass door that can't see out, by opening id. */
export function blindOpenings(plan: Plan, ground?: { at: (p: Vec2) => number; retained?: RetainingProfile[] }): Map<string, Outlook> {
  const out = new Map<string, Outlook>()
  for (const o of plan.openings) {
    const v = openingOutlook(plan, o, ground)
    if (v) out.set(o.id, v)
  }
  return out
}

