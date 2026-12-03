// Add and Dismiss for a suggested retaining wall, from the plan or the panel.

import type { Survey } from '../lib/survey'
import type { Heightfield } from '../lib/terrain'
import type { Vec2 } from '../lib/geom'
import { wallLength, type Plan, type Wall } from '../plan/model'
import { retainingProfile } from '../plan/retaining'
import { usePlan } from '../plan/store'
import { earthFrom, earthInputs } from '../plan/useEarthworks'
import { showToast } from '../safety/store'
import type { WallSuggestion } from './suggest'
import { addSuggestedWall, dismissSuggestion } from './walls'
import { joinNewWalls } from '../plan/retainJoin'
import { BENCH_PREFIX } from '../plan/platforms'

/**
 * What the toast says once a suggestion's walls are in: their height measured on the finished ground
 * worked out again with them in place (just as their panel and the strip measure it), not the
 * suggestion's estimate, and any return wall that came with it.
 */
export function addedText(plan: Plan, walls: Wall[], survey: Pick<Survey, 'origin' | 'boundary'>, natural: Heightfield | null): string {
  const main = walls.reduce((a, b) => (wallLength(b) > wallLength(a) ? b : a), walls[0])
  const returns = walls.filter(w => w !== main)
  const lengths = returns.map(w => `${wallLength(w).toFixed(1)} m`)
  // One suggestion that turns corners is one wall in pieces: said as its lengths "round the corner", not as "returns".
  const what = !returns.length ? 'Retaining wall' : returns.length === 1 ? 'An L-shaped retaining wall' : 'A retaining wall'
  const also = !returns.length ? '' : ` (${wallLength(main).toFixed(1)} m${lengths.map(l => ` + ${l}`).join('')} round the corner${returns.length > 1 ? 's' : ''})`
  if (!natural) return `${what} added there${also}. Its panel is open to change it.`
  const ground = earthFrom(natural, survey.boundary, earthInputs(plan, survey)).result.grid
  const held = Math.max(...walls.map(w => retainingProfile(w, plan, survey.origin, ground).maxHeight))
  return `${what} added there${also}, holding back up to ${held.toFixed(2)} m. Its panel is open to change it.`
}

/**
 * Add a suggested wall to the plan (one undo step), select it so its panel opens to change it (as
 * after drawing one, TI-20), and say so.
 */
export function addSuggestion(s: WallSuggestion, survey: Pick<Survey, 'origin' | 'boundary'>, natural: Heightfield | null) {
  const st = usePlan.getState()
  if (!st.plan) return
  const added = addSuggestedWall(st.plan, s, survey.origin)
  // Where it starts or ends on the end of a wall already there, holding back the same side, it joins it.
  const plan = joinNewWalls(added.plan, added.walls.map(w => w.id))
  const walls = added.walls.map(w => plan.walls.find(x => x.id === w.id) ?? w)
  st.commit(() => plan)
  const main = walls.length ? walls.reduce((a, b) => (wallLength(b) > wallLength(a) ? b : a), walls[0]) : null
  if (main) usePlan.getState().select({ type: 'wall', id: main.id })
  const after = usePlan.getState().plan
  showToast({
    text: walls.length ? addedText(plan, walls, survey, natural) : 'Retaining wall added there.',
    // Only while the wall is the last change, so Undo never takes back something else.
    undo: () => {
      if (usePlan.getState().plan === after) usePlan.getState().undo()
    },
  })
}

/** Turn a suggestion down (one undo step). */
export function dismissWall(s: WallSuggestion, origin: Vec2) {
  usePlan.getState().commit(p => dismissSuggestion(p, s, origin))
}

/**
 * The plan with every suggestion in `list` added as real retaining walls (FL-30): each one's
 * pieces, joined where they start or end on the end of another wall holding back the same side.
 */
export function withAllSuggestions(plan: Plan, list: Pick<WallSuggestion, 'path' | 'kind' | 'height' | 'step'>[], origin: Vec2): { plan: Plan; walls: Wall[] } {
  let next = plan
  const walls: Wall[] = []
  for (const s of list) {
    const r = addSuggestedWall(next, s, origin)
    next = r.plan
    walls.push(...r.walls)
  }
  next = joinNewWalls(next, walls.map(w => w.id))
  return { plan: next, walls: walls.map(w => next.walls.find(x => x.id === w.id) ?? w) }
}

/** What Add all says once the walls are in: how many, and how long together. */
export function addedAllText(n: number, walls: Pick<Wall, 'a' | 'b'>[]): string {
  const m = walls.reduce((t, w) => t + wallLength(w), 0)
  return `${n === 1 ? 'Added 1 retaining wall' : `Added ${n} retaining walls`}, ${m.toFixed(1)} m in all. Undo takes ${n === 1 ? 'it' : 'them all'} back.`
}

/** Add every suggested and implied wall on offer, as one undo step, and say how many. */
export function addAllSuggestions(list: WallSuggestion[], survey: Pick<Survey, 'origin'>) {
  const st = usePlan.getState()
  if (!st.plan || !list.length) return
  const { plan, walls } = withAllSuggestions(st.plan, list, survey.origin)
  if (!walls.length) return
  st.commit(() => plan)
  st.select(null)
  const after = usePlan.getState().plan
  showToast({
    text: addedAllText(list.length, walls),
    undo: () => {
      if (usePlan.getState().plan === after) usePlan.getState().undo()
    },
  })
}

/** The retaining wall whose level ground an open edge is the edge of (its id), from the edge's source. */
export const openEdgeWall = (s: Pick<WallSuggestion, 'source'>): string | null => {
  if (!s.source.startsWith(BENCH_PREFIX)) return null
  const rest = s.source.slice(BENCH_PREFIX.length)
  const i = rest.lastIndexOf(':')
  return i > 0 ? rest.slice(0, i) : null
}

/** The plan with a retaining wall's level ground sloped back to the natural ground at its open edges (or not). */
export function withWallSlopes(plan: Plan, wallId: string, slopes: boolean): Plan {
  return {
    ...plan,
    walls: plan.walls.map(w => {
      if (w.id !== wallId || !w.retain) return w
      const { slopes: _, ...rest } = w.retain
      return { ...w, retain: slopes ? { ...rest, slopes: true } : rest }
    }),
  }
}

/** Slope an open edge: its wall's level ground batters back to the natural ground (Retain.slopes). */
export function slopeOpenEdge(s: Pick<WallSuggestion, 'source'>) {
  const id = openEdgeWall(s)
  if (id) usePlan.getState().commit(p => withWallSlopes(p, id, true))
}
