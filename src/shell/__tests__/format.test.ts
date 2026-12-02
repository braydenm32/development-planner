// The house rules for numbers (src/shell/format.ts): one way to write each quantity, so the same
// figure can be matched from one screen to the next (AX-35, LD-27, LF-21, DB-25).

import { describe, expect, it } from 'vitest'
import { gradeText } from '../../lib/drape'
import { slopeText } from '../../components/siteWords'
import { tagSize } from '../../grading/tags'
import { ROWS as COMPARE_ROWS } from '../../options/compare'
import { m2, metres, mm, mmText, rlText, siteM2 } from '../format'
import { floorsText } from '../headline'

describe('one format per quantity', () => {
  it('floor areas to 2 decimals, the block’s area in whole m²', () => {
    expect(m2(82.694)).toBe('82.69 m²')
    expect(siteM2(810.3)).toBe('810 m²')
  })

  it('heights in metres to 2 decimals, lengths in whole millimetres', () => {
    expect(metres(1.254)).toBe('1.25 m')
    expect(mm(1.2504)).toBe('1250')
    expect(mmText(0.0995)).toBe('100 mm')
  })

  it('levels always start with RL, one floor or several', () => {
    expect(rlText(45.364)).toBe('RL 45.36')
    expect(floorsText([{ rl: 45.36 }], 45.36)).toBe('RL 45.36')
    expect(floorsText([{ rl: 45.36 }, { rl: 46.36 }], 45.36)).toBe('RL 45.36 / 46.36')
  })

  it('grades read 1 in N (P%), on the block as on the driveway', () => {
    expect(gradeText(0.03)).toBe('1 in 33.3 (3%)')
    expect(slopeText(17)).toBe(gradeText(0.17))
  })

  it('an implied wall’s tag gives the height it holds to 10 mm, as its row and the strip do', () => {
    expect(tagSize(1.42, false, true).label).toBe('Implied 1.42 m wall')
    // A suggestion gives the same 10 mm figure its wall's panel will (CE-17): no rounding up to another.
    expect(tagSize(1.42, true).label).toBe('1.42 m wall?')
  })

  it('Compare calls the fill what the Overview and the PDF call it', () => {
    expect(COMPARE_ROWS.find(r => r.id === 'deepest-fill')?.label).toBe('Deepest fill')
  })
})
