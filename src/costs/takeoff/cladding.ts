// What the outside walls are made of needs counted: the walls' area as the estimate's walls lines
// have it (q.walls, with the part drawn as masonry apart), the length along their base, the
// corners, and each opening in them. Worked out for the estimate only, from the settled plan.

import type { Vec2 } from '../../lib/geom'
import { levelSummaries } from '../../plan/keyNumbers'
import type { Plan } from '../../plan/model'
import type { DesignQuantities } from '../../plan/quantities'

/** One set of outside walls: all of them, those drawn as masonry, or the rest. */
export interface WallSet {
  /** Wall area less windows and doors (m²): the walls line's own quantity. */
  net: number
  /** Length along the walls' base, every level's (m). */
  base: number
  /** Height of the corners up the walls, inside and outside corners alike (m). */
  corners: number
  /** The openings in these walls. */
  openings: {
    count: number
    /** Their widths added up (m). */
    width: number
    /** Round each opening's edges, sides, head and sill (m). */
    edge: number
  }
}

export interface CladdingTakeoff {
  all: WallSet
  /** The walls drawn as masonry (300 mm and over): priced as double brick whatever Materials picks. */
  masonry: WallSet
  /** The other outside walls. */
  clad: WallSet
  /** All of them but those standing on retaining walls (block, on a line of their own). */
  rest: WallSet
  /** How many walls are drawn as masonry: as the estimate's walls lines count them. */
  masonryWalls: number
}

/** A turn sharper than this along an outline is a corner of the walls (radians). */
const CORNER_TURN = (20 * Math.PI) / 180

/** How many corners a ring of the outline has. */
function cornersOf(ring: Vec2[]): number {
  let n = 0
  for (let i = 0; i < ring.length; i++) {
    const a = ring[(i + ring.length - 1) % ring.length]
    const b = ring[i]
    const c = ring[(i + 1) % ring.length]
    const t = Math.abs(Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])))
    if (t > CORNER_TURN) n++
  }
  return n
}

export function claddingTakeoff(plan: Plan, q: DesignQuantities): CladdingTakeoff | null {
  const w = q.walls
  if (!(w.net > 0)) return null
  // Corners up each level's height, from the outline the floor areas come from.
  let corners = 0
  for (const s of levelSummaries(plan)) for (const ring of s.gross.outlines) corners += cornersOf(ring) * s.level.height
  const mas = w.masonry
  // The base and the corners are shared out by area; the openings are each in their own wall.
  const share = mas && w.gross > 0 ? Math.min(1, mas.gross / w.gross) : 0
  // Walls on retaining walls are block, priced on a line of their own: neither clad nor masonry.
  const blk = w.block
  const blockShare = blk && w.gross > 0 ? Math.min(1 - share, blk.gross / w.gross) : 0
  const every = q.outsideOpenings ?? []
  const opened = every.filter(o => !o.block)
  const set = (net: number, part: number, pick: (masonry: boolean) => boolean, from = opened): WallSet => {
    const os = from.filter(o => pick(o.masonry))
    return {
      net,
      base: w.perimeter * part,
      corners: corners * part,
      openings: { count: os.length, width: os.reduce((t, o) => t + o.width, 0), edge: os.reduce((t, o) => t + 2 * (o.width + o.height), 0) },
    }
  }
  return {
    all: set(w.net, 1, () => true, every),
    rest: set(Math.max(0, w.net - (blk?.net ?? 0)), 1 - blockShare, () => true),
    masonry: set(mas?.net ?? 0, share, m => m),
    clad: set(Math.max(0, w.net - (mas?.net ?? 0) - (blk?.net ?? 0)), 1 - share - blockShare, m => !m),
    masonryWalls: mas?.count ?? 0,
  }
}
