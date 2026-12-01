// The checks for a design, outside React: Review › Checks (./useChecks.ts), Options › Compare and
// the ground's previews all come through here, and so does the earthworks worker, which works
// the previews out off the page (src/plan/earthAside.ts). Nothing here reads a store.

import type { PlanningFacts } from '../map/planning'
import { mapChecks } from '../map/checks'
import { withConfirmations } from './confirm'
import { activeCouncil, type Council } from './councils'
import { drawingChecks } from './drawing'
import { measure, type MeasureInput, type Measures } from './measure'
import { countChecks, runChecks, type CheckCounts } from './rules'
import type { CheckResult, Pathway } from './types'

export interface Checks {
  pathway: Pathway
  /** What the NSW planning maps say about the placed lot (Site › Map), if it's placed and read. */
  planning: PlanningFacts | null
  /** The council whose rules are on (for the DA checks), if any. */
  council: Council | null
  measures: Measures
  results: CheckResult[]
  counts: CheckCounts
}

/**
 * The checks for measures already taken, on the plan's own pathway unless another is asked for.
 * Review › Checks and Options › Compare both come through here, so they count the same rows.
 */
export function checksOf(plain: Measures, planning: PlanningFacts | null, pathway: Pathway = plain.settings.pathway): Checks {
  // The maps' height, floor space ratio and lot size feed the rules, so they travel with the measures.
  const measures = { ...plain, planning }
  const council = activeCouncil(measures.settings)
  // The land's own flags (zone, heritage, hazards) come first: they decide whether the rest apply.
  // The person's ticks on the rows the app can't judge (./confirm.ts), and the drawing's own problems last.
  const ruled = [...(planning ? mapChecks(planning, pathway, measures) : []), ...runChecks(measures, pathway, council?.id ?? null)]
  const results = [...withConfirmations(ruled, measures.settings), ...drawingChecks(measures.drawing)]
  return { pathway, council, planning, measures, results, counts: countChecks(results) }
}

/** Every check for a plan: give it the sun facts, planning maps and DEM flag the panel has. */
export function checksFor(input: MeasureInput & { planning?: PlanningFacts | null }): Checks {
  return checksOf(measure(input), input.planning ?? null)
}
