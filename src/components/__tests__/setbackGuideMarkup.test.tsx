// The setback guide's markup on the plan's top sheet, pinned to what it was when it was written
// straight as SVG: it is now a picture (src/plancanvas) drawn as SVG or on a canvas, and the SVG
// has to stay the same. Made-up block and house only.

import '../../plancanvas/__tests__/asSvg'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { EdgeNeed } from '../../checks/rules'
import type { Vec2 } from '../../lib/geom'
import { house, loadBlock } from '../../phone/__tests__/block'
import { SetbackGuide } from '../SetbackGuide'

const { survey } = loadBlock()
const sides = (roles: readonly EdgeNeed['role'][]) => roles.map((role, index) => ({ index, role, need: role === 'front' ? 4.5 : role === 'second' ? 3 : 0.9 }) as EdgeNeed)
const onOneStreet = sides(['front', 'side', 'rear', 'side'])
let needs = onOneStreet
// Drawn once as text, a store gives what it began with: the setbacks are handed over here instead.
vi.mock('../../checks/liveSetbacks', () => ({ useLiveSetbacks: (pick: (s: { needs: EdgeNeed[] }) => unknown) => pick({ needs }) }))

const S = (p: Vec2): Vec2 => [p[0] * 20 + 400.25, 300.5 - p[1] * 20]
const markup = (drawing: { a: Vec2; b: Vec2; half: number }[] = []) =>
  renderToStaticMarkup(<SetbackGuide plan={house()} level={house().levels[0].id} survey={survey} drawing={drawing} S={S} />).replaceAll('><', '>\n<')

describe('the setback guide as SVG', () => {
  it('is each side’s setback and its words, with nothing in the way', () => {
    expect(markup()).toMatchInlineSnapshot(`
      "<g class="setbacks setback-guide" aria-label="Setbacks">
      <g class="setback-guide-line">
      <path d="M218.2 510.5L782.3 510.5">
      </path>
      <text x="500.25" y="510.5" dy="-4" transform="rotate(0.0 500.25 510.5)" text-anchor="middle">4.5 m front</text>
      </g>
      <g class="setback-guide-line">
      <path d="M782.3 510.5L782.3 -181.5">
      </path>
      <text x="782.2500000000005" y="164.5000000000009" dy="-4" transform="rotate(-90.0 782.2500000000005 164.5000000000009)" text-anchor="middle">900 mm side</text>
      </g>
      <g class="setback-guide-line">
      <path d="M782.3 -181.5L218.2 -181.5">
      </path>
      <text x="500.25" y="-181.49999999999818" dy="-4" transform="rotate(0.0 500.25 -181.49999999999818)" text-anchor="middle">900 mm rear</text>
      </g>
      <g class="setback-guide-line">
      <path d="M218.2 -181.5L218.2 510.5">
      </path>
      <text x="218.24999999999955" y="164.5000000000009" dy="-4" transform="rotate(90.0 218.24999999999955 164.5000000000009)" text-anchor="middle">900 mm side</text>
      </g>
      </g>"
    `)
  })

  it('and the walls in a setback or over the boundary, with their labels', () => {
    expect(
      markup([
        { a: [-9.5, -2], b: [-9.5, 3], half: 0.12 },
        { a: [-4, 30], b: [6, 32], half: 0.12 },
      ]),
    ).toMatchInlineSnapshot(`
      "<g class="setbacks setback-guide" aria-label="Setbacks">
      <g class="setback-guide-line">
      <path d="M218.2 510.5L782.3 510.5">
      </path>
      <text x="500.25" y="510.5" dy="-4" transform="rotate(0.0 500.25 510.5)" text-anchor="middle">4.5 m front</text>
      </g>
      <g class="setback-guide-line">
      <path d="M782.3 510.5L782.3 -181.5">
      </path>
      <text x="782.2500000000005" y="164.5000000000009" dy="-4" transform="rotate(-90.0 782.2500000000005 164.5000000000009)" text-anchor="middle">900 mm side</text>
      </g>
      <g class="setback-guide-line">
      <path d="M782.3 -181.5L218.2 -181.5">
      </path>
      <text x="500.25" y="-181.49999999999818" dy="-4" transform="rotate(0.0 500.25 -181.49999999999818)" text-anchor="middle">900 mm rear</text>
      </g>
      <g class="setback-guide-line">
      <path d="M218.2 -181.5L218.2 510.5">
      </path>
      <text x="218.24999999999955" y="164.5000000000009" dy="-4" transform="rotate(90.0 218.24999999999955 164.5000000000009)" text-anchor="middle">900 mm side</text>
      </g>
      <path class="setback-guide-wall setback" d="M210.3 340.5L210.3 240.5">
      </path>
      <path class="setback-guide-wall over" d="M320.3 -299.5L520.3 -339.5">
      </path>
      <text class="setback-guide-tag setback" x="183.85" y="294.5" text-anchor="end">In the 900 mm side setback</text>
      <text class="setback-guide-tag over" x="415.07253403235194" y="-347.3873298382403" text-anchor="middle">Over the boundary</text>
      </g>"
    `)
  })

  it('and a second street, by its own setback and name', () => {
    needs = sides(['front', 'second', 'rear', 'side'])
    const out = markup([{ a: [18, -2], b: [18, 3], half: 0.12 }])
    needs = onOneStreet
    expect(out.match(/<g class="setback-guide-line">/g)).toHaveLength(4)
    expect(out).toContain('>3 m second street</text>')
    expect(out).toContain('>In the 3 m second street setback</text>')
    expect(out).toMatchInlineSnapshot(`
      "<g class="setbacks setback-guide" aria-label="Setbacks">
      <g class="setback-guide-line">
      <path d="M218.2 510.5L740.3 510.5">
      </path>
      <text x="479.2499999999998" y="510.5" dy="-4" transform="rotate(0.0 479.2499999999998 510.5)" text-anchor="middle">4.5 m front</text>
      </g>
      <g class="setback-guide-line">
      <path d="M740.3 510.5L740.3 -181.5">
      </path>
      <text x="740.25" y="164.5000000000009" dy="-4" transform="rotate(-90.0 740.25 164.5000000000009)" text-anchor="middle">3 m second street</text>
      </g>
      <g class="setback-guide-line">
      <path d="M740.3 -181.5L218.2 -181.5">
      </path>
      <text x="479.2499999999998" y="-181.49999999999818" dy="-4" transform="rotate(0.0 479.2499999999998 -181.49999999999818)" text-anchor="middle">900 mm rear</text>
      </g>
      <g class="setback-guide-line">
      <path d="M218.2 -181.5L218.2 510.5">
      </path>
      <text x="218.24999999999955" y="164.5000000000009" dy="-4" transform="rotate(90.0 218.24999999999955 164.5000000000009)" text-anchor="middle">900 mm side</text>
      </g>
      <path class="setback-guide-wall setback" d="M760.3 340.5L760.3 240.5">
      </path>
      <text class="setback-guide-tag setback" x="786.65" y="294.5" text-anchor="start">In the 3 m second street setback</text>
      </g>"
    `)
  })
})
