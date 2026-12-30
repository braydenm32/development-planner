// Reading a builder's plan's scale: from its title block, allowing for a page printed at another
// paper size, or from two points and the distance typed between them.

import { describe, expect, it } from 'vitest'
import { MM_PER_POINT, parseLength, pointsScale, readTitle, scaleLine, statedPaper, titleScale } from '../scale'

const PT = 72 / 25.4
const A3 = { width: 420 * PT, height: 297 * PT }
const A4 = { width: 297 * PT, height: 210 * PT }

describe('the title block', () => {
  it('reads the scale and the paper it names', () => {
    expect(readTitle(['Scale: 1:100', 'Paper size: A3'])).toEqual({ scale: 100, paper: 'A3' })
    expect(statedPaper(['SCALE 1:200 @ A1'])).toBe('A1')
    expect(statedPaper(['1:50 at a2'])).toBe('A2')
    expect(statedPaper(['Sheet size: A0'])).toBe('A0')
    expect(statedPaper(['Scale 1:100', 'Drawing 2 of 10'])).toBeNull()
    expect(readTitle(['Floor plan']).scale).toBeNull()
  })

  it('works out metres per point on the paper it says', () => {
    const s = titleScale({ scale: 100, paper: 'A3' }, A3)!
    expect(s.metresPerPoint).toBeCloseTo((100 * MM_PER_POINT) / 1000, 9)
    expect(s.resized).toBeUndefined()
    expect(scaleLine(s)).toBe('1:100 on A3, from the title block')
    // Landscape or portrait, the same.
    expect(titleScale({ scale: 100, paper: 'A3' }, { width: A3.height, height: A3.width })!.metresPerPoint).toBeCloseTo(s.metresPerPoint, 9)
  })

  it('allows for an A3 sheet saved as A4: 1:100 on A3 is about 1:141 on the page', () => {
    const s = titleScale({ scale: 100, paper: 'A3' }, A4)!
    expect(s.resized).toBe(true)
    expect(s.metresPerPoint / ((100 * MM_PER_POINT) / 1000)).toBeCloseTo(420 / 297, 3)
    expect(scaleLine(s)).toContain('allowed for')
  })

  it('takes the page as it is when the paper isn’t named, and gives nothing without a scale', () => {
    expect(titleScale({ scale: 100, paper: null }, A4)!.metresPerPoint).toBeCloseTo((100 * MM_PER_POINT) / 1000, 9)
    expect(titleScale({ scale: null, paper: 'A3' }, A3)).toBeNull()
  })
})

describe('two points and a distance', () => {
  it('measures the scale from them', () => {
    // 10 m on the ground across 100 mm of paper is 1:100.
    const s = pointsScale([10, 10], [10 + 100 * PT, 10], 10)!
    expect(s.ratio).toBe(100)
    expect(s.source).toBe('points')
    expect(scaleLine(s)).toBe('1:100, from the distance you typed')
    expect(pointsScale([5, 5], [5, 5], 10)).toBeNull()
    expect(pointsScale([0, 0], [100, 0], 0)).toBeNull()
    expect(pointsScale([0, 0], [100, 0], Infinity)).toBeNull()
  })

  it('reads a distance as it’s written on a drawing', () => {
    expect(parseLength('12.5 m')).toBe(12.5)
    expect(parseLength('12500')).toBe(12.5)
    expect(parseLength('12,500 mm')).toBe(12.5)
    // Australian drawings space the thousands.
    expect(parseLength('15 000')).toBe(15)
    expect(parseLength('15\u00a0000 mm')).toBe(15)
    expect(parseLength('1 200')).toBe(1.2)
    expect(parseLength('12 5')).toBeNull()
    expect(parseLength('350cm')).toBe(3.5)
    expect(parseLength(' 4.2 ')).toBe(4.2)
    expect(parseLength('0')).toBeNull()
    expect(parseLength('about 4 m')).toBeNull()
    expect(parseLength('')).toBeNull()
  })
})
