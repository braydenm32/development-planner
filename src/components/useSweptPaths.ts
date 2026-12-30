// Every drive's swept path, as the checks work it out, for the plan layer and Design › Driveway.

import { useMemo } from 'react'
import { checkSettingsOf } from '../checks/councils'
import { useCheckTrees } from '../checks/siteTrees'
import type { Survey } from '../lib/survey'
import type { Plan } from '../plan/model'
import { useHeldPlan } from '../plan/settled'
import { sweptPaths, type SweptPath } from '../plan/swept'
import type { Earth } from '../plan/useEarthworks'
import { impliedWalls } from '../grading/implied'

/**
 * Every drive's swept path, as the checks work it out (the trees from Site › Existing features, and the
 * walls the earthworks need that aren't drawn yet, from `earth`).
 */
export function useSweptPaths(live: Plan, survey: Survey, earth: Earth | null = null): SweptPath[] {
  const plan = useHeldPlan(live)
  const trees = useCheckTrees()
  const battleAxe = checkSettingsOf(plan.checks).battleAxe
  const implied = useMemo(() => impliedWalls(survey, earth).flatMap(w => (w.step ? [] : [{ path: w.path }])), [survey, earth])
  return useMemo(() => sweptPaths(plan, survey.origin, survey.boundary, trees, { battleAxe, implied }), [plan, survey, trees, battleAxe, implied])
}
