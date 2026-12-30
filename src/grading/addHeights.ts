// The height a suggested wall will have once it's added (TI-16). A suggestion's height is read off
// the earthworks with a batter where the wall would go; once the wall is in, it stops the batter and
// the ground beside it settles a little differently, so "up to 0.98 m" after Add could follow a
// list that said 0.82 m. So each suggestion is also added in a trial, a moment after it's found,
// measured as its panel measures it, and that height is what the list, its tag and Add then say.

import { create } from 'zustand'
import type { Survey } from '../lib/survey'
import type { Plan } from '../plan/model'
import { workAside } from '../plan/earthAway'
import type { Earth } from '../plan/useEarthworks'
import { measureAdd, worth, type AddedWall } from './addMeasure'
import { needsEngineer } from '../checks/engineer'
import { whyAtHeight, type WallSuggestion } from './suggest'

export { measureAdd, type AddedWall } from './addMeasure'

/** Heights measured so far, for each earthworks result, by suggestion. */
const measured = new WeakMap<Earth, Map<string, AddedWall | null>>()

/** Bumped as heights come in, so what shows them draws again. */
export const useAddHeights = create<{ n: number }>(() => ({ n: 0 }))

/**
 * The suggestions with the heights Add will give them, where measured; the rest as they are. The
 * line that says why gives the same height. A wall the design already has (implied, a step or an
 * open edge) keeps its own height, the one the list, the strip, Costs and the checks count: what Add
 * would leave it holding is kept beside it (`adds`).
 */
export function withAddHeights(list: WallSuggestion[], earth: Earth | null): WallSuggestion[] {
  const m = earth ? measured.get(earth) : undefined
  if (!m?.size) return list
  return list.map(s => {
    const a = m.get(s.key)
    if (!a) return s
    if (s.rule === 'implied') return { ...s, adds: a.height }
    return { ...s, height: a.height, adds: a.height, why: whyAtHeight(s, a.height), engineer: needsEngineer(a.height) }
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
/** Calls off the trial out on the earthworks worker. */
let callOff: (() => void) | null = null

/**
 * Measure the suggestions a moment after they show, then draw them again. Only the latest
 * earthworks are measured: while a drag changes them, each new one puts the work off again. The
 * trials run on the earthworks worker where there is one (src/plan/earthAside.ts), the same trials
 * off the page; otherwise here.
 */
export function scheduleAddHeights(plan: Plan, list: WallSuggestion[], survey: Pick<Survey, 'origin' | 'boundary'>, earth: Earth | null) {
  if (!earth || typeof window === 'undefined' || waiting === earth) return
  const m = measured.get(earth)
  if (list.every(s => !worth(s) || m?.has(s.key))) return
  if (timer) clearTimeout(timer)
  callOff?.()
  callOff = null
  waiting = earth
  const drawn = () => useAddHeights.setState(s => ({ n: s.n + 1 }))
  const here = () => {
    measureAll(plan, list, survey, earth)
    drawn()
  }
  timer = setTimeout(() => {
    timer = null
    const have = measured.get(earth)
    const off = workAside({ kind: 'addHeights', plan, list: list.filter(s => worth(s) && !have?.has(s.key)) }, got => {
      callOff = null
      const ours = waiting === earth
      if (ours) waiting = null
      // The worker couldn't: worked out here, unless newer earthworks have taken its place.
      if (!got) return ours ? here() : undefined
      const kept = measured.get(earth) ?? new Map<string, AddedWall | null>()
      for (const [key, added] of got) if (!kept.has(key)) kept.set(key, added)
      measured.set(earth, kept)
      drawn()
    })
    if (off) callOff = off
    else {
      waiting = null
      here()
    }
  }, 250)
}
