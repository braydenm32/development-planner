// Picking the brush says what the first stroke will do (AP-07).

import { describe, expect, it } from 'vitest'
import { brushNow } from '../GradingPanel'

describe('the brush in hand', () => {
  it('says whether it cuts or fills, and to what level', () => {
    expect(brushNow('cut', false, 45.04)).toBe('The brush cuts ground down to RL 45.04.')
    expect(brushNow('fill', false, 44.5)).toBe('The brush fills ground up to RL 44.50.')
  })

  it('says when it rubs out, or is picking its level', () => {
    expect(brushNow('erase', false, 45)).toBe('The brush rubs out painted ground.')
    expect(brushNow('cut', true, 45)).toBe('Picking the level to paint to.')
  })
})
