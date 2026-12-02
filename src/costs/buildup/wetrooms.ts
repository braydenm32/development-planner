// Not built up yet: bathroom, toilet and laundry fit-outs (and the floor finishes line stops counting the floors tiled here). Until it is, its lines stay at their flat rates. See README.md here.

import { wetroomsTakeoff } from '../takeoff/wetrooms'
import { defineTrade } from './parts'

export default defineTrade({
  id: 'wetrooms',
  label: 'Bathrooms, toilets and laundries',
  rates: [],
  prices: [],
  takeoff: wetroomsTakeoff,
  build: () => null,
})
