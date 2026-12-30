// Trying the suggested boundary walls out before saying they work. A slope can slip round the end
// of a wall and still come too near the boundary, so the walls suggested to keep earth off a
// boundary are put in, with every other wall on offer (as Add all does), and "Earthworks clear of
// the boundary" is measured again as Review › Checks measures it; where it still fails, their ends
// are run on 0.5, 1, then 1.5 m, and the first that passes is what's suggested. Where none does,
// the house is tried further from that boundary, half a metre at a time, to say how far would.
//
// Pure, and a piece at a time (tryBoundary is a generator), so the earthworks worker can put a
// change's own cut and fill first (src/plan/earthAside.ts). ./addHeights.ts says when.

import { worksToBoundary } from '../checks/measure'
import type { CheckTree } from '../checks/types'
import { pathLength, pointInPolygon, signedArea, type Vec2 } from '../lib/geom'
import type { Survey } from '../lib/survey'
import type { Heightfield } from '../lib/terrain'
import type { Plan } from '../plan/model'
import { moveHouse } from '../plan/moveHouse'
import { earthFrom, earthInputs, type Earth } from '../plan/useEarthworks'
import { withAllSuggestions } from './actions'
import { boundaryCrossings } from './counted'
import { edgeNames, longestRun, WORKS_CLEARANCE, type WallSuggestion } from './suggest'
import { clipSuggestions, keepOutOf, planWallSuggestions, type SuggesterSettings } from './walls'

/** How far the ends are run on, in turn (m). */
const RUN_ON = [0.5, 1, 1.5]
/** The house is tried this much further from the boundary at a time, and no further than this (m). */
const MOVE_STEP = 0.5
const MOVE_MOST = 5

export interface BoundaryTry {
  /** With the walls in, the earthworks keep clear of the side and rear boundaries: the check passes. */
  passes: boolean
  /** The earth slopes still reach a boundary the check leaves out (the street side). */
  reaches: boolean
  /** The walls whose ends are run on, by key: their longer path, and by how much (m). */
  longer: { key: string; path: Vec2[]; by: number }[]
  /** Where none passes: the nearest the works still come (m), to which side, and how far to move the house, which way. */
  left: { d: number; edge: string; move: { by: number; way: string } | null } | null
}

export interface BoundaryAsk {
  plan: Plan
  /** Every wall on offer, as Retaining walls lists them. */
  list: WallSuggestion[]
  trees: CheckTree[]
  suggester: SuggesterSettings
}

/** A wall suggested to keep earth off a boundary. */
export const forBoundary = (s: WallSuggestion) => s.rule === 'boundary' || s.rule === 'clearance'

const clear = (w: { d: number } | null) => !w || w.d > WORKS_CLEARANCE

/** A path with both ends run straight on by `by` m, stopping inside the block. */
function runOn(path: Vec2[], by: number, boundary: Vec2[]): Vec2[] {
  const end = (p: Vec2, from: Vec2): Vec2 => {
    const l = Math.hypot(p[0] - from[0], p[1] - from[1])
    if (l < 1e-9) return p
    const u: Vec2 = [(p[0] - from[0]) / l, (p[1] - from[1]) / l]
    let out = p
    for (let s = 0.1; s < by + 1e-9; s += 0.1) {
      const q: Vec2 = [p[0] + u[0] * s, p[1] + u[1] * s]
      if (!pointInPolygon(q[0], q[1], boundary)) break
      out = q
    }
    return [Math.round(out[0] * 1000) / 1000, Math.round(out[1] * 1000) / 1000]
  }
  return [end(path[0], path[1]), ...path.slice(1, -1), end(path[path.length - 1], path[path.length - 2])]
}

/** A suggestion with a new path: its longest run and its face go with it. */
export function withPath(s: WallSuggestion, path: Vec2[]): WallSuggestion {
  const [a, b] = longestRun(path)
  return { ...s, path, a, b, face: (s.face * pathLength(path)) / Math.max(1e-9, pathLength(s.path)) }
}

/** The boundary walls with their ends run on, kept off driveways, garage fronts, the house and the walls already there. */
function longerWalls(list: WallSuggestion[], by: ReadonlyMap<string, number>, earth: Earth, boundary: Vec2[]): WallSuggestion[] {
  return list.map(s => {
    const m = by.get(s.key)
    if (!m) return s
    // What's left of it once clipped: the piece the suggestion itself is on.
    const pieces = clipSuggestions([withPath(s, runOn(s.path, m, boundary))], keepOutOf(earth))
    return pieces.sort((p, q) => pathLength(q.path) - pathLength(p.path))[0] ?? s
  })
}

/** Put the walls on offer in and measure; with their ends run on until the check passes. */
function* tryWalls(plan: Plan, list: WallSuggestion[], earth: Earth, survey: Survey, natural: Heightfield): Generator<void, { walls: WallSuggestion[]; by: Map<string, number>; works: { d: number; edge: number } | null; earth: Earth }> {
  const offered = list.filter(s => s.edge !== 'open')
  const ours = offered.filter(forBoundary)
  const put = (by: Map<string, number>) => {
    const walls = longerWalls(offered, by, earth, survey.boundary)
    const next = offered.length ? withAllSuggestions(plan, walls, survey.origin).plan : plan
    const ground = offered.length ? earthFrom(natural, survey.boundary, earthInputs(next, survey)) : earth
    return { walls, by, works: worksToBoundary(next, survey, ground), earth: ground }
  }
  const asFound = put(new Map())
  if (clear(asFound.works) || !ours.length) return asFound
  for (const m of RUN_ON) {
    yield
    const got = put(new Map(ours.map(s => [s.key, m])))
    if (!clear(got.works)) continue
    // It passes: a wall that needn't be longer isn't.
    let kept = got
    for (const s of ours.length > 1 ? ours : []) {
      yield
      const by = new Map(kept.by)
      by.delete(s.key)
      const less = put(by)
      if (clear(less.works)) kept = less
    }
    return kept
  }
  // None passes: no longer than it was found, as a longer one would cost more and still fail.
  return asFound
}

/** Try the walls on offer, then (where none passes) the house further away. Yields between tries. */
export function* tryBoundary(a: BoundaryAsk, survey: Survey, natural: Heightfield, earth: Earth): Generator<void, BoundaryTry> {
  const { plan, list } = a
  const got = yield* tryWalls(plan, list, earth, survey, natural)
  const passes = clear(got.works)
  const longer = passes ? got.walls.filter(s => got.by.has(s.key)).map(s => ({ key: s.key, path: s.path, by: got.by.get(s.key)! })) : []
  const reaches = boundaryCrossings(plan, got.earth, survey).counted.boundaryEdges.length > 0
  if (passes) return { passes, reaches, longer, left: null }

  // No wall does it: how far from that boundary the house has to be, with the walls it'd be offered there.
  const { d, edge } = got.works!
  const { boundary } = survey
  const p = boundary[edge]
  const q = boundary[(edge + 1) % boundary.length]
  const l = Math.hypot(q[0] - p[0], q[1] - p[1])
  const turn = signedArea(boundary) > 0 ? 1 : -1
  const inward: Vec2 = [(-turn * (q[1] - p[1])) / l, (turn * (q[0] - p[0])) / l]
  const names = edgeNames(boundary)
  const way = OPPOSITE[names[edge]] ?? 'away from it'
  let move: { by: number; way: string } | null = null
  for (let by = MOVE_STEP; by < MOVE_MOST + 1e-9 && !move; by += MOVE_STEP) {
    yield
    const to = { ...plan.placement, e: plan.placement.e + inward[0] * by, n: plan.placement.n + inward[1] * by }
    const moved = moveHouse(plan, to, survey).plan
    const ground = earthFrom(natural, boundary, earthInputs(moved, survey))
    const there = yield* tryWalls(moved, planWallSuggestions(moved, survey, ground, a.trees, a.suggester), ground, survey, natural)
    if (clear(there.works)) move = { by, way }
  }
  return { passes, reaches, longer, left: { d, edge: names[edge], move } }
}

const OPPOSITE: Record<string, string> = { north: 'south', south: 'north', east: 'west', west: 'east', 'north-east': 'south-west', 'south-west': 'north-east', 'north-west': 'south-east', 'south-east': 'north-west' }

/** Run it to the end in one go. */
export function boundaryTried(a: BoundaryAsk, survey: Survey, natural: Heightfield, earth: Earth): BoundaryTry {
  const it = tryBoundary(a, survey, natural, earth)
  for (;;) {
    const r = it.next()
    if (r.done) return r.value
  }
}

const metres = (v: number) => `${Number(v.toFixed(1))} m`

/** What still comes too near, and what would fix it, in words. */
export function leftWords(left: NonNullable<BoundaryTry['left']>): string {
  const near = left.d < 0.01 ? 'reach it' : `come within ${left.d.toFixed(2)} m, and more than ${WORKS_CLEARANCE} m is needed`
  const fix = left.move
    ? `Move the house about ${metres(left.move.by)} ${left.move.way} under Design › Ground › Place, where it can be kept clear`
    : `Moving the house up to ${MOVE_MOST} m away at this floor level isn’t enough either: try another floor level under Design › Ground › Place`
  return `the earthworks still ${near}. ${fix}`
}

/** A boundary wall's one line once it's been tried: that it clears it, how much longer it runs to, or that it doesn't and what would. */
export function triedWhy(s: WallSuggestion, t: BoundaryTry): string {
  const holds = 'wall here holds it back'
  if (!s.why.includes(holds)) return s.why
  // Another side's trouble isn't this wall's.
  if (t.left && !s.why.includes(`the ${t.left.edge} boundary`)) return s.why
  if (t.left) return s.why.replace(holds, `wall here isn’t enough: ${leftWords(t.left)}`)
  if (t.reaches) return s.why
  const by = t.longer.find(x => x.key === s.key)?.by
  return s.why.replace(holds, `wall here${by ? `, run ${metres(by)} past each end,` : ''} keeps it ${s.rule === 'boundary' ? 'inside' : 'clear'}`)
}
