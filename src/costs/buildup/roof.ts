// Not built up yet: Colorbond, concrete tile and terracotta roofing. Until it is, its lines stay at their flat rates. See README.md here.

import { roofTakeoff } from '../takeoff/roof'
import { defineTrade } from './parts'

export default defineTrade({
  id: 'roof',
  label: 'Roofing',
  rates: [],
  prices: [],
  takeoff: roofTakeoff,
  build: () => null,
})
