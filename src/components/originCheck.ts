import type { Survey } from '../lib/survey'

/** How far from the block (m) the house can be typed: far past any real move, and short of a coordinate typed wrong. */
export const FAR_FROM_BLOCK = 1000

/** Why a typed easting or northing can't be used: it would put the house nowhere near the block. */
export function originCheck(survey: Survey, axis: 0 | 1): (v: number) => string | null {
  const at = survey.boundary.map(p => p[axis] + survey.origin[axis])
  const lo = Math.min(...at)
  const hi = Math.max(...at)
  return v => (v < lo - FAR_FROM_BLOCK || v > hi + FAR_FROM_BLOCK ? `The block is at ${Math.round(lo)} to ${Math.round(hi)}` : null)
}
