// The house's floor level has one home (Design › Ground › Place), and every other control that sets a
// floor either does the same for the lowest level or moves only its own, and says which (FL-02,
// TI-09, TI-10). On a made-up three-level split house.

import { beforeEach, describe, expect, it } from 'vitest'
import { steppedHouse } from '../../sectionStrip/__tests__/fixtures'
import { levelDragWords, moveLevel, draggedRL, BAND_SNAP } from '../../sectionStrip/geometry'
import { pickContour, startContourPick } from '../../flow/store'
import { useSafety } from '../../safety/store'
import { floorFromContour } from '../contourPick'
import { clampLevelRL, farFromGround, floorFromHeight, floorMoveWords, floorReference, FLOOR_REACH, movesHouse, setFloorOf, setHouseFloor } from '../floorLevel'
import { floorRL, normalizePlan, sortedLevels } from '../model'
import { addLevelBelow } from '../ops'
import { usePlan } from '../store'

const house = () => normalizePlan(steppedHouse())
const rls = (p: ReturnType<typeof house>) => sortedLevels(p).map(l => Math.round(floorRL(p, l.id) * 1000) / 1000)

describe('one rule for the floor level', () => {
  it('moves the whole house from the lowest level, and only that level from any other', () => {
    const p = house()
    expect(rls(p)).toEqual([43.8, 45.3, 46.8])
    expect(movesHouse(p, 'living')).toBe(true)
    expect(rls(setFloorOf(p, 'living', 44.1))).toEqual([44.1, 45.6, 47.1])
    expect(rls(setHouseFloor(p, 44.1))).toEqual([44.1, 45.6, 47.1])
    expect(rls(setFloorOf(p, 'entry', 45.5))).toEqual([43.8, 45.5, 46.8])
    expect(setFloorOf(p, 'nowhere', 40)).toBe(p)
  })

  it('makes Pick a contour follow the same rule, the lowest level being the house even when it is a level below', () => {
    const p = house()
    expect(rls(floorFromContour(p, 'living', 44))).toEqual([44, 45.5, 47])
    expect(rls(floorFromContour(p, 'bedrooms', 47))).toEqual([43.8, 45.3, 47])
    // A level added below is now the lowest: picking for it moves the whole house, as Place's box does.
    const below = addLevelBelow(p)
    const lowest = sortedLevels(below.plan)[0]
    expect(lowest.id).toBe(below.id)
    const before = rls(below.plan)
    const after = rls(floorFromContour(below.plan, below.id, before[0] + 0.5))
    expect(after.map((v, i) => Math.round((v - before[i]) * 1000) / 1000)).toEqual(before.map(() => 0.5))
  })

  it('says what a pick moved, with Undo, on a house of several levels', () => {
    usePlan.getState().load(house())
    startContourPick('entry')
    pickContour(45.6)
    expect(rls(usePlan.getState().plan!)).toEqual([43.8, 45.6, 46.8])
    expect(useSafety.getState().toast?.text).toBe('Entry’s floor is at RL 45.60. Only Entry moved; the other levels stayed.')
    startContourPick('living')
    pickContour(44)
    expect(useSafety.getState().toast?.text).toBe('Living’s floor is at RL 44.00. Every level moved with it, keeping its height above this one.')
  })

  it('says in words what each level’s floor moves', () => {
    const p = house()
    expect(floorMoveWords(p, 'living')).toBe('Every level moves with it, keeping its height above this one.')
    expect(floorMoveWords(p, 'entry')).toBe('Only Entry moves; the other levels stay.')
    const two = { ...p, levels: p.levels.slice(0, 2) }
    expect(floorMoveWords(two, 'entry')).toBe('Only Entry moves; Living stays.')
    expect(floorMoveWords({ ...p, levels: p.levels.slice(0, 1) }, 'living')).toBe('The whole house moves with it.')
  })
})

describe('a level band dragged in the live section (TI-09)', () => {
  beforeEach(() => usePlan.getState().load(house()))

  it('stops at the level beside it, so a split level is never turned upside down by accident', () => {
    const p = house()
    expect(clampLevelRL(p, 'entry', 47.5)).toEqual({ rl: 46.75, stop: 'Bedrooms' })
    expect(clampLevelRL(p, 'entry', 43)).toEqual({ rl: 43.85, stop: 'Living' })
    expect(clampLevelRL(p, 'entry', 45.6)).toEqual({ rl: 45.6, stop: null })
    // The lowest one, dragged on its own, can't go above the one over it.
    expect(rls(moveLevel(p, 'living', 46))).toEqual([45.25, 45.3, 46.8])
  })

  it('moves the whole house with Shift, as the floor level box does', () => {
    expect(rls(moveLevel(house(), 'entry', 46.3, true))).toEqual([44.8, 46.3, 47.8])
  })

  it('snaps to the 50 mm, or the 10 mm with Alt', () => {
    expect(draggedRL(45.3, -22, 33, BAND_SNAP)).toBe(45.95)
    expect(draggedRL(45.3, -22, 33)).toBe(45.97)
  })

  it('says what moves and what stays as it goes', () => {
    const p = house()
    expect(levelDragWords(p, 'entry', 45.6, false)).toEqual(['Entry only · FFL RL 45.60 (+0.30 m)', 'The other levels stay. Shift and drag moves the whole house.'])
    expect(levelDragWords(p, 'entry', 48, false)[1]).toBe('Stops at Bedrooms’s floor: a level can’t pass another by dragging.')
    expect(levelDragWords(p, 'entry', 45, true)).toEqual(['Whole house · Entry FFL RL 45.00 (−0.30 m)', 'Every level moves with it.'])
  })
})

describe('a floor typed far from the ground (TI-10)', () => {
  const ground = { minRL: 43.63, maxRL: 46.31 }
  it('asks about one more than 5 m above the highest ground or below the lowest', () => {
    expect(FLOOR_REACH).toBe(5)
    expect(farFromGround(4.5, ground)).toBe('39.13 m below the lowest ground under the house')
    expect(farFromGround(452, ground)).toBe('405.69 m above the highest ground under the house')
    expect(farFromGround(45.8, ground)).toBeNull()
    expect(farFromGround(38.7, ground)).toBeNull()
    expect(farFromGround(4.5, null)).toBeNull()
  })
})

describe('a floor typed as a height, not an RL (NU-11)', () => {
  it('goes by the street on a sketch block, and the ground in the middle of the house on a survey', () => {
    expect(floorReference(true, 44.2, 100)).toEqual({ label: 'Or its height above the street (below: less than 0)', base: 100 })
    expect(floorReference(false, 44.2, 100)?.base).toBe(44.2)
    expect(floorReference(false, null, 100)).toBeNull()
  })
  it('puts the floor that far above it, to the mm', () => {
    expect(floorFromHeight(100, -1.3)).toBe(98.7)
    expect(floorFromHeight(44.2004, 0.3)).toBe(44.5)
  })
})
