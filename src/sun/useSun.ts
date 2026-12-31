// The sun facts and the shadow diagram for the design as it is, worked out once it has settled:
// dragging a wall changes the plan many times a second, and the shadows wait until it stops.

import { useEffect, useMemo, useState } from 'react'
import type { Survey } from '../lib/survey'
import { whenStill } from '../pointer/still'
import type { Terrain } from '../lib/terrain'
import type { Plan } from '../plan/model'
import { useSettledPlan } from '../plan/settled'
import type { Earth } from '../plan/useEarthworks'
import { northKey, useMapNorth } from './mapNorth'
import { groundFor, keptShadowDiagram, keptSunFacts, winterDay, type ShadowDiagram, type SiteInput, type SunFacts } from './facts'

/** How long the design must sit still before the sun is worked out again (ms). */
const SETTLE_MS = 300

/** Written without setting state: what asks has already drawn from this input. */
const note = (kept: { last: SiteInput }, input: SiteInput) => {
  kept.last = input
}

/**
 * The input as it was when it last sat still; a new survey (another project) goes straight through,
 * and so does an input whose result is `ready` (a background worker has already worked it out).
 */
function useSettled(input: SiteInput, ready = false): SiteInput {
  // The input last shown. One that went straight through is noted here as it is drawn (below), not with
  // another drawing of everything that asks.
  const [kept, setKept] = useState({ last: input })
  const was = kept.last
  const sameSite = was.boundary === input.boundary && was.origin === input.origin
  const wait = sameSite && !ready && was !== input
  const shown = wait ? was : input
  useEffect(() => {
    if (!wait) {
      note(kept, input)
      return
    }
    // The rest wait for the design, and then the pointer (src/pointer/still.ts), to rest: the shadows take a moment.
    let callOff: (() => void) | undefined
    const t = setTimeout(() => (callOff = whenStill(() => setKept({ last: input }))), SETTLE_MS)
    return () => {
      clearTimeout(t)
      callOff?.()
    }
  }, [input, kept, wait])
  return shown
}

function useSiteInput(plan: Plan, survey: Survey, terrain: Terrain, earth: Earth | null | undefined): SiteInput {
  const ground = groundFor(terrain, earth)
  // North from the map fit (src/sun/mapNorth.ts) turns the shadows too.
  const north = useMapNorth(s => s.north)
  return useMemo(() => ({ plan, boundary: survey.boundary, origin: survey.origin, ground, date: winterDay(), north: northKey(north) }), [plan, survey, ground, north])
}

/** Hours of sun on the living areas and the shadow over the boundary, on 21 June. */
export function useSunFacts(plan: Plan, survey: Survey, terrain: Terrain, earth: Earth | null | undefined): SunFacts {
  const input = useSiteInput(useSettledPlan(plan), survey, terrain, earth)
  const settled = useSettled(input, keptSunFacts.has(input))
  return useMemo(() => keptSunFacts(settled), [settled])
}

/** The house's shadows at 9 am, 12 pm and 3 pm on 21 June; null while `on` is false. */
export function useShadowDiagram(plan: Plan, survey: Survey, terrain: Terrain, earth: Earth | null | undefined, on: boolean): ShadowDiagram | null {
  const settled = useSettled(useSiteInput(useSettledPlan(plan), survey, terrain, earth))
  return useMemo(() => (on ? keptShadowDiagram(settled) : null), [settled, on])
}
