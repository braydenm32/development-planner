// Not built up yet: slab on ground, waffle pod, bearers and joists on piers, upper floor framing and flooring (the suspended slab stays flat). Until it is, its lines stay at their flat rates. See README.md here.

import { slabTakeoff } from '../takeoff/slab'
import { defineTrade } from './parts'

export default defineTrade({
  id: 'slab',
  label: 'Slab and floor',
  rates: [],
  prices: [],
  takeoff: slabTakeoff,
  build: () => null,
})
