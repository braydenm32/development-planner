// The lines Design › Levels › Under the floor (./UnderTheFloor.tsx) and Cut and fill say about each level:
// what its floor type does to the ground under it, and which depths it uses.

import { floorTypeInfo, FRAMED_FLOOR, isLowestLevel, levelBuildsAs, levelFloorType, roomFloorType } from '../plan/floorTypes'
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

/** Which depths a level uses: its own floor type's, and those of any room on it built another way. */
export function depthsFor(plan: Plan, level: string): { slab: boolean; waffle: boolean; gap: boolean; margin: boolean } {
  const types = new Set<string>([levelBuildsAs(plan, level), ...plan.rooms.filter(r => r.level === level).map(r => roomFloorType(plan, r))])
  const slab = types.has('slab')
  const waffle = types.has('waffle')
  const gap = [...types].some(t => t === 'framed' || floorTypeInfo(t as Parameters<typeof floorTypeInfo>[0]).ground === 'natural')
  return { slab, waffle, gap, margin: slab || waffle }
}
