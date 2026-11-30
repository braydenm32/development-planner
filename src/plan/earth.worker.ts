// The cut and fill worked out off the page's thread: the same earthFrom the page uses, on the
// natural ground it was sent once, with the level that balances cut and fill found while it's here.
// It remembers each levelled area's shape between changes, as the page does (prepareEarthworks).

import { balancingShift } from '../lib/earthworks'
import type { Vec2 } from '../lib/geom'
import { reviveGround, type PlainGround } from '../lib/reviveGround'
import type { Heightfield } from '../lib/terrain'
import { earthFrom, type Earth, type EarthInputs } from './useEarthworks'

export type EarthJob = { site: { ground: PlainGround; boundary: Vec2[] } } | { id: number; key: string }
/** The earthworks without the natural ground, which the page already has. */
export type EarthAnswer = { id: number; earth: Earth; shift: number | null } | { id: number; error: string }

let ground: Heightfield | null = null
let boundary: Vec2[] = []

self.onmessage = (e: MessageEvent<EarthJob>) => {
  const m = e.data
  if ('site' in m) {
    ground = reviveGround(m.site.ground)
    boundary = m.site.boundary
    return
  }
  let answer: EarthAnswer
  try {
    if (!ground) throw new Error('No ground yet')
    const earth = earthFrom(ground, boundary, JSON.parse(m.key) as EarthInputs)
    const shift = earth.platforms.length > 0 ? balancingShift(earth.prep) : null
    const { x0, y0, cell, nx, ny, z } = earth.result.grid
    answer = {
      id: m.id,
      shift,
      earth: {
        ...earth,
        prep: { ...earth.prep, natural: undefined as unknown as Heightfield },
        result: { ...earth.result, grid: { x0, y0, cell, nx, ny, z } as Heightfield },
      },
    }
  } catch (err) {
    answer = { id: m.id, error: (err as Error)?.message || 'The earthworks didn’t work' }
  }
  ;(self as unknown as Worker).postMessage(answer)
}
