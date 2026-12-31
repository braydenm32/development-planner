// A layer's marks (src/plancanvas): as SVG, and the sums both ways of drawing them share.

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { joined, matrixOf, STILL, undo, type Marks, type Matrix } from '../picture'
import { PictureSvg } from '../PictureSvg'

// Inside an <svg>, or React takes a <title> for the page's.
const svg = (marks: Marks) =>
  renderToStaticMarkup(
    <svg>
      <PictureSvg marks={marks} />
    </svg>,
  ).slice('<svg>'.length, -'</svg>'.length)
const put = (m: Matrix, x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]].map(n => +n.toFixed(6) + 0)

describe('an SVG transform as a matrix', () => {
  it('reads the ones the plan writes', () => {
    expect(matrixOf(undefined)).toBe(STILL)
    expect(put(matrixOf('translate(10 -4)'), 1, 1)).toEqual([11, -3])
    expect(put(matrixOf('translate(10)'), 1, 1)).toEqual([11, 1])
    expect(put(matrixOf('scale(2)'), 3, 4)).toEqual([6, 8])
    expect(put(matrixOf('matrix(1 2 3 4 5 6)'), 1, 1)).toEqual([9, 12])
    // Clockwise on the screen, where y goes down.
    expect(put(matrixOf('rotate(90)'), 1, 0)).toEqual([0, 1])
    expect(put(matrixOf('rotate(90 10 10)'), 11, 10)).toEqual([10, 11])
    // The last is done first: turned where it stands, then moved.
    expect(put(matrixOf('translate(5, 0) rotate(90)'), 1, 0)).toEqual([5, 1])
  })

  it('stops at one it doesn’t know, rather than draw in the wrong place', () => {
    expect(() => matrixOf('skewX(10)')).toThrow()
    expect(() => matrixOf('rotate(NaN 1 2)')).toThrow()
    expect(() => matrixOf('nonsense')).toThrow()
  })

  it('is undone by its opposite', () => {
    const m = matrixOf('matrix(12 2 -2 12 310 225)')
    expect(joined(m, undo(m)!).map(n => +n.toFixed(9) + 0)).toEqual([...STILL])
    expect(undo([0, 0, 0, 0, 1, 1])).toBeNull()
  })
})

describe('marks as SVG', () => {
  it('are the elements of the same name, with what each carries', () => {
    expect(
      svg([
        { t: 'path', cls: 'wall', d: 'M0 0L1 1', title: 'A wall' },
        null,
        false,
        { t: 'line', x1: 1, y1: 2, x2: 3, y2: 4, paint: { strokeWidth: 2 } },
        { t: 'circle', cx: 1, cy: 2, r: 3, style: { strokeWidth: 4 } },
        { t: 'rect', x: 1, y: 2, w: 3, h: 4, rx: 1 },
        { t: 'picture', href: 'a.png', w: 5, h: 6, transform: 'matrix(1 0 0 1 2 3)', paint: { opacity: 0.5 } },
      ]),
    ).toBe(
      '<path class="wall" d="M0 0L1 1"><title>A wall</title></path>' +
        '<line x1="1" y1="2" x2="3" y2="4" stroke-width="2"></line>' +
        '<circle cx="1" cy="2" r="3" style="stroke-width:4"></circle>' +
        '<rect x="1" y="2" width="3" height="4" rx="1"></rect>' +
        '<image href="a.png" width="5" height="6" preserveAspectRatio="none" transform="matrix(1 0 0 1 2 3)" opacity="0.5"></image>',
    )
  })

  it('are words on one line or several', () => {
    expect(svg([{ t: 'text', cls: 'dim', x: 1, y: 2, dy: -5, transform: 'rotate(9 1 2)', anchor: 'middle', baseline: 'central', text: '3,250' }])).toBe(
      '<text class="dim" x="1" y="2" dy="-5" transform="rotate(9 1 2)" text-anchor="middle" dominant-baseline="central">3,250</text>',
    )
    expect(svg([{ t: 'text', x: 1, y: 2, text: ['Kitchen and ', 'dining'], leading: 14 }])).toBe('<text x="1" y="2"><tspan x="1" dy="0">Kitchen and </tspan><tspan x="1" dy="14">dining</tspan></text>')
  })

  it('are groups cut to a clip, and hatches as patterns', () => {
    const out = svg([
      { t: 'defs', items: [{ t: 'clip', id: 'c', d: 'M0 0H1V1Z', rule: 'evenodd' }, { t: 'hatch', id: 'h', gap: 7, transform: 'rotate(45)', ground: '#fff', ink: '#000', width: 2 }, { t: 'hatch', id: 'p', gap: 16, mark: 'plus', arm: 2, ink: '#00f', width: 1 }] },
      { t: 'group', cls: 'g', label: 'A layer', clip: 'c', marks: [{ t: 'path', d: 'M0 0' }] },
    ])
    expect(out).toContain('<clipPath id="c"><path d="M0 0H1V1Z" clip-rule="evenodd"></path></clipPath>')
    expect(out).toContain('<pattern id="h" patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(45)"><rect width="7" height="7" fill="#fff"></rect><line x1="0" y1="0" x2="0" y2="7" stroke="#000" stroke-width="2"></line></pattern>')
    expect(out.match(/<line x1="(6|8)"/g)).toHaveLength(2)
    expect(out).toContain('<g class="g" aria-label="A layer" clip-path="url(#c)"><path d="M0 0"></path></g>')
  })
})
