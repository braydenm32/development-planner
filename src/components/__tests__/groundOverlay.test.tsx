// Cut and fill on the plan are told apart by more than colour (AX-26): the orange and the blue
// are about as light as each other, so cut carries − marks and fill + marks, the floor-vs-ground
// hatch leans opposite ways, and the Key says so.

import '../../plancanvas/__tests__/asSvg'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import type { GroundOverlay as Overlay, WorksOverlay } from '../../plan/groundOverlay'
import { GroundKey, GroundOverlay, hatchLines, WorksTint } from '../GroundOverlay'

const square = 'M0 0H4V4H0Z'
const works: WorksOverlay = { x0: 0, y0: 0, cell: 1, cut: [square], fill: ['M5 0H9V4H5Z'], edge: '', clip: 'M0 0H10V10H0Z' }
/** North up, 20 px to the metre, y down the screen. */
const toScreen = ([x, y]: Vec2): Vec2 => [x * 20, -y * 20]
const pattern = (html: string, id: string) => new RegExp(`<pattern id="${id}"[^>]*>(.*?)</pattern>`).exec(html)?.[1] ?? ''

describe('the cut and fill tint', () => {
  const html = renderToStaticMarkup(
    <svg>
      <WorksTint overlay={works} toScreen={toScreen} />
    </svg>,
  )

  it('draws a − on cut and a + on fill: one stroke against two', () => {
    expect(pattern(html, 'works-marks-cut').match(/<line/g)).toHaveLength(1)
    expect(pattern(html, 'works-marks-fill').match(/<line/g)).toHaveLength(2)
  })

  it('lays each set of marks over its own ground', () => {
    expect(html).toContain(`<path class="works-marks" d="${works.cut[0]}" fill="url(#works-marks-cut)"`)
    expect(html).toContain(`<path class="works-marks" d="${works.fill[0]}" fill="url(#works-marks-fill)"`)
  })

  it('keeps the marks upright when the plan is turned, so a − never reads as a hatch', () => {
    const turned = renderToStaticMarkup(
      <svg>
        <WorksTint overlay={works} toScreen={([x, y]) => [y * 20, x * 20]} />
      </svg>,
    )
    // The plan's x axis runs down the screen here: the pattern turns back by that quarter turn.
    expect(turned).toMatch(/<pattern id="works-marks-cut"[^>]*patternTransform="rotate\(-?90\.00\)"/)
    expect(html).toMatch(/<pattern id="works-marks-cut"[^>]*patternTransform="rotate\(-?0\.00\)"/)
  })
})

describe('the floor against the ground', () => {
  const o: Overlay = { rl: 10, boundary: [], x0: 0, y0: 0, cell: 1, above: [square], below: ['M5 0H9V4H5Z'], meetsPath: 'M0 0', meets: [], clip: 'M0 0H10V10H0Z' }
  const html = renderToStaticMarkup(
    <svg>
      <GroundOverlay overlay={o} toScreen={toScreen} size={{ w: 400, h: 300 }} subtle={false} avoid={() => false} near={['M0 0H9V9Z', 'M0 0H9V9Z', 'M0 0H9V9Z', 'M0 0H9V9Z', 'M0 0H9V9Z']} within={() => true} />
    </svg>,
  )

  it('is hatched with plain lines, never an SVG pattern (125 ms a frame in the Mac app)', () => {
    expect(html).not.toContain('<pattern')
    expect(html.match(/class="ground-hatch"/g)).toHaveLength(10)
  })

  it('cuts each hatch to its own ground', () => {
    expect(html).toContain('<clipPath id="ground-is-above"><path d="M0 0H4V4H0Z"')
    expect(html).toContain('<clipPath id="ground-is-below"><path d="M5 0H9V4H5Z"')
  })

  it('leans the two opposite ways, a gap apart, and keeps the lines on the same ground when the box moves', () => {
    const box = (x: number): Vec2[] => [[x, 0], [x + 4, 0], [x + 4, 4], [x, 4]]
    const at = (d: string) => [...d.matchAll(/M([-\d.]+) ([-\d.]+)L([-\d.]+) ([-\d.]+)/g)].map(m => m.slice(1).map(Number))
    const slope = ([x0, y0, x1, y1]: number[]) => Math.round((y1 - y0) / (x1 - x0))
    const up = at(hatchLines(box(0), 0.5, 45, 0))
    expect(up.every(l => slope(l) === -1)).toBe(true)
    expect(at(hatchLines(box(0), 0.5, -45, 0)).every(l => slope(l) === 1)).toBe(true)
    // How far each line is from the origin: always a whole number of gaps.
    const off = ([x0, y0]: number[]) => (x0 + y0) * Math.SQRT1_2
    for (const l of [...up, ...at(hatchLines(box(1.23), 0.5, 45, 0))]) expect(Math.abs(off(l) / 0.5 - Math.round(off(l) / 0.5))).toBeLessThan(0.01)
  })
})

describe('the Key', () => {
  it('names the marks beside each colour', () => {
    const key = renderToStaticMarkup(<GroundKey on onChange={() => {}} lowest works />)
    expect(key).toContain('Ground cut down (− marks)')
    expect(key).toContain('Ground filled up (+ marks)')
  })

  it('shows the floor-below-ground hatch leaning the other way', () => {
    const key = renderToStaticMarkup(<GroundKey on onChange={() => {}} lowest />)
    expect(key).toMatch(/<i class="hatch"[^>]*><\/i> Floor above ground/)
    expect(key).toMatch(/<i class="hatch back"[^>]*><\/i> Floor below ground/)
  })
})
