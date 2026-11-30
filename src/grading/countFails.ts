// Counting the checks that fail for a plan that isn't open yet, as Review › Checks counts them: the
// same trees, planning facts and sun. Balance and the ground's previews use it.

import { useMemo } from 'react'
import { useCheckTrees } from '../checks/siteTrees'
import { checksFor } from '../checks/useChecks'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { useMap } from '../map/store'
import type { Plan } from '../plan/model'
import type { Earth } from '../plan/useEarthworks'
import { useProjects } from '../projects/session'
import { useSunFacts } from '../sun/useSun'
import type { CountFails } from './balance'

/** Counts the checks that fail as Design › Checks does: the same trees, planning facts and sun. */
export function useCountFails(plan: Plan, survey: Survey, terrain: Terrain, earth: Earth | null): CountFails {
  const trees = useCheckTrees()
  const planning = useMap(s => s.place?.planning ?? null)
  const dem = !!useProjects().opened?.survey?.dem
  const sun = useSunFacts(plan, survey, terrain, earth)
  return useMemo(() => (p: Plan, e: Earth) => checksFor({ plan: p, survey, terrain, earth: e, trees, sun, dem, planning }).counts.fail, [survey, terrain, trees, sun, dem, planning])
}

