// What Add makes of a suggested wall, measured in a trial without changing the plan: the plan
// with the wall in, its ground worked out again, and the wall measured on it as its panel does.
// Pure, so the earthworks worker can run it too (src/plan/earthAside.ts); ./addHeights.ts says when.

import type { Survey } from '../lib/survey'
import type { Heightfield } from '../lib/terrain'
import { wallLength, type Plan } from '../plan/model'
import { retainingProfile } from '../plan/retaining'
import { earthFrom, earthInputs, type Earth } from '../plan/useEarthworks'
import type { WallSuggestion } from './suggest'
import { addSuggestedWall } from './walls'

/** What Add will make of a suggestion: its height on the ground worked out again with it in, and its pieces' lengths (m). */
export interface AddedWall {
  height: number
  lengths: number[]
}

/** Measure what Add would make of a suggestion, without changing the plan. */
export function measureAdd(plan: Plan, s: WallSuggestion, survey: Pick<Survey, 'origin' | 'boundary'>, earth: Earth): AddedWall | null {
  return measureAddOn(plan, s, survey, earth.prep.natural)
}

/** The same, on the natural ground itself (all the earthworks worker has of them). */
export function measureAddOn(plan: Plan, s: WallSuggestion, survey: Pick<Survey, 'origin' | 'boundary'>, natural: Heightfield): AddedWall | null {
  const { plan: next, walls } = addSuggestedWall(plan, s, survey.origin)
  if (!walls.length) return null
  const ground = earthFrom(natural, survey.boundary, earthInputs(next, survey)).result.grid
  return { height: Math.max(...walls.map(w => retainingProfile(w, next, survey.origin, ground).maxHeight)), lengths: walls.map(wallLength) }
}

/** Which suggestions are worth measuring: not the steps between the house's own pads, which are in the design already. */
export const worth = (s: WallSuggestion) => !s.step
