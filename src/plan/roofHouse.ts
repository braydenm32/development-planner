// Roof the house in one go (U16): every room's walls get the roof that "Roof this building" would
// give a click inside it, once per building, on the level that roof belongs on.

import { pointInPolygon } from '../lib/geom'
import type { Plan } from './model'
import { addRoof } from './ops'
import type { RoofDefaults } from './store'
import { roofTarget } from './roofline'

/** The plan with a roof over every room that has none. The same plan when there's nothing to roof. */
export function roofTheHouse(plan: Plan, d: RoofDefaults): Plan {
  let out = plan
  for (const room of plan.rooms) {
    const t = roofTarget(out, room.level, room.at)
    if (!t) continue
    const [x, y] = room.at
    if (out.roofs.some(r => r.level === t.level && pointInPolygon(x, y, r.pts))) continue
    out = addRoof(out, t.level, t.outline, d)
  }
  return out
}
