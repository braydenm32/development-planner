// The builder's defaults (src/plan/builderDefaults.ts): each is one constant the rest reads, and a
// project that saved its own value keeps it.

import { describe, expect, it } from 'vitest'
import { impliedTotals } from '../../grading/implied'
import type { WallSuggestion } from '../../grading/suggest'
import { suggestedWalls } from '../../grading/walls'
import { batterChoiceLabel, fillBatterChoices, fillTooSteep } from '../../grading/words'
import { BULKING, LEVEL_AREA_PAST_SLAB, looseVolume, proposedWallThickness, SLEEPER_MAX_RETAINED, STEEPEST_FILL_BATTER } from '../builderDefaults'
import { DEFAULT_EARTHWORKS, earthworksOf, emptyPlan, normalizePlan } from '../model'
import { SLEEPER_MAX_THICKNESS } from '../quantities'

const plan = () => emptyPlan({ e: 0, n: 0, rotation: 0, ffl: 100 })

describe('the builder’s defaults', () => {
  it('level the ground 1 m past a slab, and fill no steeper than 1 in 2 (CE-15, CE-07)', () => {
    expect(LEVEL_AREA_PAST_SLAB).toBe(1)
    expect(STEEPEST_FILL_BATTER).toBe(2)
    expect(DEFAULT_EARTHWORKS).toMatchObject({ margin: LEVEL_AREA_PAST_SLAB, fillBatter: STEEPEST_FILL_BATTER })
    expect(earthworksOf(plan()).margin).toBe(1)
  })

  it('leave a saved project’s own values as they were saved', () => {
    const old = normalizePlan({ ...plan(), earthworks: { margin: 0.5, cutBatter: 1, fillBatter: 1, subfloor: 0.4 } })
    expect(earthworksOf(old)).toMatchObject({ margin: 0.5, cutBatter: 1, fillBatter: 1 })
    // Its steeper fill is still offered, so it shows as saved, and is flagged.
    expect(fillBatterChoices(1)).toEqual([1, 2, 3, 4])
    expect(fillTooSteep(1)).toBe(true)
    expect(batterChoiceLabel(1, true)).toBe('1 in 1 (45°), too steep for fill')
  })

  it('offer no fill slope steeper than 1 in 2, and say which can be mown (CE-07)', () => {
    // Slopes only: a wall is each levelled thing's edge choice now, not a slope (src/plan/edges.ts).
    expect(fillBatterChoices()).toEqual([2, 3, 4])
    expect(fillBatterChoices(2)).toEqual([2, 3, 4])
    expect(fillTooSteep(0)).toBe(false)
    expect(batterChoiceLabel(1)).toBe('1 in 1 (45°)')
    expect(batterChoiceLabel(3)).toBe('1 in 3 (18°), can be mown')
  })

  it('propose sleeper walls up to 1 m held back, block above, and block for the step between the house’s pads (CE-16)', () => {
    expect(SLEEPER_MAX_RETAINED).toBe(1)
    expect(proposedWallThickness(0.8)).toBeLessThan(SLEEPER_MAX_THICKNESS)
    expect(proposedWallThickness(1)).toBeLessThan(SLEEPER_MAX_THICKNESS)
    expect(proposedWallThickness(1.2)).toBeGreaterThan(SLEEPER_MAX_THICKNESS)
    const path: WallSuggestion['path'] = [
      [0, 0],
      [5, 0],
    ]
    expect(suggestedWalls(plan(), { path, kind: 'cut', height: 0.7 }, [0, 0])[0].thickness).toBeLessThan(SLEEPER_MAX_THICKNESS)
    expect(suggestedWalls(plan(), { path, kind: 'cut', height: 1.4 }, [0, 0])[0].thickness).toBeGreaterThan(SLEEPER_MAX_THICKNESS)
    expect(suggestedWalls(plan(), { path, kind: 'cut', height: 0.7, step: true }, [0, 0])[0].thickness).toBeGreaterThan(SLEEPER_MAX_THICKNESS)
  })

  it('count the face of the walls the earthworks imply that would be sleepers (CE-16)', () => {
    const w = (height: number, face: number, step?: true) => ({ height, face, path: [[0, 0], [face / height, 0]], step }) as unknown as WallSuggestion
    const totals = impliedTotals([w(0.8, 4), w(1.5, 6), w(0.7, 2, true)])!
    expect(totals.face).toBe(12)
    // Not the tall one, nor the step between the house's pads, which is against the house.
    expect(totals.sleeperFace).toBe(4)
  })

  it('bulk dug earth up by a quarter on the trucks (NU-22, CE-14)', () => {
    expect(BULKING).toBe(1.25)
    expect(looseVolume(40)).toBe(50)
  })
})
