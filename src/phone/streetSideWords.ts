// Site › Block's street side, for links to it and its picker's words (src/phone/StreetSide.tsx).

import { navigate, useRouter } from '../nav/router'
import { tabRoute } from '../nav/route'
import type { StreetSide } from './camera'

/** Where Site › Block's street side is, for links to it. */
export const STREET_SIDE_ID = 'street-side'

/** Go to Site › Block's street side, from wherever you are. */
export const goToStreetSide = () => navigate(tabRoute(useRouter.getState().route, 'site', 'block'), { focus: STREET_SIDE_ID })

const SIDE_NAME: Record<Exclude<StreetSide, 'auto'>, string> = { N: 'North side', E: 'East side', S: 'South side', W: 'West side' }

/** The picker's words for each choice: "Not set" until one is picked, never a side taken for it. */
export function streetSideLabel(side: StreetSide): string {
  return side === 'auto' ? 'Not set' : SIDE_NAME[side]
}

/**
 * Under the picker while it's not set: what Street view in 3D looks from meanwhile, the low side (a
 * level block has none, so it says which side), so the low side isn't quietly taken for the street.
 */
export function streetUnsetNote(low: string, level = false): string {
  return level ? `Not set yet: Street view in 3D looks from the ${low} until it is.` : `Not set yet: Street view in 3D looks from the low side (${low}) until it is.`
}
