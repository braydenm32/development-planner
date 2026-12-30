// The street side on the plan: "Street" just outside the side of the block that faces it, along
// that side, once it's set (Site › Block, Review › Checks, or the plan's question). The checks'
// front setback is measured from this side.

import type { Vec2 } from '../lib/geom'
import { PlanLayer } from '../plancanvas/PlanLayer'

/** How far out from the side the word sits (px). */
const OUT = 12

export function StreetMark({ pts, edge }: { pts: Vec2[]; edge: number }) {
  const a = pts[edge]
  const b = pts[(edge + 1) % pts.length]
  if (!a || !b) return null
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len = Math.hypot(dx, dy)
  if (len < 24) return null
  // Outward on the screen: away from the block, whichever way round its corners run.
  let area = 0
  pts.forEach(([x1, y1], i) => {
    const [x2, y2] = pts[(i + 1) % pts.length]
    area += x1 * y2 - x2 * y1
  })
  const s = area > 0 ? 1 : -1
  const nx = (s * dy) / len
  const ny = (-s * dx) / len
  const x = (a[0] + b[0]) / 2 + nx * OUT
  const y = (a[1] + b[1]) / 2 + ny * OUT
  // Along the side, the right way up.
  let ang = (Math.atan2(dy, dx) * 180) / Math.PI
  if (ang > 90) ang -= 180
  if (ang < -90) ang += 180
  return (
    <PlanLayer
      sheet="ground"
      marks={[
        {
          t: 'group',
          cls: 'street-mark',
          label: 'Street side',
          marks: [
            { t: 'line', cls: 'street-mark-edge', x1: a[0], y1: a[1], x2: b[0], y2: b[1] },
            { t: 'text', x, y, anchor: 'middle', baseline: 'central', transform: `rotate(${ang.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})`, text: 'Street' },
          ],
        },
      ]}
    />
  )
}
