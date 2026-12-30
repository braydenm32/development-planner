// A quote for a line the design no longer has names the line in words, whichever line it was.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { today as checkToday } from '../../checks/confirm'
import { groupQuoteId } from '../estimate'
import { goneLineName } from '../format'
import { today } from '../model'

const source = readFileSync(new URL('../estimate.ts', import.meta.url), 'utf8')

describe('the name of a quoted line that has gone', () => {
  it('is in words for every line the estimate can have', () => {
    const ids = [...source.matchAll(/\b(?:add|gov)\(\s*'([a-z-]+)'/g)].map(m => m[1])
    expect(ids.length).toBeGreaterThan(40)
    expect(ids).toContain('retaining-implied')
    expect([...new Set(ids)].filter(id => goneLineName(id) === id)).toEqual([])
  })

  it('names a whole group', () => {
    expect(goneLineName(groupQuoteId('roof'))).toBe('Roof, the whole group')
  })
})

describe('a new quote’s date', () => {
  it('is the day where the person is, not the UTC day', () => {
    // 8:30 in the morning, local time: the local day whatever the time zone.
    expect(checkToday(new Date(2026, 11, 30, 8, 30))).toBe('2026-12-30')
    expect(checkToday(new Date(2026, 11, 30, 0, 5))).toBe('2026-12-30')
    expect(today).toBe(checkToday)
  })
})
