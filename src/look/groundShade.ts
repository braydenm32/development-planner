// The shade where the house meets the ground: ground close to an outside wall gets less of the
// sky, so it's a little darker, fading out over a metre or two. Worked out once per change to
// the house and painted into the ground's colours, so it costs nothing to draw (a cheap stand-in
// for ambient occlusion, which would cost every frame).

import type { Vec2 } from '../lib/geom'
import { houseWalls, sortedLevels, toSite, type Plan } from '../plan/model'

/** How dark the ground gets right against a wall (0 none, 1 black), and how fast it fades (m). */
export const SHADE_DEPTH = 0.32
export const SHADE_FADE = 0.9
/** Past this far from every wall (m), the ground is left alone. */
const REACH = SHADE_FADE * 4

/** The outside walls of the lowest level that has any, as segments in the site's frame (x east, y north). */
export function footprintSegments(plan: Plan, origin: Vec2): [Vec2, Vec2][] {
  const outside = houseWalls(plan.walls).filter(w => w.kind === 'external')
  // An empty level below the house (just added, nothing drawn yet) doesn't meet the ground.
  const lowest = sortedLevels(plan).find(l => outside.some(w => w.level === l.id))?.id
  return outside.filter(w => lowest === undefined || w.level === lowest).map(w => [toSite(w.a, plan.placement, origin), toSite(w.b, plan.placement, origin)])
}

function segDistance(px: number, py: number, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / len2)) : 0
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy))
}

/** How much light each point keeps (1 all, less near a wall). `xy` is [x0, y0, x1, y1, …] in the site's frame. */
export function groundShade(xy: ArrayLike<number>, segs: [Vec2, Vec2][]): Float32Array {
  const n = Math.floor(xy.length / 2)
  const out = new Float32Array(n).fill(1)
  if (!segs.length) return out
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [a, b] of segs) {
    minX = Math.min(minX, a[0], b[0])
    maxX = Math.max(maxX, a[0], b[0])
    minY = Math.min(minY, a[1], b[1])
    maxY = Math.max(maxY, a[1], b[1])
  }
  for (let i = 0; i < n; i++) {
    const x = xy[2 * i]
    const y = xy[2 * i + 1]
    if (x < minX - REACH || x > maxX + REACH || y < minY - REACH || y > maxY + REACH) continue
    let d = Infinity
    for (const [a, b] of segs) d = Math.min(d, segDistance(x, y, a, b))
    if (d < REACH) out[i] = 1 - SHADE_DEPTH * Math.exp(-d / SHADE_FADE)
  }
  return out
}
