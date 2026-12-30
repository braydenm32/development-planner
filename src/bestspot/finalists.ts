// The few spots that came out best, and the place the house is in now, worked out on the whole
// plan: the house moved there just as Move the house here moves it (the driveway stretched to it,
// what belongs with the house taken along, the drawn retaining walls with it), the plan's own cut
// and fill, and every check with the winter sun. So the figures a spot gives are the ones the
// plan has once the house is there. The heat map stays the quick score, of the house alone.
//
// About 0.3 s each, so the app has the earthworks worker do it (src/plan/earthAside.ts); where
// there's none, the search does it on the page between breaths.

import { checksFor } from '../checks/checksOf'
import { boundaryCrossings } from '../grading/counted'
import { deepestCutFill } from '../grading/deepest'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { moveHouse } from '../plan/moveHouse'
import type { Plan } from '../plan/model'
import { earthFrom, earthInputs, type Earth } from '../plan/useEarthworks'
import { sunFacts } from '../sun/facts'
import { spotPlan, withPlanFacts, type SpotBasis, type SpotScore, type SpotSetup, type SpotSite } from './score'

/** One spot to work out: everything but the block, which the worker has. */
export interface SpotAsk extends Omit<SpotSite, 'survey' | 'terrain'> {
  /** The plan as drawn, with the house where it is now. */
  plan: Plan
  spot: SpotScore
  basis: SpotBasis
  /** The place the house is in now: the plan as it is, its floor included. */
  here: boolean
}

/** Cut and fill this close together (a share of the bigger, or 2 m³) is said to balance. */
const NEAR_BALANCE = 0.05

/** The spot's score on the whole plan. `earthOf` can hand over earthworks already worked out for the plan as it is. */
export function onPlan(a: SpotAsk, survey: Survey, terrain: Terrain, earthOf?: (plan: Plan) => Earth): SpotScore {
  const plan = a.here ? a.plan : moveHouse(a.plan, spotPlan(a.plan, a.spot).placement, survey).plan
  const earth = a.here && earthOf ? earthOf(plan) : earthFrom(terrain.grid, survey.boundary, earthInputs(plan, survey))
  const { result, prep } = earth
  const sun = sunFacts({ plan, boundary: survey.boundary, origin: survey.origin, ground: result.grid, date: a.date })
  const { counts } = checksFor({ plan, survey, terrain, earth, trees: a.trees, sun, dem: a.dem, planning: a.planning })
  const deep = deepestCutFill(plan, survey, earth)
  const floorAt = `with the floor ${a.here ? 'where it is now, ' : 'at '}RL ${a.spot.floor.toFixed(2)}`
  const near = Math.abs(result.cut - result.fill) <= Math.max(2, NEAR_BALANCE * Math.max(result.cut, result.fill))
  return withPlanFacts({ ...a.spot, placement: plan.placement }, a.basis, survey.origin, {
    result,
    inside: prep.inside,
    cut: result.cut,
    fill: result.fill,
    maxCut: deep.cut,
    maxFill: deep.fill,
    // As the warnings count them: a driveway meeting the street isn't one.
    edges: boundaryCrossings(plan, earth, survey).counted.boundaryEdges.length,
    floorWords: near ? `${floorAt} where cut and fill about balance` : floorAt,
    fails: counts.fail,
  })
}

/** The ask for one of a search's spots, or null when the search has no survey to work it out on. */
export function spotAsk(setup: SpotSetup, spot: SpotScore, here: boolean): SpotAsk | null {
  if (!setup.full) return null
  const { survey: _survey, terrain: _terrain, ...ctx } = setup.full
  const { rings, footprint, weights } = setup
  return { ...ctx, plan: setup.plan, spot, here, basis: { rings, footprint, weights } }
}
