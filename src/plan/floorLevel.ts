// The house's floor level has one home, Design › Ground › Place: its box puts the lowest level's floor
// at an RL and every other level moves with it. Every other control that sets a floor (Design ›
// Levels, Pick a contour, the live section's drag) either does the same for the lowest level or
// moves only its own level, and says which (FL-02, TI-09). The arithmetic is here, apart from React.

import { levelById, sortedLevels, type Plan } from './model'
import { setLevelRL } from './ops'

const mm = (v: number) => Math.round(v * 1000) / 1000

/** The level the house's floor level is: the lowest, the one that sits on the ground. */
export const houseFloorLevel = (plan: Plan) => sortedLevels(plan)[0]

/** Setting this level's floor moves the whole house (it's the lowest level). */
export const movesHouse = (plan: Plan, levelId: string): boolean => houseFloorLevel(plan)?.id === levelId

/** The plan with the lowest level's floor at `rl` and every other level moved with it, keeping its height above it. To the mm. */
export function setHouseFloor(plan: Plan, rl: number): Plan {
  if (!Number.isFinite(rl)) return plan
  const lowest = houseFloorLevel(plan)
  return { ...plan, placement: { ...plan.placement, ffl: mm(rl - (lowest?.elevation ?? 0)) } }
}

/** The plan with every level moved by `by` metres: the whole house up or down. */
export const raiseHouse = (plan: Plan, by: number): Plan => ({ ...plan, placement: { ...plan.placement, ffl: mm(plan.placement.ffl + by) } })

/** A level's floor at `rl`: the lowest level moves the whole house, as Place does; any other level moves on its own. */
export function setFloorOf(plan: Plan, levelId: string, rl: number): Plan {
  if (!levelById(plan, levelId) || !Number.isFinite(rl)) return plan
  return movesHouse(plan, levelId) ? setHouseFloor(plan, rl) : setLevelRL(plan, levelId, mm(rl))
}

/**
 * What setting this level's floor moves, in words: "Every level moves with it." or "Only Bedroom
 * level moves; Living level stays." With `done`, as said after it moved.
 */
export function floorMoveWords(plan: Plan, levelId: string, done = false): string {
  if (plan.levels.length < 2) return done ? 'The whole house moved with it.' : 'The whole house moves with it.'
  if (movesHouse(plan, levelId)) return `Every level ${done ? 'moved' : 'moves'} with it, keeping its height above this one.`
  const name = levelById(plan, levelId)?.name ?? 'This level'
  const others = sortedLevels(plan).filter(l => l.id !== levelId)
  const stay = others.length === 1 ? `${others[0].name} ${done ? 'stayed' : 'stays'}` : `the other levels ${done ? 'stayed' : 'stay'}`
  return `Only ${name} ${done ? 'moved' : 'moves'}; ${stay}.`
}

/** The nearest gap kept between a dragged level and its neighbours (m), so a drag never swaps two levels round. */
export const LEVEL_GAP = 0.05

/**
 * Where a level dragged to `rl` on its own may go: between the floors of the levels either side of
 * it (in height order), LEVEL_GAP clear of each, so a drag can't turn a split level upside down by
 * accident. `stop` names the level it stopped at, when it did.
 */
export function clampLevelRL(plan: Plan, levelId: string, rl: number): { rl: number; stop: string | null } {
  const levels = sortedLevels(plan)
  const i = levels.findIndex(l => l.id === levelId)
  if (i < 0) return { rl, stop: null }
  const at = (j: number) => plan.placement.ffl + levels[j].elevation
  const below = i > 0 ? levels[i - 1] : null
  const above = i < levels.length - 1 ? levels[i + 1] : null
  if (below && rl < at(i - 1) + LEVEL_GAP) return { rl: mm(at(i - 1) + LEVEL_GAP), stop: below.name }
  if (above && rl > at(i + 1) - LEVEL_GAP) return { rl: mm(at(i + 1) - LEVEL_GAP), stop: above.name }
  return { rl, stop: null }
}

/** How far from the ground under the house a floor can be typed without being asked first (m). */
export const FLOOR_REACH = 5

/**
 * A floor RL far from the ground under the house (more than FLOOR_REACH above its highest or below
 * its lowest), in words, for the box to ask about before it's used; null when it's within reach.
 */
export function farFromGround(rl: number, ground: { minRL: number; maxRL: number } | null): string | null {
  if (!ground || !Number.isFinite(rl)) return null
  if (rl > ground.maxRL + FLOOR_REACH) return `${(rl - ground.maxRL).toFixed(2)} m above the highest ground under the house`
  if (rl < ground.minRL - FLOOR_REACH) return `${(ground.minRL - rl).toFixed(2)} m below the lowest ground under the house`
  return null
}

/** Over this much of a dig or a build-up (m), a retaining wall is likely there. */
export const WALL_LIKELY = 1

/** What the floor means for the ground under it, in dig and build-up words (NU-19). */
export function digWords(ffl: number, info: { minRL: number; maxRL: number }): { dig: string; build: string; wallLikely: boolean } {
  const dig = info.maxRL - ffl
  const build = ffl - info.minRL
  return {
    dig: dig > 0.005 ? `up to ${dig.toFixed(2)} m on the uphill side` : 'none: the floor is above all the ground under it',
    build: build > 0.005 ? `up to ${build.toFixed(2)} m on the downhill side` : 'none: the floor is below all the ground under it',
    wallLikely: dig > WALL_LIKELY || build > WALL_LIKELY,
  }
}

/**
 * What a floor can also be typed against, besides an RL (NU-11): on a sketch block, the street (its
 * made-up RL 100); on a survey, the natural ground in the middle of the house. Null with nothing to
 * go by (a survey with no walls yet).
 */
export function floorReference(sketch: boolean, middleGround: number | null, datum: number): { label: string; base: number } | null {
  if (sketch) return { label: 'Or its height above the street (below: less than 0)', base: datum }
  if (middleGround === null) return null
  return { label: 'Or its height above the ground in the middle of the house (below: less than 0)', base: middleGround }
}

/** The floor RL for a height typed against a reference, to the mm. */
export const floorFromHeight = (base: number, height: number) => mm(base + height)
