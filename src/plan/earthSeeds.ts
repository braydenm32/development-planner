// What the page draws from a plan's earthworks, worked out on the earthworks worker with them
// (./earth.worker.ts) so the page doesn't stop to work it out the moment they show: the
// suggested, implied and step walls, which boundaries the batters cross, each levelled thing's
// cut and fill, the cut and fill tint, and how much of each tree's protection zone the works
// take. Each is worked out by the page's own helper on the same plan and ground, and handed to
// that helper's own keeping on the page, by the same key it keeps it by: so the page finds the
// answer it would have worked out, and where anything it asks with differs (other trees, other
// settings), it simply works it out as before.

import type { Measures } from '../checks/measure'
import { zoneCoverEntry, seedCovers, type ZoneCover } from '../checks/trees'
import type { CheckTree } from '../checks/types'
import { boundaryCrossings, keptCrossings, seedCrossings, type BoundaryCrossings } from '../grading/counted'
import type { WallSuggestion } from '../grading/suggest'
import { levelledThings, seedLevelledThings, type LevelledThing } from '../grading/things'
import { keptWalls, planImpliedWalls, planWallSuggestions, seedWalls, stepWalls, type SuggesterSettings } from '../grading/walls'
import type { Survey } from '../lib/survey'
import { seedWorksOverlay, worksOverlay, type WorksOverlay } from './groundOverlay'
import type { Plan } from './model'
import type { Earth } from './useEarthworks'

export interface EarthSeeds {
  walls?: { suggested?: { key: string; value: WallSuggestion[] }; implied?: WallSuggestion[]; steps?: WallSuggestion[] }
  crossings?: { key: string; value: BoundaryCrossings }
  things?: LevelledThing[]
  works?: WorksOverlay
  covers?: [string, ZoneCover][]
}

export interface SeedInput {
  plan: Plan
  survey: Survey
  earth: Earth
  /** The trees and the suggester's setting, as the page's Ground panel has them. */
  trees: CheckTree[]
  suggester: SuggesterSettings
  /** What the checks measured, when they were: the trees' zones come from its outlines. */
  measures?: Pick<Measures, 'trees' | 'works' | 'ground'> | null
}

/** On the worker: each, worked out as the page would. */
export function seedsFor({ plan, survey, earth, trees, suggester, measures }: SeedInput): EarthSeeds {
  const out: EarthSeeds = {}
  if (earth.platforms.length) {
    planWallSuggestions(plan, survey, earth, trees, suggester)
    planImpliedWalls(survey, earth)
    stepWalls(earth)
    out.walls = keptWalls(earth)
    out.things = levelledThings(plan, earth)
  }
  boundaryCrossings(plan, earth, survey)
  out.crossings = keptCrossings(earth)
  if (earth.result.cut + earth.result.fill > 0.01) out.works = worksOverlay(earth.prep.natural, earth.result.grid, survey.boundary)
  if (measures?.trees.length) out.covers = measures.trees.map(t => zoneCoverEntry(t.at, t.trunk, measures.works, measures.ground))
  return out
}

/** On the page: each handed to its helper's keeping, for the page's own plan and earthworks. */
export function plantSeeds(seeds: EarthSeeds, plan: Plan, earth: Earth): void {
  if (seeds.walls) seedWalls(earth, seeds.walls)
  if (seeds.crossings) seedCrossings(earth, seeds.crossings)
  if (seeds.things) seedLevelledThings(plan, earth, seeds.things)
  if (seeds.works) seedWorksOverlay(earth.result.grid, seeds.works)
  if (seeds.covers) seedCovers(seeds.covers)
}
