// The height a suggested wall will have once it's added (TI-16). A suggestion's height is read off
// the earthworks with a batter where the wall would go; once the wall is in, it stops the batter and
// the ground beside it settles a little differently, so "up to 0.98 m" after Add could follow a
// list that said 0.82 m. So each suggestion is also added in a trial, a moment after it's found,
// measured as its panel measures it, and that height is what the list, its tag and Add then say.

import { create } from 'zustand'
import type { Survey } from '../lib/survey'
import { wallLength, type Plan } from '../plan/model'
import { retainingProfile } from '../plan/retaining'
import { earthFrom, earthInputs, type Earth } from '../plan/useEarthworks'
import type { WallSuggestion } from './suggest'
import { addSuggestedWall } from './walls'

/** What Add will make of a suggestion: its height on the ground worked out again with it in, and its pieces' lengths (m). */
export interface AddedWall {
  height: number
  lengths: number[]
}

/** Measure what Add would make of a suggestion, without changing the plan. */
export function measureAdd(plan: Plan, s: WallSuggestion, survey: Pick<Survey, 'origin' | 'boundary'>, earth: Earth): AddedWall | null {
  const { plan: next, walls } = addSuggestedWall(plan, s, survey.origin)
  if (!walls.length) return null
  const ground = earthFrom(earth.prep.natural, survey.boundary, earthInputs(next, survey)).result.grid
  return { height: Math.max(...walls.map(w => retainingProfile(w, next, survey.origin, ground).maxHeight)), lengths: walls.map(wallLength) }
}

/** Heights measured so far, for each earthworks result, by suggestion. */
const measured = new WeakMap<Earth, Map<string, AddedWall | null>>()

/** Bumped as heights come in, so what shows them draws again. */
export const useAddHeights = create<{ n: number }>(() => ({ n: 0 }))

/** Which suggestions are worth measuring: not the steps between the house's own pads, which are in the design already. */
const worth = (s: WallSuggestion) => !s.step

/** The suggestions with the heights Add will give them, where measured; the rest as they are. */
export function withAddHeights(list: WallSuggestion[], earth: Earth | null): WallSuggestion[] {
  const m = earth ? measured.get(earth) : undefined
  if (!m?.size) return list
  return list.map(s => {
    const a = m.get(s.key)
    return a ? { ...s, height: a.height } : s
  })
}

/** Measure every suggestion now (as a test, or a print, would). */
export function measureAll(plan: Plan, list: WallSuggestion[], survey: Pick<Survey, 'origin' | 'boundary'>, earth: Earth) {
  const m = measured.get(earth) ?? new Map<string, AddedWall | null>()
  for (const s of list) if (worth(s) && !m.has(s.key)) m.set(s.key, measureAdd(plan, s, survey, earth))
  measured.set(earth, m)
}

let timer: ReturnType<typeof setTimeout> | null = null
let waiting: Earth | null = null

/**
 * Measure the suggestions a moment after they show, then draw them again. Only the latest
 * earthworks are measured: while a drag changes them, each new one puts the work off again.
 */
export function scheduleAddHeights(plan: Plan, list: WallSuggestion[], survey: Pick<Survey, 'origin' | 'boundary'>, earth: Earth | null) {
  if (!earth || typeof window === 'undefined' || waiting === earth) return
  const m = measured.get(earth)
  if (list.every(s => !worth(s) || m?.has(s.key))) return
  if (timer) clearTimeout(timer)
  waiting = earth
  timer = setTimeout(() => {
    timer = null
    waiting = null
    measureAll(plan, list, survey, earth)
    useAddHeights.setState(s => ({ n: s.n + 1 }))
  }, 250)
}
