// Things drawn twice: a second stair lying on (nearly) the same footprint as another between the
// same two floors, a door, window or opening overlapping another in the same wall, and a wall lying
// along another on the same level. The plan draws each pair as one, so nobody sees them, but the
// estimate counts both. Retaining walls are left to their own checks.
// Pure, so the cards, the plan, Review › Checks and the toast when one is placed all say the same.

import { unionArea, signedArea, type Vec2 } from '../lib/geom'
import { isRetaining, levelById, OPENING_NAMES, wallLength, type Opening, type Plan, type Stair, type Wall } from './model'
import type { Selection } from './store'
import { STAIR_REACH, stairArrivalLevel, stairBottomLevel, stairLayout } from './stairs'

export type TwiceKind = 'stair' | 'opening' | 'wall'

export interface Twice {
  kind: TwiceKind
  /** The copy: the later one, or the one lying wholly along the other. */
  id: string
  /** The one it lies on. */
  of: string
  /** The level it's drawn on. */
  level: string
  /** It can go without losing anything: it lies wholly on the other, and (a wall) carries no doors or windows of its own. */
  removable: boolean
  /** What's wrong, in a sentence: "Two stairs from Living up to Entry lie on top of each other." */
  text: string
  /** Where it is (plan frame): the stair's outline, the opening's span, the wall's line. */
  pts: Vec2[]
}

/**
 * How much of the smaller stair the other must cover to be the same stair drawn twice. Two stairs
 * between the same floors can't share any space, so a quarter is plenty: a stair placed again a
 * step along from the first (a short stair, retried) covers less than half of it.
 */
const STAIR_COVER = 0.25
/** Two openings overlapping by less than this (m), across or up and down, only touch. */
const TOUCH = 0.05
/** Walls running side by side for less than this (m) only meet. */
const WALL_RUN = 0.3

const area = (pts: Vec2[]) => Math.abs(signedArea(pts))

/** The bottom and top of a stair as heights above the plan's zero (m). */
function stairEnds(plan: Plan, s: Stair): [number, number] {
  const z = (levelById(plan, s.level)?.elevation ?? 0) + s.base
  return [z, z + s.rise]
}

const levelName = (plan: Plan, id: string | undefined) => (id ? levelById(plan, id)?.name : undefined)

/** "from Living level up to Entry level", or nothing when an end isn't on a floor. */
function stairRoute(plan: Plan, s: Stair): string {
  const a = levelName(plan, stairBottomLevel(plan, s)?.id)
  const b = levelName(plan, stairArrivalLevel(plan, s)?.id)
  return a && b ? ` from ${a} up to ${b}` : ''
}

function stairsTwice(plan: Plan): Twice[] {
  const out: Twice[] = []
  const shapes = plan.stairs.map(s => ({ s, outline: stairLayout(s).outline, ends: stairEnds(plan, s) }))
  const taken = new Set<string>()
  for (let j = 1; j < shapes.length; j++) {
    const b = shapes[j]
    for (let i = 0; i < j; i++) {
      const a = shapes[i]
      if (taken.has(a.s.id)) continue
      if (Math.abs(a.ends[0] - b.ends[0]) >= STAIR_REACH || Math.abs(a.ends[1] - b.ends[1]) >= STAIR_REACH) continue
      const aa = area(a.outline)
      const ab = area(b.outline)
      const small = Math.min(aa, ab)
      if (small <= 0) continue
      const both = aa + ab - unionArea([a.outline, b.outline])
      if (both < STAIR_COVER * small) continue
      taken.add(b.s.id)
      out.push({
        kind: 'stair',
        id: b.s.id,
        of: a.s.id,
        level: b.s.level,
        removable: true,
        text: `Two stairs${stairRoute(plan, b.s)} lie on top of each other, and both are in the estimate.`,
        pts: b.outline,
      })
      break
    }
  }
  return out
}

/** An opening's span across its wall and up it: from, to (m along the wall) and bottom, top (m above the floor). */
const spanOf = (o: Opening) => ({ from: o.offset - o.width / 2, to: o.offset + o.width / 2, bottom: o.sill, top: o.sill + o.height })

const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0)

const kindWord = (o: Opening) => OPENING_NAMES[o.kind].toLowerCase()

function openingsTwice(plan: Plan): Twice[] {
  const out: Twice[] = []
  const walls = new Map(plan.walls.map(w => [w.id, w]))
  const byWall = new Map<string, Opening[]>()
  for (const o of plan.openings) byWall.set(o.wall, [...(byWall.get(o.wall) ?? []), o])
  const taken = new Set<string>()
  for (const [wallId, os] of byWall) {
    const w = walls.get(wallId)
    if (!w || os.length < 2) continue
    for (let j = 1; j < os.length; j++) {
      const b = os[j]
      const sb = spanOf(b)
      for (let i = 0; i < j; i++) {
        const a = os[i]
        if (taken.has(a.id)) continue
        const sa = spanOf(a)
        const across = overlap(sa.from, sa.to, sb.from, sb.to)
        if (across <= TOUCH || overlap(sa.bottom, sa.top, sb.bottom, sb.top) <= TOUCH) continue
        taken.add(b.id)
        // The same kind lying mostly on the other is the same one drawn twice; anything else just overlaps.
        const same = a.kind === b.kind && across >= 0.5 * Math.min(a.width, b.width)
        const where = levelName(plan, w.level)
        out.push({
          kind: 'opening',
          id: b.id,
          of: a.id,
          level: w.level,
          removable: same,
          text: same
            ? `Two ${kindWord(b)}s lie on top of each other in the same wall${where ? ` on ${where}` : ''}.`
            : `A ${kindWord(b)} overlaps a ${kindWord(a)} in the same wall${where ? ` on ${where}` : ''}.`,
          pts: [pointAt(w, sb.from), pointAt(w, sb.to)],
        })
        break
      }
    }
  }
  return out
}

function pointAt(w: Wall, t: number): Vec2 {
  const l = wallLength(w) || 1
  return [w.a[0] + ((w.b[0] - w.a[0]) * t) / l, w.a[1] + ((w.b[1] - w.a[1]) * t) / l]
}

/** How far wall `b` runs along wall `a` (m), when it lies within `a`'s thickness and parallel to it; 0 otherwise. */
function runAlong(a: Wall, b: Wall): number {
  const la = wallLength(a)
  const lb = wallLength(b)
  if (la < 0.01 || lb < 0.01) return 0
  const d: Vec2 = [(a.b[0] - a.a[0]) / la, (a.b[1] - a.a[1]) / la]
  const sin = Math.abs(((b.b[0] - b.a[0]) * d[1] - (b.b[1] - b.a[1]) * d[0]) / lb)
  if (sin > 0.02) return 0
  // Side by side within the thicker one's half thickness: their centrelines lie in the same wall.
  const reach = Math.max(a.thickness, b.thickness) / 2
  const off = (p: Vec2) => Math.abs(-(p[0] - a.a[0]) * d[1] + (p[1] - a.a[1]) * d[0])
  if (off(b.a) > reach || off(b.b) > reach) return 0
  const t = (p: Vec2) => (p[0] - a.a[0]) * d[0] + (p[1] - a.a[1]) * d[1]
  const tb0 = Math.min(t(b.a), t(b.b))
  const tb1 = Math.max(t(b.a), t(b.b))
  return Math.max(0, overlap(0, la, tb0, tb1))
}

function wallsTwice(plan: Plan): Twice[] {
  const out: Twice[] = []
  const walls = plan.walls.filter(w => !isRetaining(w))
  const holds = new Set(plan.openings.map(o => o.wall))
  const taken = new Set<string>()
  for (let j = 1; j < walls.length; j++) {
    for (let i = 0; i < j; i++) {
      const a = walls[i]
      const b = walls[j]
      if (a.level !== b.level || taken.has(a.id) || taken.has(b.id)) continue
      const run = runAlong(a, b)
      if (run < WALL_RUN) continue
      const la = wallLength(a)
      const lb = wallLength(b)
      // The copy is the one lying wholly along the other; the later one when both do. A wall with
      // doors or windows is kept over a bare one.
      const bIn = run >= lb - 0.02
      const aIn = run >= la - 0.02
      let copy = b
      let keep = a
      if ((aIn && !bIn) || (aIn && bIn && holds.has(b.id) && !holds.has(a.id))) [copy, keep] = [a, b]
      const whole = copy === b ? bIn : aIn
      taken.add(copy.id)
      const where = levelName(plan, copy.level)
      out.push({
        kind: 'wall',
        id: copy.id,
        of: keep.id,
        level: copy.level,
        removable: whole && !holds.has(copy.id),
        text: `Two walls lie along each other${where ? ` on ${where}` : ''} for ${run.toFixed(2)} m, and both are in the estimate.`,
        pts: [copy.a, copy.b],
      })
    }
  }
  return out
}

const kept = new WeakMap<Plan, Twice[]>()

/** Everything drawn twice in the plan: stairs, then doors and windows, then walls. Worked out once per plan. */
export function drawnTwice(plan: Plan): Twice[] {
  let out = kept.get(plan)
  if (!out) kept.set(plan, (out = [...stairsTwice(plan), ...openingsTwice(plan), ...wallsTwice(plan)]))
  return out
}

/** Whether this stair, door, window or wall is one of a pair drawn twice: the copy, or the one it lies on. */
export function twiceOf(plan: Plan, kind: TwiceKind, id: string): Twice | undefined {
  return drawnTwice(plan).find(t => t.kind === kind && (t.id === id || t.of === id))
}

/** The selection that picks a copy. */
export const twiceSelection = (t: Twice): Selection => ({ type: t.kind, id: t.id })

/** Take the copy away (the stair, the opening, or the wall, which carries none). */
export function removeCopy(plan: Plan, t: Twice): Plan {
  if (t.kind === 'stair') return { ...plan, stairs: plan.stairs.filter(s => s.id !== t.id) }
  if (t.kind === 'opening') return { ...plan, openings: plan.openings.filter(o => o.id !== t.id) }
  return { ...plan, walls: plan.walls.filter(w => w.id !== t.id), openings: plan.openings.filter(o => o.wall !== t.id) }
}

/** What the toast says when one is placed on another. */
export function placedWords(t: Twice, plan: Plan): string {
  if (t.kind === 'stair') return 'That’s on top of another stair.'
  if (t.kind === 'wall') return 'That’s along another wall.'
  const o = plan.openings.find(x => x.id === t.id)
  const other = plan.openings.find(x => x.id === t.of)
  return `That’s on top of another ${other ? kindWord(other) : o ? kindWord(o) : 'opening'}.`
}

/** The pairs `after` has that `before` didn't, made by something just placed (a copy new since `before`). */
export function newlyTwice(before: Plan, after: Plan): Twice[] {
  if (before === after) return []
  const had = new Set([...before.stairs.map(s => s.id), ...before.openings.map(o => o.id), ...before.walls.map(w => w.id)])
  return drawnTwice(after).filter(t => !had.has(t.id) || !had.has(t.of))
}

/** The middle of where it is (plan frame). */
export function twiceAt(t: Twice): Vec2 {
  if (t.pts.length <= 2) {
    const [a, b] = [t.pts[0], t.pts[t.pts.length - 1]]
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  }
  const xs = t.pts.map(p => p[0])
  const ys = t.pts.map(p => p[1])
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
}
