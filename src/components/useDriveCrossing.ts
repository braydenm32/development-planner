// A driveway's crossing, worked out as the checks do (src/checks/crossing.ts), once per drive for
// all of its panels in Design › Driveway, so the headline and the checks under it agree.

import { useMemo } from 'react'
import { activeCouncil, checkSettingsOf } from '../checks/councils'
import { analyseDrive, crossingStandard, type DriveCrossing } from '../checks/crossing'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { driveLines } from '../plan/crossing'
import { driveGround } from '../plan/driveway'
import type { Area, Plan } from '../plan/model'
import type { Earth } from '../plan/useEarthworks'
import { useProjectsState } from '../projects/session'

export function useDriveCrossing({ plan, area, survey, terrain, earth }: { plan: Plan; area: Area; survey: Survey; terrain: Terrain; earth: Earth | null }): DriveCrossing | null {
  const dem = useProjectsState(s => !!s.opened?.survey?.dem)
  return useMemo(() => {
    const s = checkSettingsOf(plan.checks)
    const ground = driveGround(earth, terrain.grid)
    const lines = driveLines({ ...plan, areas: [area] }, survey.origin, survey.boundary, ground, {
      frontEdge: s.frontEdge,
      battleAxe: s.battleAxe,
      natural: dem ? undefined : p => terrain.grid.sample(p[0], p[1]),
    })
    return lines[0] ? analyseDrive(lines[0], crossingStandard(activeCouncil(s))) : null
  }, [plan, area, survey, terrain, earth, dem])
}
