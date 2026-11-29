// A finger on the plan with Select (AP-01): a pan never moves what it starts on.

import { describe, expect, it } from 'vitest'
import { HOLD_MS, HOLD_SLOP } from '../../phone/holdDrag'
import { fingerPress } from '../fingerPress'

describe('a finger on the plan with Select', () => {
  it('drags what is already selected at once', () => {
    expect(fingerPress({ onSelection: true, dist: 0, ms: 0, lifted: false })).toBe('grab')
  })

  it('waits on anything else: a press is not yet a grab', () => {
    expect(fingerPress({ onSelection: false, dist: 0, ms: 0, lifted: false })).toBe('waiting')
    expect(fingerPress({ onSelection: false, dist: HOLD_SLOP, ms: HOLD_MS - 1, lifted: false })).toBe('waiting')
  })

  it('pans once it moves, however long it was held', () => {
    expect(fingerPress({ onSelection: false, dist: HOLD_SLOP + 1, ms: 0, lifted: false })).toBe('pan')
    expect(fingerPress({ onSelection: false, dist: 40, ms: HOLD_MS * 3, lifted: true })).toBe('pan')
  })

  it('picks on a tap, and picks up after a hold that stays still', () => {
    expect(fingerPress({ onSelection: false, dist: 2, ms: 120, lifted: true })).toBe('tap')
    expect(fingerPress({ onSelection: false, dist: 2, ms: HOLD_MS, lifted: false })).toBe('hold')
  })
})
