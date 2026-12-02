import { useMemo } from 'react'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import type { Plan } from '../plan/model'
import { useSettledPlan } from '../plan/settled'
import { span } from '../speed/readout'
import type { Earth } from '../plan/useEarthworks'
import { useSunFacts } from '../sun/useSun'
import { keptMeasure } from './kept'
import { checksOf, type Checks } from './checksOf'
import { useCheckTrees } from './siteTrees'
import { useMap } from '../map/store'
import { useProjects } from '../projects/session'

export { checksFor, checksOf, type Checks } from './checksOf'

/**
 * Every check for the plan's chosen pathway, worked out again when the design changes: a beat
 * behind a drag, and with the earthworks that belong to it (src/plan/settled.ts). `dem` says the
 * survey's ground came from the state's elevation data; left out, the open project's survey says.
 */
export function useChecks(live: Plan, survey: Survey, terrain: Terrain, earth: Earth | null, dem?: boolean): Checks {
  const plan = useSettledPlan(live)
  const trees = useCheckTrees()
  const planning = useMap(s => s.place?.planning ?? null)
  // The sun waits for the design to settle (src/sun/useSun.ts), so it joins the rest afterwards.
  const sun = useSunFacts(plan, survey, terrain, earth)
  // Ground from the state's elevation data gives no survey level at the street boundary.
  const openedDem = !!useProjects().opened?.survey?.dem
  const rough = dem ?? openedDem
  // Kept for the last design (./kept.ts): the strip and Review › Checks share it, and a background worker's answer is used as it is.
  const base = useMemo(() => keptMeasure({ plan, survey, terrain, earth, trees, dem: rough }), [plan, survey, terrain, earth, trees, rough])
  const measures = useMemo(() => ({ ...base, sun }), [base, sun])
  return useMemo(() => span('Checks run', () => checksOf(measures, planning)), [measures, planning])
}
