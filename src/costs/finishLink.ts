// Finishes (how the house looks in 3D, kept with each design) and the estimate's materials (what
// it is priced as, shared by every design) are chosen in two places on purpose. Each says what the
// other has, and where the cladding or the roof differ it offers to make the other match: one
// press, never by itself (REVIEW-3, DRAW-6). Only the pairs that mean the same thing are matched:
// a rendered or plain wall, or fibre cement, has no single partner, so nothing is offered for it.

import type { RoofFinish, WallFinish } from '../finishes/model'
import { WALL_FINISHES, ROOF_FINISHES } from '../finishes/model'
import { CHOICES, type Choices } from './rates'

/** The estimate's wall choice for a look, where there is one. */
const WALL_PRICE: Partial<Record<WallFinish, Choices['walls']>> = { brick: 'brick', weatherboard: 'weatherboard' }
/** The look for the estimate's wall choice, where there is one. */
const WALL_LOOK: Partial<Record<Choices['walls'], WallFinish>> = { brick: 'brick', 'double-brick': 'brick', weatherboard: 'weatherboard' }
const ROOF_PRICE: Partial<Record<RoofFinish, Choices['roof']>> = { metal: 'colorbond', tiles: 'concrete-tile' }
const ROOF_LOOK: Partial<Record<Choices['roof'], RoofFinish>> = { colorbond: 'metal', 'concrete-tile': 'tiles', terracotta: 'tiles' }

export interface Looks {
  walls: WallFinish
  roof: RoofFinish
}

/** What to set in the estimate so it prices the look: only the parts that differ and have a partner. */
export function priceForLook(look: Looks, priced: Pick<Choices, 'walls' | 'roof'>): Partial<Pick<Choices, 'walls' | 'roof'>> {
  const out: Partial<Pick<Choices, 'walls' | 'roof'>> = {}
  const w = WALL_PRICE[look.walls]
  if (w && WALL_LOOK[priced.walls] !== look.walls) out.walls = w
  const r = ROOF_PRICE[look.roof]
  if (r && ROOF_LOOK[priced.roof] !== look.roof) out.roof = r
  return out
}

/** What to set in Finishes so the 3D shows what's priced: only the parts that differ and have a partner. */
export function lookForPrice(priced: Pick<Choices, 'walls' | 'roof'>, look: Looks): Partial<Looks> {
  const out: Partial<Looks> = {}
  const w = WALL_LOOK[priced.walls]
  if (w && w !== look.walls) out.walls = w
  const r = ROOF_LOOK[priced.roof]
  if (r && r !== look.roof) out.roof = r
  return out
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
const priceName = <G extends 'walls' | 'roof'>(g: G, id: Choices[G]) => CHOICES[g].options.find(o => o.id === id)?.label ?? id

/** "brick veneer walls and a Colorbond roof": the estimate's cladding and roof in words. */
export function pricedText(priced: Pick<Choices, 'walls' | 'roof'>): string {
  return `${lower(priceName('walls', priced.walls))} walls and a ${priceName('roof', priced.roof)} roof`
}

/** "brick walls and a metal sheeting roof", or "plain walls…": the 3D look in words. */
export function lookText(look: Looks): string {
  const w = WALL_FINISHES.find(x => x.id === look.walls)?.label ?? look.walls
  const r = look.roof === 'tiles' ? 'tiled' : lower(ROOF_FINISHES.find(x => x.id === look.roof)?.label ?? look.roof)
  return `${lower(w)} walls and a ${r} roof`
}
