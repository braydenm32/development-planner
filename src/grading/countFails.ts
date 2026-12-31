// What counting the checks that fail for a plan that isn't open yet takes, as Review › Checks counts
// them: the same trees, planning facts and sun. Balance and the ground's previews count with it
// (./balance.ts failsCounter), on the page or on the earthworks worker (src/plan/earthAside.ts).

import { useMemo } from 'react'
import { useCheckTrees } from '../checks/siteTrees'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { useMap } from '../map/store'
import type { Plan } from '../plan/model'
import type { Earth } from '../plan/useEarthworks'
import { useProjectsState } from '../projects/session'
import { useSunFacts } from '../sun/useSun'
import type { FailsContext } from './balance'

/** The trees, the planning maps' facts and where the ground is from: what the checks count with besides the plan and its sun. */
export function useFailsBasis(): Omit<FailsContext, 'sun'> {
  const trees = useCheckTrees()
  const planning = useMap(s => s.place?.planning ?? null)
  const dem = useProjectsState(s => !!s.opened?.survey?.dem)
  return useMemo(() => ({ trees, dem, planning }), [trees, dem, planning])
}

/** What the checks count with besides the plan, as Design › Checks has it now. */
export function useFailsContext(plan: Plan, survey: Survey, terrain: Terrain, earth: Earth | null): FailsContext {
  const basis = useFailsBasis()
  const sun = useSunFacts(plan, survey, terrain, earth)
  return useMemo(() => ({ ...basis, sun }), [basis, sun])
}
