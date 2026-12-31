// Panning and zooming without redrawing (src/plan/glide.ts): the drawn plan, moved as a picture,
// puts every point where a fresh drawing at the new view would; it's spent once it runs out of
// margin or goes soft; and the drawing gets its margin only while it's moved.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { canvasOf, coolGlide, GLIDE_MARGIN, GLIDE_MAX_SCALE, glideMargin, glideSpent, glideTransform, placeGlide, warmGlide, type GlideView } from '../glide'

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

  it('tells a canvas sheet how far in its zero is', () => {
    const sheet = (glide?: string) => ({ dataset: { glide } }) as unknown as HTMLElement
    expect(glideMargin(sheet())).toEqual({ x: 0, y: 0 })
    expect(glideMargin(sheet('1200x801'))).toEqual({ x: 300, y: 200 })
  })

  it('gives the drawing its margin at rest, keeps it through moves, and takes it off when asked', () => {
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
    const sheet = el({ tagName: 'CANVAS' })
    const pin = el({ offsetLeft: 100, offsetTop: 50 })
    const stage = {
      clientWidth: size.w,
      clientHeight: size.h,
      querySelectorAll: (q: string) => (q.includes('.plan-svg') ? [sheet, svg, over] : [pin]),
    } as unknown as HTMLElement
    // Back where it was drawn before it has ever moved: nothing touched.
    placeGlide(stage, null)
    expect(svg.getAttribute('viewBox')).toBeNull()
    // At rest it gets its margin, where it is, ahead of a move.
    warmGlide(stage)
    for (const e of [svg, over]) {
      expect(e.getAttribute('viewBox')).toBe('-300 -200 1800 1200')
      expect(e.style.left).toBe('-300px')
      expect(e.style.top).toBe('-200px')
      expect(e.style.width).toBe('1800px')
      expect(e.style.transformOrigin).toBe('300px 200px')
      expect(e.style.transform ?? '').toBe('')
      expect(e.style.willChange).toBe('transform')
    }
    // So does a canvas, but it isn't told that it will move: Safari's engine then holds up the first step of the move.
    expect(sheet.style.width).toBe('1800px')
    expect(sheet.style.transformOrigin).toBe('300px 200px')
    expect(sheet.getAttribute('viewBox')).toBeNull()
    expect(sheet.style.willChange ?? '').toBe('')
    placeGlide(stage, { s: 1.5, tx: 30, ty: -20 })
    for (const e of [sheet, svg, over]) expect(e.style.transform).toBe('translate(30px, -20px) scale(1.5)')
    // The pin keeps its size and goes where its point goes: (100, 50) to (180, 55).
    expect(pin.style.translate).toBe('80px 5px')
    // Drawn afresh: back in place, margin kept for the next move.
    placeGlide(stage, null)
    expect(svg.style.transform).toBe('')
    expect(svg.getAttribute('viewBox')).toBe('-300 -200 1800 1200')
    expect(pin.style.translate).toBe('')
    // A move with no margin yet puts it on.
    coolGlide(stage)
    for (const e of [svg, over]) {
      expect(e.getAttribute('viewBox')).toBeNull()
      expect(e.style.width).toBe('')
      expect(e.dataset.glide).toBeUndefined()
    }
    placeGlide(stage, { s: 1, tx: 5, ty: 0 })
    expect(svg.getAttribute('viewBox')).toBe('-300 -200 1800 1200')
    // What measures the plan measures the canvas while the drawing is bigger than it.
    const parent = { id: 'canvas' }
    expect(canvasOf({ dataset: { glide: '1200x800' }, parentElement: parent } as unknown as Element)).toBe(parent)
    const plain = { dataset: {}, parentElement: parent } as unknown as Element
    expect(canvasOf(plain)).toBe(plain)
  })
})

describe('the plan’s focus ring with the margin on', () => {
  const css = readFileSync(new URL('../../a11y/a11y.css', import.meta.url), 'utf8')
  /** The declarations of the rule for exactly this selector. */
  const rule = (selector: string) => {
    const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`(?:^|\\n)${esc}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? ''
  }

  it('goes round the plan’s box, over the drawings, not on the drawing a quarter past it on every side', () => {
    const ring = rule('.plan-editor:has(> .plan-svg:focus-visible)::after')
    expect(ring).toMatch(/position:\s*absolute/)
    expect(ring).toMatch(/inset:\s*0/)
    expect(ring).toMatch(/border:\s*3px solid/)
    expect(ring).toMatch(/pointer-events:\s*none/)
    expect(ring).toMatch(/z-index:\s*1/)
    // The drawing has none of its own, which the box would cut off.
    expect(css).not.toMatch(/\.plan-svg:focus-visible[^{]*\{[^}]*outline:\s*3px/)
    // Not after a click and a shortcut.
    expect(rule(':root:not([data-tabbing]) .plan-editor:has(> .plan-svg:focus-visible)::after')).toMatch(/content:\s*none/)
  })
})
