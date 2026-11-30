// What Earthworks' list of pools and tanks shows of each (./PoolsAndTanks.tsx): its own dig, how it
// sits, and starting the Furniture tool on a new one.

import { volumesWithout } from '../lib/earthworks'
import { navigate } from '../nav/router'
import { groundApplies, isPiecesOwn } from '../plan/groundPieces'
import type { Furniture, Plan } from '../plan/model'
import { usePlan } from '../plan/store'
import type { Earth } from '../plan/useEarthworks'

/** The pieces that can go in the ground, as the catalogue has them, in the order they're offered. */
export const GROUND_PIECES = ['pool', 'tank'] as const

/** What a piece in or on the ground digs and fills, its own share of the whole (m³), or null when it moves no earth. */
export function pieceVolumes(earth: Earth | null, f: Pick<Furniture, 'id'>): { cut: number; fill: number } | null {
  if (!earth || !earth.prep.platforms.some(p => isPiecesOwn(f.id, p.id))) return null
  const rest = volumesWithout(earth.prep, p => isPiecesOwn(f.id, p.id))
  return { cut: Math.max(0, earth.result.cut - rest.cut), fill: Math.max(0, earth.result.fill - rest.fill) }
}

/** How a piece sits, in a few words. */
export function sitsText(plan: Plan, f: Furniture): string {
  if (!groundApplies(plan, f)) return 'stands on its floor (inside the house or upstairs)'
  return f.ground?.sits === 'in' ? 'in the ground' : f.ground?.sits === 'above' ? 'on a level base' : 'at its floor, as drawn'
}

/** Start the Furniture tool on a pool or a tank, in Design › Interior › Furniture, to put one on the plan. */
export function startGroundPiece(kind: (typeof GROUND_PIECES)[number]) {
  const st = usePlan.getState()
  st.setFurnitureDefaults({ ...st.furnitureDefaults, kind })
  navigate({ kind: 'app', area: 'design', tab: 'furniture', view: 'plan' })
  st.setTool('furniture')
}
