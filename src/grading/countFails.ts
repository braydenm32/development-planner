// Counting the checks that fail for a plan that isn't open yet, as Review › Checks counts them: the
// same trees, planning facts and sun. Balance and the ground's previews use it, on the page or,
// with the same context, on the earthworks worker (src/plan/earthAside.ts).

import { useMemo } from 'react'
import { useCheckTrees } from '../checks/siteTrees'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { useMap } from '../map/store'
import type { Plan } from '../plan/model'
import type { Earth } from '../plan/useEarthworks'
import { useProjects } from '../projects/session'
import { useSunFacts } from '../sun/useSun'
import { failsCounter, type CountFails, type FailsContext } from './balance'

/** What the checks count with besides the plan, as Design › Checks has it now. */
export function useFailsContext(plan: Plan, survey: Survey, terrain: Terrain, earth: Earth | null): FailsContext {
  const trees = useCheckTrees()
  const planning = useMap(s => s.place?.planning ?? null)
  const dem = !!useProjects().opened?.survey?.dem
  const sun = useSunFacts(plan, survey, terrain, earth)
  return useMemo(() => ({ trees, sun, dem, planning }), [trees, sun, dem, planning])
}

/** Counts the checks that fail as Design › Checks does: the same trees, planning facts and sun. */
export function useCountFails(plan: Plan, survey: Survey, terrain: Terrain, earth: Earth | null): CountFails {
  const ctx = useFailsContext(plan, survey, terrain, earth)
  return useMemo(() => failsCounter(ctx, survey, terrain), [ctx, survey, terrain])
}
