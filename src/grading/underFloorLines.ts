// The lines Design › Ground › Cut and fill › Under the floor (./UnderTheFloor.tsx) says about each level: what
// its floor type does to the ground under it.

import { floorTypeInfo, FRAMED_FLOOR, isLowestLevel, levelBuildsAs, levelFloorType } from '../plan/floorTypes'
import { earthworksOf, houseWalls, slabBedOf, sortedLevels, type Plan } from '../plan/model'
import { mmText } from '../shell/format'

/** The fold's id, for search and links that open it. */
export const UNDER_FLOOR_FOLD = 'under-floor'

/** A level's floor and what it does to the ground, in a line: "Living level: slab on ground, dug 300 mm under the floor". */
export function levelGroundLine(plan: Plan, levelId: string): string {
  const name = plan.levels.find(l => l.id === levelId)?.name ?? 'This level'
  const t = levelBuildsAs(plan, levelId)
  const chosen = levelFloorType(plan, levelId) !== undefined
  const gap = mmText(earthworksOf(plan).subfloor)
  if (t === 'framed') return `${name}: ${FRAMED_FLOOR.short}, the ground kept ${gap} clear under its framing`
  const info = floorTypeInfo(t)
  const what = chosen ? info.short : `${info.short} until its floor type is chosen`
  return info.ground === 'pad' ? `${name}: ${what}, dug ${mmText(slabBedOf(plan, levelId))} under the floor` : `${name}: ${what}, the ground kept ${gap} clear under the framing`
}

/** The levels the lines are for: those with house walls drawn, lowest first. */
export const drawnLevels = (plan: Plan) => sortedLevels(plan).filter(l => houseWalls(plan.walls).some(w => w.level === l.id) || isLowestLevel(plan, l.id))
