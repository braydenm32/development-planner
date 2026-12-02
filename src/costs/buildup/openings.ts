// Not built up yet: windows by size and type, internal and external doors, and electrical by points per room. Until it is, its lines stay at their flat rates. See README.md here.

import { openingsTakeoff } from '../takeoff/openings'
import { defineTrade } from './parts'

export default defineTrade({
  id: 'openings',
  label: 'Windows, doors and electrical',
  rates: [],
  prices: [],
  takeoff: openingsTakeoff,
  build: () => null,
})
