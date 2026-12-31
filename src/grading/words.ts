// Words and small helpers the Ground panel shares: a slope as a ratio with its angle, and the
// suggested walls as the panel lists them.

import { useCheckTrees } from '../checks/siteTrees'
import type { Survey } from '../lib/survey'
import { MOWABLE_BATTER, STEEPEST_FILL_BATTER } from '../plan/builderDefaults'
import type { Plan } from '../plan/model'
import { useSettledPlan } from '../plan/settled'
import type { Earth } from '../plan/useEarthworks'
import type { BrushMode } from './model'
import type { WallSuggestion } from './suggest'
import { useMemo } from 'react'
import { useFlow } from '../flow/store'
import { planWallSuggestions, type SuggesterSettings } from './walls'
import { boundaryLeft, scheduleAddHeights, useAddHeights, withAddHeights } from './addHeights'

/** A batter's slope in words, with its angle: "1 in 2 (27°)". 0 is no batter: a retaining wall. */
export function batterLabel(b: number): string {
  if (b <= 0) return 'Retaining wall (vertical)'
  const deg = Math.round((Math.atan(1 / b) * 180) / Math.PI)
  return `1 in ${b} (${deg}°)`
}

/** The slopes offered, steepest first. A vertical edge is a thing's edge choice, Walls (src/plan/edges.ts). */
export const BATTER_CHOICES = [1, 1.5, 2, 3, 4]

/** Is this fill slope steeper than compacted fill should stand (STEEPEST_FILL_BATTER)? A wall (0) isn't a slope. */
export const fillTooSteep = (b: number) => b > 0 && b < STEEPEST_FILL_BATTER

/**
 * The fill slopes offered: none steeper than STEEPEST_FILL_BATTER (a wall is the edge choice). A plan saved with a
 * steeper one keeps it, so `current` is offered too (and flagged where it's shown).
 */
export const fillBatterChoices = (current?: number) => BATTER_CHOICES.filter(b => !fillTooSteep(b) || b === current)

/** A slope in words for a choice: the steep fill one says it's too steep, the mowable ones say so. */
export function batterChoiceLabel(b: number, fill = false): string {
  if (fill && fillTooSteep(b)) return `${batterLabel(b)}, too steep for fill`
  return b >= MOWABLE_BATTER ? `${batterLabel(b)}, can be mown` : batterLabel(b)
}

/** The suggested walls, less the implied ones (those show with the warnings). `failing`: the boundary check fails, so what would fix it is worked out even with no wall left to suggest. */
export function useSuggestions(live: Plan, survey: Survey, earth: Earth | null, failing = false): WallSuggestion[] {
  const plan = useSettledPlan(live)
  const trees = useCheckTrees()
  const settings = useSuggester()
  // With the heights Add will give them, once measured (TI-16).
  useAddHeights(s => s.n)
  const all = planWallSuggestions(plan, survey, earth, trees, settings)
  scheduleAddHeights(plan, all, survey, earth, { trees, suggester: settings, failing })
  return withAddHeights(all, earth).filter(s => s.rule !== 'implied')
}

/** What would keep the earthworks clear of the boundary where no wall suggested does (./addHeights.ts); null when there's nothing to say. */
export function useBoundaryLeft(live: Plan, survey: Survey, earth: Earth | null): string | null {
  const plan = useSettledPlan(live)
  const trees = useCheckTrees()
  const settings = useSuggester()
  useAddHeights(s => s.n)
  return boundaryLeft(planWallSuggestions(plan, survey, earth, trees, settings), earth)
}

/** The number each suggested or needed wall has on the plan's tags, by its key: the list shows the same one. */
export function useSuggestionNumbers(live: Plan, survey: Survey, earth: Earth | null): Map<string, number> {
  const plan = useSettledPlan(live)
  const trees = useCheckTrees()
  const settings = useSuggester()
  const all = planWallSuggestions(plan, survey, earth, trees, settings)
  return useMemo(() => new Map(all.map((s, i) => [s.key, i + 1])), [all])
}

/** How many walls Retaining walls suggests, without measuring what Add would make of each. */
export function useSuggestedCount(live: Plan, survey: Survey, earth: Earth | null): number {
  const plan = useSettledPlan(live)
  const trees = useCheckTrees()
  const settings = useSuggester()
  return planWallSuggestions(plan, survey, earth, trees, settings).filter(s => s.rule !== 'implied').length
}

/** The one suggester's setting, as this browser keeps it (src/flow/store.ts). */
export function useSuggester(): SuggesterSettings {
  const offers = useFlow(s => s.settings.offers)
  const offerAt = useFlow(s => s.settings.offerAt)
  return useMemo(() => ({ offers, offerAt }), [offers, offerAt])
}

/** What the brush in hand does, in a few words, so the first stroke is no surprise (AP-07). */
export function brushNow(mode: BrushMode, picking: boolean, level: number): string {
  if (picking) return 'Picking the level to paint to.'
  if (mode === 'erase') return 'The brush rubs out painted ground.'
  return `The brush ${mode === 'cut' ? 'cuts ground down' : 'fills ground up'} to RL ${level.toFixed(2)}.`
}
