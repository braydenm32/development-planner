// A suggested wall's Add and Dismiss on the plan are big enough to hit (AX-31): 24 px high, with
// Dismiss 24 px square, a gap between them, and the tag's reserved width covering both.

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Suggested } from '../SuggestedWall'
import type { WallSuggestion } from '../suggest'
import { placeTags, tagSize } from '../tags'

const wall = { key: 'w', source: 'pad', kind: 'cut', rule: 'boundary', path: [], a: [0, 0], b: [4, 0], level: 45, height: 1, face: 4, why: 'The batter would cross the boundary', engineer: true } as unknown as WallSuggestion

const buttons = (html: string) =>
  [...html.matchAll(/<g class="grade-suggest-btn[^"]*" role="button" aria-label="([^"]+)" transform="translate\(([-\d.]+) ([-\d.]+)\)"><rect width="(\d+)" height="(\d+)"/g)].map(m => ({ name: m[1], x: +m[2], y: +m[3], w: +m[4], h: +m[5] }))

describe('a suggested wall’s buttons on the plan', () => {
  const html = renderToStaticMarkup(
    <svg>
      <Suggested n={1} s={wall} at={[100, 100]} readOnly={false} onAdd={() => {}} onDismiss={() => {}} />
    </svg>,
  )
  const [add, dismiss] = buttons(html)

  it('are each at least 24 px each way', () => {
    expect(add.name).toMatch(/^Add suggested wall 1, [0-9.]+ m, holding back [0-9.]+ m$/)
    expect(dismiss.name).toBe('Dismiss suggested wall 1')
    for (const b of [add, dismiss]) {
      expect(b.w).toBeGreaterThanOrEqual(24)
      expect(b.h).toBeGreaterThanOrEqual(24)
    }
  })

  it('sit side by side with a gap, inside the room the tag keeps for them', () => {
    expect(dismiss.x - (add.x + add.w)).toBeGreaterThanOrEqual(4)
    const { w, total } = tagSize(wall.height, true)
    expect(dismiss.x + dismiss.w).toBeLessThanOrEqual(total - w / 2)
  })
})

describe('a suggested wall’s tag sits outside the levelled ground, by its line (NU-24)', () => {
  it('goes on the batter’s side, away from the levelled ground', () => {
    // A suggestion runs with its levelled ground on its left on the site; on the screen (y down) a
    // line running down the page then has that ground to the screen's left, so the tag goes right.
    const line = { A: [300, 100] as [number, number], B: [300, 400] as [number, number], height: 1 }
    const [at] = placeTags([line], true)
    expect(at[0]).toBeGreaterThan(300)
  })
})

describe('a suggested wall’s tag stays in the open plan (final check, problem 4)', () => {
  it('slides left so Add and Dismiss are clear of the buttons down the right', () => {
    const line = { A: [300, 100] as [number, number], B: [300, 400] as [number, number], height: 1 }
    const { w, total } = tagSize(1, true)
    const free = placeTags([line], true)[0]
    expect(free[0] - w / 2 + total).toBeGreaterThan(330)
    const [at] = placeTags([line], true, { x0: 0, y0: 0, x1: 330, y1: 600 })
    expect(at[0] - w / 2 + total + 2).toBeLessThanOrEqual(330.01)
    expect(at[0] - w / 2 - 2).toBeGreaterThanOrEqual(0)
  })
})

describe('a suggested wall’s tag keeps out from under the view buttons (AP-10, AP-15)', () => {
  it('takes a finger’s tap 44 px tall round Add and Dismiss, without the two bands overlapping', () => {
    const html = renderToStaticMarkup(
      <svg>
        <Suggested n={1} s={wall} at={[100, 100]} readOnly={false} onAdd={() => {}} onDismiss={() => {}} />
      </svg>,
    )
    const hits = [...html.matchAll(/translate\(([-\d.]+) [-\d.]+\)"><rect [^>]*>(?:<\/rect>)?<rect class="hit" x="([-\d.]+)" y="[-\d.]+" width="(\d+)" height="(\d+)"/g)].map(m => ({ x0: +m[1] + +m[2], w: +m[3], h: +m[4] }))
    expect(hits).toHaveLength(2)
    for (const h of hits) expect(h.h).toBeGreaterThanOrEqual(44)
    expect(hits[0].x0 + hits[0].w).toBeLessThanOrEqual(hits[1].x0)
  })

  it('slides out from under a block of buttons over the plan', () => {
    // A phone's three columns of view buttons, as in the audit (x 232-380, y 120-268), and a wall running under them.
    const buttons = { x0: 232, y0: 120, x1: 380, y1: 268 }
    const line = { A: [120, 230] as [number, number], B: [330, 230] as [number, number], height: 1 }
    const view = { x0: 76, y0: 62, x1: 330, y1: 330 }
    const { w, total } = tagSize(1, true)
    const [plain] = placeTags([line], true, view)
    const under = (c: [number, number]) => c[0] - w / 2 + total + 2 > buttons.x0 && c[1] + 12 > buttons.y0 && c[1] - 12 < buttons.y1
    expect(under(plain)).toBe(true)
    const [at] = placeTags([line], true, view, [buttons])
    expect(under(at)).toBe(false)
    // Still in the open plan.
    expect(at[0] - w / 2 - 2).toBeGreaterThanOrEqual(view.x0)
    expect(at[1] + 12).toBeLessThanOrEqual(view.y1)
  })
})
