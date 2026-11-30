// Every drive's swept path, as the checks work it out, for the plan layer and Design › Driveway.

import { useMemo } from 'react'
import { checkSettingsOf } from '../checks/councils'
import { useCheckTrees } from '../checks/siteTrees'
import type { Survey } from '../lib/survey'
import type { Plan } from '../plan/model'
import { sweptPaths, type SweptPath } from '../plan/swept'

/** Every drive's swept path, as the checks work it out (the trees from Site › Features). */
export function useSweptPaths(plan: Plan, survey: Survey): SweptPath[] {
  const trees = useCheckTrees()
  const battleAxe = checkSettingsOf(plan.checks).battleAxe
  return useMemo(() => sweptPaths(plan, survey.origin, survey.boundary, trees, { battleAxe }), [plan, survey, trees, battleAxe])
}
