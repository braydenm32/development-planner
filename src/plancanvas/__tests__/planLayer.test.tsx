// The switch between the two ways of drawing the plan (src/plancanvas/switch.ts): off until asked,
// and a layer is SVG where it stands or a mark in its place, with the canvas there only when it's on.

import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

/** The plan's layer and canvas, on a device that has this kept. */
async function drawnWith(kept: Record<string, string>, broken = false) {
  vi.resetModules()
  vi.stubGlobal('localStorage', {
    getItem(k: string) {
      if (broken) throw new Error('no storage here')
      return kept[k] ?? null
    },
  })
  const { PlanCanvas, PlanLayer } = await import('../PlanLayer')
  return renderToStaticMarkup(
    <div>
      <svg>
        <PlanLayer sheet="live" order={1} marks={[{ t: 'path', cls: 'a', d: 'M0 0' }]} />
      </svg>
      <PlanCanvas sheet="live" />
    </div>,
  )
}

describe('the plan canvas switch', () => {
  const asSvg = '<div><svg><path class="a" d="M0 0"></path></svg></div>'

  it('is off by default, with nothing added to the page', async () => {
    expect(await drawnWith({})).toBe(asSvg)
    expect(await drawnWith({ 'plan-canvas': 'yes' })).toBe(asSvg)
    expect(await drawnWith({}, true)).toBe(asSvg)
  })

  it('on, the layer leaves its place marked and its sheet is hidden from a screen reader', async () => {
    expect(await drawnWith({ 'plan-canvas': 'on' })).toBe('<div><svg><g style="display:none"></g></svg><canvas class="plan-canvas live" aria-hidden="true"></canvas></div>')
  })
})
