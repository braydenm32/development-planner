// Not built up yet: linings, insulation, cornice and paint, and the fix-out (skirting, architraves, wardrobes); the inside face of masonry walls is rendered, not lined (masonryInsideFace in ./cladding.ts). Until it is, its lines stay at their flat rates. See README.md here.

import { liningsTakeoff } from '../takeoff/linings'
import { defineTrade } from './parts'

export default defineTrade({
  id: 'linings',
  label: 'Linings and fix-out',
  rates: [],
  prices: [],
  takeoff: liningsTakeoff,
  build: () => null,
})
