// Each levelled thing's edge choice (Design › Ground › Levelling): how its level ground meets the natural
// ground. One idea, "stop the levelled ground with a wall instead of a slope", in one control per
// thing, in place of a slope set to Retaining wall for everything at once, "Retain the edges" and
// walls drawn by hand round a pad:
//  - Slope: batters at the cut and fill slopes, back to the natural ground;
//  - Walls: a retaining wall all round, at the edge of its level ground (so a house's walls stand
//    the level area past the slab out from it, with that strip level between: a drained gap, never
//    earth against the house); the ground outside stays natural;
//  - Walls where needed: slopes, with a wall only where a batter breaks one of the suggester's
//    rules (over the boundary, within 1 m of a side or rear one, into the house, too tall or too wide).
// The walls these make aren't drawn walls: they're worked out with the earthworks each time, so
// they follow the house as it moves, and they count in the checks, the strip and Costs as the
// walls the earthworks imply (src/grading/implied.ts).

import type { Platform } from '../lib/earthworks'
import { isPieceId } from './groundPieces'
import { earthworksOf, type EdgeChoice, type Plan } from './model'
import { BENCH_PREFIX, isPiersId } from './platforms'

/** The choices offered, as the Ground table lists them. */
export const EDGE_CHOICES: { id: EdgeChoice; label: string }[] = [
  { id: 'slope', label: 'Slope' },
  { id: 'walls', label: 'Walls' },
  { id: 'auto', label: 'Walls where needed' },
]

/** An older plan's one-sided choice, only offered while a thing has it. */
export const EDGE_LABELS: Record<EdgeChoice, string> = {
  slope: 'Slope',
  walls: 'Walls',
  auto: 'Walls where needed',
  'cut-walls': 'Walls on the cut side',
  'fill-walls': 'Walls on the fill side',
}

/** What each choice does, in a line. */
export const EDGE_WHY: Record<EdgeChoice, string> = {
  slope: 'Earth slopes (batters) back to the natural ground at the slopes below.',
  walls: 'A retaining wall all round, at the edge of its level ground; the ground outside stays natural.',
  auto: 'Slopes, and a retaining wall only where a slope would cross the boundary, come within 1 m of a side or rear one, run into the house, or be too tall or too wide.',
  'cut-walls': 'Walls where it’s cut into the ground, slopes where it’s filled.',
  'fill-walls': 'Walls where it’s filled, slopes where it’s cut into the ground.',
}

/** Levelled ground that takes an edge choice: not the hole for a pool or tank (dug straight down), the dig under a floor on piers, or the level ground a retaining wall makes for itself. */
export const takesEdgeChoice = (id: string | undefined): id is string => !!id && !isPieceId(id) && !isPiersId(id) && !id.startsWith(BENCH_PREFIX)

/** The choice for a levelled thing (by its platform id). */
export function edgeOf(plan: Pick<Plan, 'earthworks'>, id: string | undefined): EdgeChoice {
  const edges = earthworksOf(plan as Plan).edges
  if (!edges || !id) return 'slope'
  return edges[id] ?? edges['*'] ?? 'slope'
}

/** The plan with a thing's edge choice set (one undo step for the caller to commit). */
export function withEdge(plan: Plan, id: string, choice: EdgeChoice): Plan {
  const ew = earthworksOf(plan)
  const edges = { ...ew.edges, [id]: choice }
  // A choice that only repeats the default needn't be kept.
  if (choice === (edges['*'] ?? 'slope') && id !== '*') delete edges[id]
  const { edges: _, ...rest } = ew
  return { ...plan, earthworks: Object.keys(edges).length ? { ...rest, edges } : rest }
}

/** A platform's vertical edges for its choice (lib/earthworks Platform.walled). */
export function walledFor(choice: EdgeChoice): Platform['walled'] {
  return choice === 'walls' ? 'both' : choice === 'cut-walls' ? 'cut' : choice === 'fill-walls' ? 'fill' : undefined
}

/**
 * The platforms with their edge choices: walls all round become vertical edges, and the ids of
 * those set to Walls where needed come back, for the earthworks to place their walls.
 * Pools' and tanks' holes are dug straight down whatever is chosen.
 */
export function applyEdges(plan: Pick<Plan, 'earthworks'>, platforms: Platform[]): { platforms: Platform[]; auto: string[] } {
  if (!earthworksOf(plan as Plan).edges) return { platforms, auto: [] }
  const auto: string[] = []
  const out = platforms.map(p => {
    if (p.sheer || !p.id) return p
    // '*' (an older plan's slope set to Retaining wall) is every platform, as the slope was.
    const choice = edgeOf(plan, p.id)
    if (choice === 'auto') {
      if (takesEdgeChoice(p.id)) auto.push(p.id)
      return p
    }
    const walled = walledFor(choice)
    return walled ? { ...p, walled } : p
  })
  return { platforms: out, auto }
}
