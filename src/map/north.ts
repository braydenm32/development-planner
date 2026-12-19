// True north in the survey's grid from the map fit: the fit's turn from the survey grid to MGA,
// less the MGA grid's turn from true north at the block (grid convergence).

import { mgaConvergence } from '../sun/location'
import type { MapNorth } from '../sun/mapNorth'
import { middleOf } from './geo'
import type { MapPlace } from './model'

/**
 * The fit turns the survey grid anticlockwise by `rotation` onto MGA, so MGA grid north is
 * `rotation` clockwise of the survey's north; true north is the convergence anticlockwise of grid
 * north. Rounded to a hundredth of a degree, as the MGA switch in Site › Sun keeps it.
 */
export function northOfPlace(place: MapPlace): MapNorth {
  const [lon, lat] = middleOf(place.lot.ring)
  // The lot's middle to a thousandth of a degree (about 100 m): a nudge on the map leaves it, so nothing is worked out again for one.
  return { trueNorth: Number((place.fit.rotation - mgaConvergence(lat, lon)).toFixed(2)), lat: Number(lat.toFixed(3)), lon: Number(lon.toFixed(3)) }
}
