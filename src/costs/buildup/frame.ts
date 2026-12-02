// Not built up yet: wall frames and roof trusses, timber and steel. Until it is, its lines stay at their flat rates. See README.md here.

import { frameTakeoff } from '../takeoff/frame'
import { defineTrade } from './parts'

export default defineTrade({
  id: 'frame',
  label: 'Wall frames and roof trusses',
  rates: [],
  prices: [],
  takeoff: frameTakeoff,
  build: () => null,
})
