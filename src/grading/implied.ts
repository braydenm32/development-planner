// Implied retaining walls: with the cut or fill slopes set to Retaining wall the earthworks stop in
// a vertical face at the edge of the levelled ground, and that face is a wall someone has to build,
// drawn or not. They're traced as the suggestions are (./suggest.ts, the 'implied' rule), shown
// dashed with their heights, and counted with the drawn walls in Retained (the strip), the engineer count
// and Costs, each labelled "implied" (the owner confirmed the counting).
//
// A thing whose edge choice is Walls (src/plan/edges.ts) has vertical edges all round, traced the
// same way; one set to Walls where needed has the walls the earthworks placed for it (Earth.edgeWalls).
//
// The step between two of the house's own pads (a split level's slab beside a lower one) is an
// implied wall too, whatever the slopes are set to: the earthworks stop each pad at the line
// between them (stepWalls in ./walls.ts).

import { pathLength } from '../lib/geom'
import type { Survey } from '../lib/survey'
import type { Earth } from '../plan/useEarthworks'
import { needsEngineer } from '../checks/engineer'
import { proposedWallThickness, SLEEPER_WALL_THICKNESS } from '../plan/builderDefaults'
import type { WallSuggestion } from './suggest'
import { asOpenEdge, clipSuggestions, keepOutOf, planImpliedWalls, stepWalls } from './walls'
import { BENCH_PREFIX } from '../plan/platforms'

/** The plan's implied walls: the steps between the house's pads, and the vertical edges its earthworks leave. */
export function impliedWalls(survey: Pick<Survey, 'boundary'>, earth: Earth | null): WallSuggestion[] {
  if (!earth || !earth.platforms.length) return []
  const steps = stepWalls(earth)
  // Walls where needed's own walls, less any stretch across a driveway or inside the house (the
  // earthworks still hold their lines; these are the walls listed and priced).
  const auto = clipSuggestions(earth.edgeWalls ?? [], keepOutOf(earth))
  const { cutBatter, fillBatter } = earth.prep.opts
  if (cutBatter > 0 && fillBatter > 0 && !earth.prep.platforms.some(p => p.wallCut || p.wallFill)) return auto.length ? [...steps, ...auto] : steps
  // A vertical edge of a thing set to Walls is one of its walls.
  const walled = new Set(earth.prep.platforms.filter(p => p.wallCut || p.wallFill).map(p => p.id))
  const vertical = planImpliedWalls(survey, earth)
    .filter(s => s.rule === 'implied')
    .map(s => (s.source.startsWith(BENCH_PREFIX) ? asOpenEdge(s) : walled.has(s.source) ? { ...s, edge: 'walls' as const } : s))
  return [...steps, ...vertical, ...auto]
}

export interface ImpliedTotals {
  count: number
  length: number
  /** The most any holds back (m). */
  maxHeight: number
  /** Their face, ground to ground (m²). */
  face: number
  /**
   * The face of those that would be concrete sleepers (src/plan/builderDefaults.ts): away from the
   * house and holding back no more than SLEEPER_MAX_RETAINED. Missing in totals made before it was counted.
   */
  sleeperFace?: number
  engineer: number
}

/** The implied walls together, or null when there are none. */
export function impliedTotals(all: WallSuggestion[]): ImpliedTotals | null {
  // An open edge is flagged, not built: it isn't counted or priced until it's sloped or walled.
  const walls = all.filter(w => w.edge !== 'open')
  if (!walls.length) return null
  return {
    count: walls.length,
    length: walls.reduce((t, w) => t + pathLength(w.path), 0),
    maxHeight: Math.max(...walls.map(w => w.height)),
    face: walls.reduce((t, w) => t + w.face, 0),
    sleeperFace: walls.filter(w => !w.step && proposedWallThickness(w.height) === SLEEPER_WALL_THICKNESS).reduce((t, w) => t + w.face, 0),
    engineer: walls.filter(w => needsEngineer(w.height)).length,
  }
}
