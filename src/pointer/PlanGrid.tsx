// The grid under the plan, when the Key's Grid switch is on: squares in the house's own frame
// (so walls drawn square sit on its lines), 1 m to a square at most zooms, finer zoomed in and
// bigger zoomed out, with a bolder line every few. Points snap every 50 mm, so every line is one
// they can land on. And the two switches themselves, for the Key.

import type { Vec2 } from '../lib/geom'
import type { Hatch } from '../plancanvas/picture'
import { PlanLayer } from '../plancanvas/PlanLayer'
import { gridSteps } from './grid'
import { FREE_KEY, useSnapping } from './snapping'

const sizeText = (m: number) => (m < 1 ? `${Math.round(m * 1000)} mm` : `${m} m`)

export function PlanGrid({ S, k, size }: { S: (p: Vec2) => Vec2; k: number; size: { w: number; h: number } }) {
  const on = useSnapping(s => s.grid)
  if (!on) return null
  const o = S([0, 0])
  const x = S([1, 0])
  const y = S([0, 1])
  // The house frame to the screen, so the squares turn with the plan.
  const matrix = `matrix(${(x[0] - o[0]).toFixed(4)} ${(x[1] - o[1]).toFixed(4)} ${(y[0] - o[0]).toFixed(4)} ${(y[1] - o[1]).toFixed(4)} ${o[0].toFixed(2)} ${o[1].toFixed(2)})`
  const { fine, bold } = gridSteps(k)
  const squares = (id: string, gap: number, cls: string): Hatch => ({ t: 'hatch', id, gap, transform: matrix, mark: 'squares', cls, width: 1 / k })
  return (
    <PlanLayer
      sheet="ground"
      marks={[
        {
          t: 'group',
          cls: 'plan-grid',
          unread: true,
          marks: [
            { t: 'defs', items: [squares('plan-grid-fine', fine, 'fine'), squares('plan-grid-bold', bold, 'bold')] },
            { t: 'rect', w: size.w, h: size.h, paint: { fill: 'url(#plan-grid-fine)' } },
            { t: 'rect', w: size.w, h: size.h, paint: { fill: 'url(#plan-grid-bold)' } },
          ],
        },
      ]}
    />
  )
}

/** The Key's Snapping and Grid switches. */
export function SnapKey({ k }: { k: number }) {
  const { on, grid, setOn, setGrid } = useSnapping()
  const { fine, bold } = gridSteps(k)
  return (
    <>
      <label className="check snap-key" title={`Points snap to corners, walls, square angles and every 50 mm. Hold ${FREE_KEY} to turn it off for one move; hold Shift to keep a line square.`}>
        <input type="checkbox" checked={on} onChange={e => setOn(e.target.checked)} />
        Snapping
      </label>
      <label className="check snap-key">
        <input type="checkbox" checked={grid} onChange={e => setGrid(e.target.checked)} />
        Grid{grid && <span className="muted"> · {sizeText(fine)} squares, bold every {sizeText(bold)}</span>}
      </label>
    </>
  )
}
