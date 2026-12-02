// The drawing test's sums and words (src/speed/drawTest.ts): the page side of it is run in a browser,
// and what it hides is read here from a stand-in for the plan drawing.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DRAW_LAYERS, drawTestLines, hideLayer, hideLayers, middle, rowOf } from '../drawTest'

describe('the drawing test', () => {
  it('takes the middle frame as the usual one, leaving out the first', () => {
    expect(middle([])).toBe(0)
    expect(middle([3, 1, 2])).toBe(2)
    expect(middle([4, 1, 2, 3])).toBe(2.5)
    // The first frame carries what was set up before it.
    expect(rowOf('A dot', [400, 280, 284, 283, 290])).toEqual({ label: 'A dot', ms: 284, worst: 290 })
    expect(rowOf('Two frames', [9, 8])).toEqual({ label: 'Two frames', ms: 9, worst: 9 })
  })

  it('goes in the speed report as lines of times, with nothing when it has not run', () => {
    expect(drawTestLines({ facts: [], rows: [] })).toEqual([])
    const lines = drawTestLines({ facts: ['Plan drawing: 100 × 50 px'], rows: [{ label: 'A dot moving in the plan drawing', ms: 283, worst: 310 }] })
    expect(lines).toEqual(['Drawing test (one frame, usual / slowest):', '  Plan drawing: 100 × 50 px', '  283 ms / 310 ms  A dot moving in the plan drawing'])
  })

  it('names each layer it hides once', () => {
    const names = DRAW_LAYERS.map(l => l.label)
    expect(new Set(names).size).toBe(names.length)
    expect(names).toContain('survey picture')
    expect(names).toContain('aerial photo')
  })
})

/** A piece of the stand-in drawing: its tag and classes, a fill attribute, and a fill from the stylesheets. */
interface Piece {
  tag: string
  cls: string[]
  attrFill?: string
  cssFill?: string
  style: { display: string; fill: string }
}
const piece = (tag: string, cls: string[] = [], fills: { attrFill?: string; cssFill?: string } = {}): Piece => ({ tag, cls, ...fills, style: { display: '', fill: '' } })

/** Whether a piece matches one simple selector: *, a tag, classes, or the pattern fill attribute. */
function matches(p: Piece, sel: string): boolean {
  if (sel === '*') return true
  if (sel === '[fill^="url(#"]') return !!p.attrFill?.startsWith('url(#')
  const m = /^([a-z]*)((?:\.[\w-]+)*)$/.exec(sel)
  if (!m) throw new Error(`no stand-in for ${sel}`)
  return (!m[1] || m[1] === p.tag) && m[2].split('.').filter(Boolean).every(c => p.cls.includes(c))
}
const drawing = (pieces: Piece[]) => ({ querySelectorAll: (sel: string) => pieces.filter(p => sel.split(',').some(s => matches(p, s.trim()))) }) as unknown as Element

// The fill a browser works out: the piece's own style, then the stylesheets, then the attribute.
beforeEach(() => vi.stubGlobal('getComputedStyle', (p: Piece) => ({ fill: p.style.fill || p.cssFill || p.attrFill || 'rgb(0, 0, 0)' })))
afterEach(() => vi.unstubAllGlobals())

describe('what the drawing test hides', () => {
  it('takes the hatch off a retaining wall, a pier floor and an easement, leaving them drawn, and puts it back', () => {
    const retaining = piece('path', ['wall', 'retaining'], { cssFill: 'url("#retaining-hatch")' })
    const piers = piece('path', ['room-fill', 'piers'], { cssFill: 'url("#piers-hatch")' })
    const easement = piece('path', ['fill'], { cssFill: 'url("#site-hatch")' })
    const groundHatch = piece('path', [], { attrFill: 'url(#ground-hatch)' })
    const wall = piece('path', ['wall'], { cssFill: 'rgb(125, 131, 140)' })
    const all = [retaining, piers, easement, groundHatch, wall]
    const hidden = hideLayer(drawing(all), DRAW_LAYERS.find(l => l.label === 'hatching')!)
    for (const p of [retaining, piers, easement]) expect(p.style).toEqual({ display: '', fill: 'none' })
    expect(groundHatch.style.display).toBe('none')
    expect(wall.style).toEqual({ display: '', fill: '' })
    hidden.back()
    for (const p of all) expect(p.style).toEqual({ display: '', fill: '' })
  })

  it('shows everything again after hiding every layer, a contour label (words too) included', () => {
    const label = piece('text', ['contour-label'])
    const all = [label, piece('path', ['contour-minor']), piece('text', ['dim']), piece('image', ['site-overlay'])]
    const hidden = hideLayers(drawing(all))
    for (const p of all) expect(p.style.display).toBe('none')
    hidden.back()
    for (const p of all) expect(p.style.display).toBe('')
  })
})
