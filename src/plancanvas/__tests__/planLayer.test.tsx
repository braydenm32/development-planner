// The switch between the two ways of drawing the plan (src/plancanvas/switch.ts): on unless put back,
// and a layer is a mark in its place, or SVG where it stands with no canvas there when it's off.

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
        <PlanLayer sheet="ground" marks={[{ t: 'path', cls: 'a', d: 'M0 0' }]} />
      </svg>
      <PlanCanvas sheet="ground" />
    </div>,
  )
}

describe('the plan canvas switch', () => {
  const asSvg = '<div><svg><path class="a" d="M0 0"></path></svg></div>'

  it('is on by default: the layer leaves its place marked and its sheet is hidden from a screen reader', async () => {
    const onCanvas = '<div><svg><g style="display:none"></g></svg><canvas class="plan-canvas ground" aria-hidden="true"></canvas></div>'
    expect(await drawnWith({})).toBe(onCanvas)
    expect(await drawnWith({ 'plan-canvas': 'on' })).toBe(onCanvas)
    expect(await drawnWith({}, true)).toBe(onCanvas)
  })

  it('off, all of it is SVG, with nothing added to the page', async () => {
    expect(await drawnWith({ 'plan-canvas': 'off' })).toBe(asSvg)
  })
})
