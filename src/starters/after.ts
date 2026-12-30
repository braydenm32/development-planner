// What a house just put on the block runs into, for the message that says it went in: retaining
// walls that were kept and now run through it (roofs-interior-26), and the boundary, for a house
// added beside another (roofs-interior-35). Both starters and a fitted builder's plan use it.

import { closestOnRing, pointInPolygon, type Vec2 } from '../lib/geom'
import { houseWalls, isRetaining, sortedLevels, wallLength, type Plan, type Wall } from '../plan/model'
import { outsideLot } from '../plan/placement'
import { levelOutlines } from '../plan/roof'
import { usePlan } from '../plan/store'
import { selectOnPlan } from '../shell/useSite'
import type { StarterSite } from './place'

/** A floor this far above the lowest one (m) is a storey up: a wall in the yard can stand under it. */
const STOREY = 2
/** Less than this inside the outside walls (m), a retaining wall is against the house, not through it. */
const THROUGH = 0.3

/** The outside faces of the house that came in: the walls that weren't there before. */
function newOutlines(before: Plan, after: Plan, below = Infinity): Vec2[][] {
  const had = new Set(before.walls.map(w => w.id))
  const base = sortedLevels(after)[0]?.elevation ?? 0
  return after.levels.filter(l => l.elevation - base < below).flatMap(l => levelOutlines(houseWalls(after.walls).filter(w => w.level === l.id && !had.has(w.id))))
}

/** The retaining walls that were already there and now run through the house just put in. */
export function wallsThroughHouse(before: Plan, after: Plan): Wall[] {
  const rings = newOutlines(before, after, STOREY)
  const had = new Set(before.walls.map(w => w.id))
  const inHouse = (p: Vec2) => rings.some(r => pointInPolygon(p[0], p[1], r) && closestOnRing(p, r).dist > THROUGH)
  return after.walls.filter(w => {
    if (!isRetaining(w) || !had.has(w.id)) return false
    const n = Math.max(2, Math.ceil(wallLength(w) / 0.2))
    return Array.from({ length: n + 1 }, (_, i) => i / n).some(t => inHouse([w.a[0] + (w.b[0] - w.a[0]) * t, w.a[1] + (w.b[1] - w.a[1]) * t]))
  })
}

/** Whether the house just put in reaches over the boundary. */
export const houseOverBoundary = (before: Plan, after: Plan, site: StarterSite | null): boolean => !!site && outsideLot(newOutlines(before, after), after.placement, site.survey).any

/** The message's words for the retaining walls through the house, and its link, which picks them ready to move or delete; null when there are none. */
export function throughNote(before: Plan, after: Plan): { text: string; link: { label: string; go: () => void } } | null {
  const walls = wallsThroughHouse(before, after)
  if (!walls.length) return null
  const one = walls.length === 1
  return {
    text: one ? 'A retaining wall you kept runs through it.' : `${walls.length} retaining walls you kept run through it.`,
    link: {
      label: one ? 'Pick the wall' : 'Pick the walls',
      go: () => {
        const st = usePlan.getState()
        // Only those still there: one can have been deleted since.
        const left = walls.filter(w => st.plan?.walls.some(x => x.id === w.id))
        if (!left.length) return
        st.setTool('select')
        selectOnPlan(left[0].level, { type: 'wall', id: left[0].id })
        if (left.length > 1) st.selectMany(left.map(w => ({ type: 'wall' as const, id: w.id })))
      },
    },
  }
}

/** What a house added beside another says when it's over the line. */
export const OVER_BOUNDARY = 'It’s over the boundary: move it before you go on.'
