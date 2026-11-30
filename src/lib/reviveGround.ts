// Ground handed between the page and a background worker arrives as plain data: its numbers
// without what it can do. This makes it ground again (and the natural ground behind it, if it has one).

import { Heightfield } from './terrain'

/** What a Heightfield is once it has crossed to (or from) a worker. */
export type PlainGround = Pick<Heightfield, 'x0' | 'y0' | 'cell' | 'nx' | 'ny' | 'z'> & { natural?: PlainGround }

export function reviveGround(g: PlainGround): Heightfield {
  if (g instanceof Heightfield) return g
  const out = new Heightfield(g.x0, g.y0, g.cell, g.nx, g.ny, g.z)
  if (g.natural) out.natural = reviveGround(g.natural)
  return out
}
