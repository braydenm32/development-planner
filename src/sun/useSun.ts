// The sun facts and the shadow diagram for the design as it is, worked out once it has settled:
// dragging a wall changes the plan many times a second, and the shadows wait until it stops.

import { useEffect, useMemo, useState } from 'react'
import type { Survey } from '../lib/survey'
import { whenStill } from '../pointer/still'
import type { Heightfield, Terrain } from '../lib/terrain'
import type { Plan } from '../plan/model'
import { useSettledPlan } from '../plan/settled'
import type { Earth } from '../plan/useEarthworks'
import { useMapNorth } from './mapNorth'
import { keptShadowDiagram, keptSunFacts, winterDay, type ShadowDiagram, type SiteInput, type SunFacts } from './facts'

/** How long the design must sit still before the sun is worked out again (ms). */
const SETTLE_MS = 300

/** The ground shadows fall on: the finished ground once it's cut or filled. */
export const groundFor = (terrain: Terrain, earth: Earth | null | undefined): Heightfield => earth?.result.grid ?? terrain.grid

/**
 * The input as it was when it last sat still; a new survey (another project) goes straight through,
 * and so does an input whose result is `ready` (a background worker has already worked it out).
 */
function useSettled(input: SiteInput, ready = false): SiteInput {
  const [settled, setSettled] = useState(input)
  const sameSite = settled.boundary === input.boundary && settled.origin === input.origin
  const wait = sameSite && !ready
  const shown = wait ? settled : input
  useEffect(() => {
    if (settled === input) return
    // Another site, or a result that's ready, shows at once (see `shown`); this only catches the kept input up.
    // The rest wait for the design, and then the pointer (src/pointer/still.ts), to rest: the shadows take a moment.
    let callOff: (() => void) | undefined
    const t = setTimeout(() => (callOff = wait ? whenStill(() => setSettled(input)) : (setSettled(input), undefined)), wait ? SETTLE_MS : 0)
    return () => {
      clearTimeout(t)
      callOff?.()
    }
  }, [input, settled, wait])
  return shown
}

function useSiteInput(plan: Plan, survey: Survey, terrain: Terrain, earth: Earth | null | undefined): SiteInput {
  const ground = groundFor(terrain, earth)
  // North from the map fit (src/sun/mapNorth.ts) turns the shadows too.
  const north = useMapNorth(s => s.north)
  return useMemo(() => ({ plan, boundary: survey.boundary, origin: survey.origin, ground, date: winterDay(), north: north?.trueNorth }), [plan, survey, ground, north])
}

/** Hours of sun on the living areas and the shadow over the boundary, on 21 June. */
export function useSunFacts(plan: Plan, survey: Survey, terrain: Terrain, earth: Earth | null | undefined): SunFacts {
  const input = useSiteInput(useSettledPlan(plan), survey, terrain, earth)
  const settled = useSettled(input, keptSunFacts.has(input))
  return useMemo(() => keptSunFacts(settled), [settled])
}

/** The house's shadows at 9 am, 12 pm and 3 pm on 21 June; null while `on` is false. */
export function useShadowDiagram(plan: Plan, survey: Survey, terrain: Terrain, earth: Earth | null | undefined, on: boolean): ShadowDiagram | null {
  const settled = useSettled(useSiteInput(plan, survey, terrain, earth))
  return useMemo(() => (on ? keptShadowDiagram(settled) : null), [settled, on])
}
