// The sun's height for the 3D view's sky and light, while the sun study is on.

import { usePlan } from '../plan/store'
import { locationOf } from '../sun/location'
import { sunAt } from '../sun/solar'
import { studyDate, useSun } from '../sun/store'

/** The sun's height above the horizon in whole degrees while the sun study is on; null with the fixed light. */
export function useSunElevation(): number | null {
  const on = useSun(s => s.on)
  const minutes = useSun(s => s.minutes)
  const month = useSun(s => s.month)
  const day = useSun(s => s.day)
  const plan = usePlan(s => s.plan)
  if (!on) return null
  const location = locationOf(plan)
  return Math.round(sunAt(location.lat, location.lon, studyDate({ month, day }), minutes).elevation)
}
