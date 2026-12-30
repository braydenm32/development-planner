// The warning on a wall that needs an engineer sits against that wall, whatever the zoom, clear of its height (journey-30).

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import { Heightfield } from '../../lib/terrain'
import { emptyPlan, type Plan, type Wall } from '../../plan/model'
import { RetainingMarks } from '../RetainingMarks'

// The ground steps up 1.5 m to the north of a wall running west to east along y = 0.
const nx = 401
const z = new Float32Array(nx * nx)
for (let j = 0; j < nx; j++) for (let i = 0; i < nx; i++) z[j * nx + i] = j * 0.05 - 10 >= 0 ? 51.5 : 50
const ground = new Heightfield(-10, -10, 0.05, nx, nx, z)
const wall: Wall = { id: 'w', level: 'level_ground', a: [-4, 0], b: [4, 0], thickness: 0.2, kind: 'retaining', retain: { high: 'left' } }
const plan: Plan = { ...emptyPlan({ e: 0, n: 0, rotation: 0, ffl: 50 }), walls: [wall] }

const marks = (k: number, props: { show?: string; tags?: boolean }) => {
  const S = (p: Vec2): Vec2 => [p[0] * k, -p[1] * k]
  const html = renderToStaticMarkup(<RetainingMarks plan={plan} walls={[wall]} origin={[0, 0]} ground={ground} show={props.show ?? null} toScreen={S} k={k} tags={props.tags} />)
  const at = (cls: string) => html.match(new RegExp(`class="${cls}[^"]*" transform="translate\\(([^ ]+) ([^ )]+)\\)`))!.slice(1, 3).map(Number)
  return { flag: at('rw-flag'), label: at(props.show ? 'rw-label' : 'rw-htag') }
}

describe('the warning on a tall retaining wall', () => {
  it('touches the middle of its wall on the low side at every zoom', () => {
    for (const k of [6, 20, 60, 200]) {
      const { flag } = marks(k, { tags: true })
      expect(flag[0]).toBeCloseTo(0, 6)
      // South, the low side, is down the screen; its circle is 11 px round and no more than 5 px off the wall's face.
      const gap = flag[1] - 11 - 0.1 * k
      expect(gap).toBeGreaterThanOrEqual(0)
      expect(gap).toBeLessThanOrEqual(5.001)
    }
  })

  it('is clear of the wall’s height label, on the other side', () => {
    for (const props of [{ tags: true }, { show: 'w' }]) {
      const { flag, label } = marks(30, props)
      expect(flag[1] - label[1]).toBeGreaterThan(11 + 11)
      expect(label[1]).toBeLessThan(0)
    }
  })
})
