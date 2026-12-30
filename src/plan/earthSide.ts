// The earth side of a retaining wall the house stands on, worked out from the levels either side.
//
// A run of retaining walls is drawn holding the earth on one side all the way round, which is right
// for one or two of the four round a garage dug into a slope and wrong for the rest. Once a house wall
// stands on one (./wallOnRetaining.ts) both levels are known: the house's pad (or the ground under a
// raised floor) on the inside, the ground on the outside. The higher side is the earth side.
//
// It's worked out when a house wall is put there, however it's put there (the tick, drawing, a
// rectangle room, a drag), as part of the same undo step: usePlan runs sidesForNewHouse on every
// change, as it does roomsForNewSpaces. Nothing is worked out on opening a plan, or when a floor or
// the ground changes later; the wall's card offers it then. A side the owner picked (Retain.sideBy
// 'hand') is never touched except by that button.

import { pointInPolygon, type Vec2 } from '../lib/geom'
import type { Platform } from '../lib/earthworks'
import type { Heightfield } from '../lib/terrain'
import { gradingPlatforms } from '../grading/model'
import { isRetaining, padLevelOf, toSite, wallDir, wallLength, type Plan, type Retain, type Wall } from './model'
import { BENCH_PREFIX, earthworksPlatforms, isPadId, isPiersId } from './platforms'
import { otherSide, retainingProfile, uphillSide, type Side } from './retaining'
import { seatAlong, wallsOnTop } from './wallOnRetaining'

/** Sides closer in level than this (m) are level: the slope of the ground decides. */
const LEVEL = 0.05
/** Earth this high (m) or more on the other side of part of a wall wants a wall of its own. */
const SPLIT_HEIGHT = 0.3
/** How far off each face the levelled ground is looked for (m): past the house wall's own outer skin. */
const LOOK = 0.35
/** The ends of a wall aren't read this far in (m): the walls turning off them are there. */
const ENDS = 0.3
/** House wall newly standing on this much more of a wall (m) has been put there; less is a nudge or a wall cut in two. */
const PUT_THERE = 0.3

/** The part of a wall whose earth is on its other side, when it's high enough to matter. */
export interface OtherWay {
  /** The most it's higher by (m), and the length of wall it's higher along (m). */
  height: number
  length: number
  /** The end of the wall it's at; null part way along. */
  end: 'a' | 'b' | null
}

export interface EarthSide {
  /** The earth side; null when nothing says (level ground, level floor). */
  side: Side | null
  /** What said so: the levels either side, or, where those are level or the inside isn't known yet, the natural slope. */
  by: 'levels' | 'slope'
  other: OtherWay | null
}

interface SideGround {
  origin: Vec2
  natural: Heightfield
}

/** The open project's natural ground, as the app built it (src/safety/flows.ts setOpenSite); null without one. */
let site: SideGround | null = null
export function setSideGround(g: SideGround | null) {
  site = g
}

let held = false
/** Change the plan with every earth side left as it is: a plan put back or brought in is as it was saved. */
export function sidesAsSaved(change: () => void) {
  const was = held
  held = true
  try {
    change()
  } finally {
    held = was
  }
}

const covers = (p: Platform, q: Vec2): boolean => {
  if (p.cells) {
    const { cell, x0, y0, rows } = p.cells
    const i = Math.floor((q[0] - x0) / cell)
    const j = Math.floor((q[1] - y0) / cell)
    if (rows.some(([r, i0, i1]) => r === j && i >= i0 && i <= i1)) return true
  }
  return p.include.some(r => pointInPolygon(q[0], q[1], r)) && !p.exclude.some(r => pointInPolygon(q[0], q[1], r))
}

const isHouse = (p: Platform) => isPadId(p.id) || isPiersId(p.id)

/**
 * The ground levelled for the plan, the one that wins where they meet first: the house's, then slabs
 * and levelled gardens, then painted ground. Not the level ground beside retaining walls, which
 * follows from their earth sides, nor sloping drives.
 */
function levelled(plan: Plan, origin: Vec2): Platform[] {
  const all = [...earthworksPlatforms(plan, origin), ...gradingPlatforms(plan, origin)].filter(p => !p.ramp && !p.id?.startsWith(BENCH_PREFIX))
  const rank = (p: Platform) => (isPadId(p.id) ? 0 : isPiersId(p.id) ? 1 : p.soft ? 3 : 2)
  return all.sort((a, b) => rank(a) - rank(b))
}

/** Points along a wall, clear of its ends, `LOOK` off one face, in the survey's local frame. */
function lookPoints(w: Wall, side: Side, at: number[], plan: Plan, origin: Vec2): Vec2[] {
  const d = wallDir(w)
  const off = (w.thickness / 2 + LOOK) * (side === 'left' ? 1 : -1)
  return at.map(s => toSite([w.a[0] + d[0] * s - d[1] * off, w.a[1] + d[1] * s + d[0] * off], plan.placement, origin))
}

/** Is the house on either side of the wall, along half of it or more? */
function houseBeside(w: Wall, plan: Plan, origin: Vec2, platforms: Platform[]): boolean {
  const len = wallLength(w)
  const at = [0.15, 0.3, 0.5, 0.7, 0.85].map(f => f * len)
  const house = platforms.filter(isHouse)
  return (['left', 'right'] as const).some(s => lookPoints(w, s, at, plan, origin).filter(q => house.some(p => covers(p, q))).length >= 3)
}

/**
 * The plan as it will be once the house stands all round a ring of retaining walls: until the house's
 * own walls close, the ring is the only thing that says which side its inside is.
 */
function ringClosed(plan: Plan, w: Wall): Plan {
  const levels = new Set(wallsOnTop(plan, w.id).map(h => h.level))
  if (!levels.size) return plan
  return {
    ...plan,
    walls: plan.walls.map((r): Wall => {
      if (!isRetaining(r)) return r
      const level = [padLevelOf(plan, r), r.level].find(l => levels.has(l))
      return level === undefined ? r : { id: r.id, level, a: r.a, b: r.b, thickness: r.thickness, kind: 'external' }
    }),
  }
}

/** Levels typed for a side as RLs (not worked out from a height, asked for or picked with the side) are finished levels too. */
function typedLevel(r: Retain | undefined, side: Side): number | undefined {
  if (!r || r.askedHeight !== undefined || (r.filledSide && side === r.high)) return undefined
  const v = side === r.high ? r.highLevel : r.lowLevel
  return typeof v === 'number' ? v : undefined
}

/** Which side of a retaining wall the earth is on, by the finished levels either side (see the top of this file). */
export function earthSideOf(w: Wall, plan: Plan, origin: Vec2, natural: Heightfield, platforms = levelled(plan, origin)): EarthSide {
  let ground = platforms
  let known = houseBeside(w, plan, origin, ground)
  if (!known) {
    const ring = ringClosed(plan, w)
    if (ring !== plan) {
      const g = levelled(ring, origin)
      if (houseBeside(w, plan, origin, g)) {
        ground = g
        known = true
      }
    }
  }
  const slope = () => uphillSide(w, plan, origin, natural)
  if (!known) return { side: slope(), by: 'slope', other: null }

  const len = wallLength(w)
  const all = retainingProfile({ ...w, retain: undefined }, plan, origin, natural).samples
  const inner = all.filter(x => x.s >= ENDS && x.s <= len - ENDS)
  const samples = inner.length > 1 ? inner : all
  const finished = (side: Side): number[] => {
    const typed = typedLevel(w.retain, side)
    return lookPoints(w, side, samples.map(x => x.s), plan, origin).map((q, i) => {
      const nat = samples[i][side]
      const p = ground.find(g => covers(g, q))
      if (typed !== undefined && !(p && isHouse(p))) return typed
      if (!p) return nat
      // Ground that's only filled up, or only cut down, to its level stays where it's past it already.
      if (p.cut === false) return Math.max(nat, p.level)
      return p.fill ? p.level : Math.min(nat, p.level)
    })
  }
  const left = finished('left')
  const right = finished('right')
  const lean = left.map((z, i) => z - right[i])
  const most = { left: Math.max(0, ...lean), right: Math.max(0, ...lean.map(x => -x)) }
  if (Math.max(most.left, most.right) < LEVEL) return { side: slope(), by: 'slope', other: null }
  // The side with the higher earth to hold; about as high as each other, the one that holds more of it.
  const sum = lean.reduce((t, x) => t + x, 0)
  const side: Side = Math.abs(most.left - most.right) > 0.01 ? (most.left > most.right ? 'left' : 'right') : sum >= 0 ? 'left' : 'right'
  return { side, by: 'levels', other: otherWay(samples.map(x => x.s), side === 'left' ? lean.map(x => -x) : lean, len) }
}

/** The stretch where the other side is higher, from how much higher it is at each point along the wall. */
function otherWay(at: number[], higher: number[], len: number): OtherWay | null {
  const height = Math.max(...higher)
  if (height < SPLIT_HEIGHT) return null
  const on = higher.map(h => h > LEVEL)
  const step = len / Math.max(1, Math.round(len / Math.max(1e-6, at[1] - at[0])))
  const mean = at.reduce((t, s, i) => (on[i] ? t + s : t), 0) / on.filter(Boolean).length
  return { height, length: Math.min(len, on.filter(Boolean).length * step), end: on[0] === on[on.length - 1] ? null : mean < len / 2 ? 'a' : 'b' }
}

/**
 * What a wall holds once its earth is on `side`. The house's own pad meets it on the inside and the
 * ground outside is left as it is, so it needs no levels of its own. A top and slopes it was given stay,
 * and so does an RL typed for a side of it, on that side. A height typed for the earth that was on the
 * other side goes with it.
 */
function turned(was: Retain | undefined, side: Side): Retain {
  if (!was) return { high: side, sideBy: 'house' }
  if (was.high === side) return { ...was, sideBy: 'house' }
  const next: Retain = { high: side, sideBy: 'house' }
  if (was.pad !== undefined) next.pad = was.pad
  if (was.top !== undefined) next.top = was.top
  if (was.slopes) next.slopes = true
  // What was the low side is the earth side now, and the other way round.
  const highTyped = typedLevel(was, side)
  const lowTyped = typedLevel(was, otherSide(side))
  if (highTyped !== undefined) Object.assign(next, { highLevel: highTyped, ...(was.lowBench !== undefined ? { highBench: was.lowBench } : {}) })
  if (lowTyped !== undefined) Object.assign(next, { lowLevel: lowTyped, ...(was.highBench !== undefined ? { lowBench: was.highBench } : {}) })
  return next
}

/** The plan with these walls' earth sides worked out. Where nothing says which side, a wall keeps the one it has. */
function withSides(plan: Plan, ids: Set<string>, g: SideGround): Plan {
  if (!ids.size) return plan
  const platforms = levelled(plan, g.origin)
  return {
    ...plan,
    walls: plan.walls.map(w => {
      if (!ids.has(w.id)) return w
      const found = earthSideOf(w, plan, g.origin, g.natural, platforms).side ?? w.retain?.high ?? 'left'
      return { ...w, retain: turned(w.retain, found) }
    }),
  }
}

/** Work out one wall's earth side because it was asked for: over a side picked by hand too. */
export const workOutSide = (plan: Plan, id: string, origin: Vec2, natural: Heightfield): Plan => withSides(plan, new Set([id]), { origin, natural })

/** How much of a retaining wall house walls stand on (m). */
function coveredLength(r: Wall, on: Wall[]): number {
  const spans = on.map(h => seatAlong(r, h)).filter((s): s is [number, number] => !!s).sort((p, q) => p[0] - q[0])
  let covered = 0
  let at = 0
  for (const [t0, t1] of spans) {
    covered += Math.max(0, t1 - Math.max(t0, at))
    at = Math.max(at, t1)
  }
  return covered
}

/**
 * `after`, with the earth side worked out for each retaining wall a house wall has just been put on
 * since `before`; and again for one worked out before the house's inside was known, once its walls
 * close. A retaining wall drawn in this same change keeps the side it was drawn with (its card asks),
 * and so does one whose side was picked by hand.
 */
export function sidesForNewHouse(before: Plan, after: Plan): Plan {
  if (!site || held || before.walls === after.walls) return after
  const g = site
  const was = new Map(before.walls.filter(isRetaining).map(w => [w.id, w]))
  if (!was.size) return after
  const ids = new Set<string>()
  let grounds: [Platform[], Platform[]] | null = null
  for (const r of after.walls) {
    const r0 = was.get(r.id)
    if (!r0 || !isRetaining(r) || r.retain?.sideBy === 'hand') continue
    const on = wallsOnTop(after, r.id)
    if (!on.length) continue
    const on0 = wallsOnTop(before, r.id)
    const isNew = on.some(h => !on0.some(x => x.id === h.id)) && coveredLength(r, on) - coveredLength(r0, on0) >= PUT_THERE
    if (isNew) {
      ids.add(r.id)
      continue
    }
    if (r.retain?.sideBy !== 'house') continue
    grounds ??= [levelled(before, g.origin), levelled(after, g.origin)]
    if (!houseBeside(r0, before, g.origin, grounds[0]) && houseBeside(r, after, g.origin, grounds[1])) ids.add(r.id)
  }
  return withSides(after, ids, g)
}

/**
 * The plan with every side that was worked out from the house worked out again: for the questions that
 * come straight after placing its walls and settle its levels (where the first floor sits, and how a
 * new floor is built). With `level`, only the walls that level's house walls stand on.
 */
export function sidesAgain(plan: Plan, level?: string): Plan {
  if (!site) return plan
  const ids = plan.walls.filter(w => isRetaining(w) && w.retain?.sideBy === 'house' && wallsOnTop(plan, w.id).some(h => level === undefined || h.level === level)).map(w => w.id)
  return withSides(plan, new Set(ids), site)
}
