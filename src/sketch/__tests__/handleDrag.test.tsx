// Dragging a corner of a sketch line (or an end of a kept measurement) with Select: it snaps to the
// rest of the sketch, never back onto where its own line was a moment ago, so it can be moved a
// little and follows the pointer. Made-up lines only, on the test garage.

import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { snap, type SnapResult } from '../../plan/snap'
import { livePlanNow, usePlan } from '../../plan/store'
import { sketchGuides } from '../geometry'
import { addSketch, newSketch, sketchOf } from '../ops'
import { useSketchLayer, type SnapAt } from '../useSketchLayer'
import { liveValue } from '../../pointer/liveValue'

const K = 30
/** The plan to the screen at K px per m, y up the plan and down the screen. */
const S = (p: Vec2): Vec2 => [400 + p[0] * K, 400 - p[1] * K]

/**
 * The layer as PlanEditor sets it up with Select out: snapping to the whole sketch as it was when the drag began
 * (PlanEditor isn't drawn again until it's let go), 10 px about.
 */
function layer() {
  const plan = usePlan.getState().plan!
  const snapAt: SnapAt = (raw, o) => snap(raw, { walls: [], guides: sketchGuides(sketchOf(usePlan.getState().plan!)), tol: 10 / K, ...o })
  type Layer = ReturnType<typeof useSketchLayer>
  let sk: Layer | null = null
  function Probe({ take }: { take: (l: Layer) => void }) {
    take(useSketchLayer({ plan, level: 'level_ground', tool: 'select', shown: true, S, paper: S, k: K, snapAt, cursor: liveValue<SnapResult | null>(null), viewOnly: false, tag: () => null, dim: () => null }))
    return null
  }
  // A render on the server reads the stores' first state: make it the state now.
  Object.assign(usePlan.getInitialState(), usePlan.getState())
  renderToStaticMarkup(<Probe take={l => (sk = l)} />)
  return sk!
}

function withItem(kind: 'line' | 'measure', pts: Vec2[]) {
  const item = newSketch('level_ground', kind, pts)
  usePlan.getState().load(addSketch({ ...garageFloor(), walls: [], openings: [], rooms: [], areas: [] }, item))
  usePlan.getState().select({ type: 'sketch', id: item.id })
  return item
}

const at = (id: string, i: number) => sketchOf(livePlanNow()!).find(s => s.id === id)!.pts[i]

beforeEach(() => usePlan.getState().load(null))

describe('dragging a point of a sketch line', () => {
  it('moves a corner a little, off where it was', () => {
    const line = withItem('line', [
      [0, 0],
      [5, 2],
      [8, 7],
    ])
    const sk = layer()
    const [sx, sy] = S([5, 2])
    expect(sk.grabHandle(sx, sy)).toBe(true)
    // 6 px to the right and up: within 10 px of where the corner was.
    sk.drag([5 + 4.5 / K, 2 + 4.5 / K], false)
    const p = at(line.id, 1)
    expect(Math.hypot(p[0] - 5, p[1] - 2)).toBeGreaterThan(0.1)
    sk.release()
  })

  it('follows a slow drag to the pointer, a measurement’s end too', () => {
    for (const kind of ['line', 'measure'] as const) {
      const item = withItem(kind, [
        [0, 0],
        [5, 2],
        [8, 7],
      ])
      const sk = layer()
      const [sx, sy] = S([5, 2])
      expect(sk.grabHandle(sx, sy)).toBe(true)
      const seen = new Set<string>()
      let to: Vec2 = [5, 2]
      for (let i = 1; i <= 45; i++) {
        to = [5 + (i * 2) / K, 2 + (i * 1.2) / K]
        sk.drag(to, false)
        const p = at(item.id, 1)
        seen.add(`${p[0].toFixed(3)} ${p[1].toFixed(3)}`)
      }
      sk.release()
      // Each step lands somewhere new, and the last is within a grid step of the pointer.
      expect(seen.size, kind).toBeGreaterThan(30)
      const end = at(item.id, 1)
      expect(Math.hypot(end[0] - to[0], end[1] - to[1]) * K, kind).toBeLessThan(5)
    }
  })

  it('still snaps to another line of the sketch', () => {
    const line = withItem('line', [
      [0, 0],
      [5, 2],
      [8, 7],
    ])
    const other = newSketch('level_ground', 'line', [
      [6, -3],
      [6, -1],
    ])
    usePlan.getState().load(addSketch(usePlan.getState().plan!, other))
    usePlan.getState().select({ type: 'sketch', id: line.id })
    const sk = layer()
    const [sx, sy] = S([5, 2])
    expect(sk.grabHandle(sx, sy)).toBe(true)
    sk.drag([6 + 4 / K, -1 + 3 / K], false)
    expect(at(line.id, 1)).toEqual([6, -1])
    sk.release()
  })
})
