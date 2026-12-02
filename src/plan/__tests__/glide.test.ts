// Panning and zooming without redrawing (src/plan/glide.ts): the drawn plan, moved as a picture,
// puts every point where a fresh drawing at the new view would; it's spent once it runs out of
// margin or goes soft; and the drawing gets its margin only while it's moved.

import { describe, expect, it } from 'vitest'
import { GLIDE_MARGIN, GLIDE_MAX_SCALE, glideSpent, glideTransform, placeGlide, type GlideView } from '../glide'

const size = { w: 1200, h: 800 }
/** A point on the canvas, as the plan editor draws it. */
function S(p: [number, number], v: GlideView, rho: number): [number, number] {
  const x = p[0] - v.cx
  const y = p[1] - v.cy
  return [(x * Math.cos(rho) - y * Math.sin(rho)) * v.k + size.w / 2, -(x * Math.sin(rho) + y * Math.cos(rho)) * v.k + size.h / 2]
}

describe('gliding the plan', () => {
  it('puts every point where a fresh drawing would, panned, zoomed and with the page turned', () => {
    const from = { cx: 4, cy: -3, k: 42 }
    for (const rho of [0, 0.4, -2.1])
      for (const to of [from, { cx: 9.5, cy: 1, k: 42 }, { cx: 4, cy: -3, k: 70 }, { cx: -6, cy: 12, k: 17.5 }]) {
        const t = glideTransform(from, to, rho, size)
        for (const p of [
          [0, 0],
          [12.3, -7],
          [-40, 55],
        ] as [number, number][]) {
          const drawn = S(p, from, rho)
          const fresh = S(p, to, rho)
          expect(t.s * drawn[0] + t.tx).toBeCloseTo(fresh[0], 6)
          expect(t.s * drawn[1] + t.ty).toBeCloseTo(fresh[1], 6)
        }
      }
    expect(glideTransform(from, from, 0.4, size)).toEqual({ s: 1, tx: 0, ty: 0 })
  })

  it('is spent past its margin, shrunk past it, or grown soft; not before', () => {
    const at = (tx: number, ty: number, s = 1) => glideSpent({ s, tx, ty }, size)
    expect(at(0, 0)).toBe(false)
    expect(at(GLIDE_MARGIN * size.w - 1, 0)).toBe(false)
    expect(at(GLIDE_MARGIN * size.w + 1, 0)).toBe(true)
    expect(at(-GLIDE_MARGIN * size.w - 1, 0)).toBe(true)
    expect(at(0, GLIDE_MARGIN * size.h + 1)).toBe(true)
    expect(at(0, -GLIDE_MARGIN * size.h + 1)).toBe(false)
    // Zoomed about the middle of the canvas.
    const about = (s: number) => glideSpent({ s, tx: (size.w / 2) * (1 - s), ty: (size.h / 2) * (1 - s) }, size)
    expect(about(1.9)).toBe(false)
    expect(about(GLIDE_MAX_SCALE + 0.01)).toBe(true)
    expect(about(0.7)).toBe(false)
    expect(about(0.6)).toBe(true)
  })

  it('gives the drawing a margin while it moves, and takes it off when it is drawn afresh', () => {
    // Stand-ins for the page's elements: what placeGlide reads and sets.
    const el = (extra: object = {}) => {
      const attrs: Record<string, string> = {}
      return {
        dataset: {} as Record<string, string>,
        style: {} as Record<string, string>,
        setAttribute: (k: string, v: string) => void (attrs[k] = v),
        removeAttribute: (k: string) => void delete attrs[k],
        getAttribute: (k: string) => attrs[k] ?? null,
        ...extra,
      }
    }
    const svg = el()
    const over = el()
    const pin = el({ offsetLeft: 100, offsetTop: 50 })
    const stage = {
      clientWidth: size.w,
      clientHeight: size.h,
      querySelectorAll: (q: string) => (q.includes('.plan-svg') ? [svg, over] : [pin]),
    } as unknown as HTMLElement
    // Nothing to do: nothing touched.
    placeGlide(stage, null)
    expect(svg.getAttribute('viewBox')).toBeNull()
    placeGlide(stage, { s: 1.5, tx: 30, ty: -20 })
    for (const e of [svg, over]) {
      expect(e.getAttribute('viewBox')).toBe('-300 -200 1800 1200')
      expect(e.style.left).toBe('-300px')
      expect(e.style.width).toBe('1800px')
      expect(e.style.transformOrigin).toBe('300px 200px')
      expect(e.style.transform).toBe('translate(30px, -20px) scale(1.5)')
    }
    // The pin keeps its size and goes where its point goes: (100, 50) to (180, 55).
    expect(pin.style.translate).toBe('80px 5px')
    // Drawn afresh part way through a pan: back in place, margin kept.
    placeGlide(stage, null, true)
    expect(svg.style.transform).toBe('')
    expect(svg.getAttribute('viewBox')).toBe('-300 -200 1800 1200')
    // The move over: as it was.
    placeGlide(stage, null)
    for (const e of [svg, over]) {
      expect(e.getAttribute('viewBox')).toBeNull()
      expect(e.style.width).toBe('')
      expect(e.style.transform).toBe('')
      expect(e.dataset.glide).toBeUndefined()
    }
    expect(pin.style.translate).toBe('')
  })
})
