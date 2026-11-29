// Add and Dismiss for a suggested retaining wall, from the plan or the panel.

import type { Survey } from '../lib/survey'
import type { Heightfield } from '../lib/terrain'
import type { Vec2 } from '../lib/geom'
import { wallLength, type Plan, type Wall } from '../plan/model'
import { retainingProfile } from '../plan/retaining'
import { usePlan } from '../plan/store'
import { earthFrom, earthInputs } from '../plan/useEarthworks'
import { showToast } from '../safety/store'
import type { WallSuggestion } from './suggest'
import { addSuggestedWall, dismissSuggestion } from './walls'

/**
 * What the toast says once a suggestion's walls are in: their height measured on the finished ground
 * worked out again with them in place (just as their panel and the strip measure it), not the
 * suggestion's estimate, and any return wall that came with it.
 */
export function addedText(plan: Plan, walls: Wall[], survey: Pick<Survey, 'origin' | 'boundary'>, natural: Heightfield | null): string {
  const main = walls.reduce((a, b) => (wallLength(b) > wallLength(a) ? b : a), walls[0])
  const returns = walls.filter(w => w !== main)
  const lengths = returns.map(w => `${wallLength(w).toFixed(1)} m`)
  // One suggestion that turns corners is one wall in pieces: said as its lengths "round the corner", not as "returns".
  const what = !returns.length ? 'Retaining wall' : returns.length === 1 ? 'An L-shaped retaining wall' : 'A retaining wall'
  const also = !returns.length ? '' : ` (${wallLength(main).toFixed(1)} m${lengths.map(l => ` + ${l}`).join('')} round the corner${returns.length > 1 ? 's' : ''})`
  if (!natural) return `${what} added there${also}. Its panel is open to change it.`
  const ground = earthFrom(natural, survey.boundary, earthInputs(plan, survey)).result.grid
  const held = Math.max(...walls.map(w => retainingProfile(w, plan, survey.origin, ground).maxHeight))
  return `${what} added there${also}, holding back up to ${held.toFixed(2)} m. Its panel is open to change it.`
}

/**
 * Add a suggested wall to the plan (one undo step), select it so its panel opens to change it (as
 * after drawing one, TI-20), and say so.
 */
export function addSuggestion(s: WallSuggestion, survey: Pick<Survey, 'origin' | 'boundary'>, natural: Heightfield | null) {
  const st = usePlan.getState()
  if (!st.plan) return
  const { plan, walls } = addSuggestedWall(st.plan, s, survey.origin)
  st.commit(() => plan)
  const main = walls.length ? walls.reduce((a, b) => (wallLength(b) > wallLength(a) ? b : a), walls[0]) : null
  if (main) usePlan.getState().select({ type: 'wall', id: main.id })
  const after = usePlan.getState().plan
  showToast({
    text: walls.length ? addedText(plan, walls, survey, natural) : 'Retaining wall added there.',
    // Only while the wall is the last change, so Undo never takes back something else.
    undo: () => {
      if (usePlan.getState().plan === after) usePlan.getState().undo()
    },
  })
}

/** Turn a suggestion down (one undo step). */
export function dismissWall(s: WallSuggestion, origin: Vec2) {
  usePlan.getState().commit(p => dismissSuggestion(p, s, origin))
}
