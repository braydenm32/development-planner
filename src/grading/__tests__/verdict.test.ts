// The earthworks in one answer (NU-10), the two lines under Place's floor level box (NU-09, AP-06)
// and the ground under the house in dig and build-up words (NU-19). Made-up numbers.

import { describe, expect, it } from 'vitest'
import { digWords } from '../../plan/floorLevel'
import { earthworksCost, earthworksVerdict, floorResultLines } from '../verdict'
import type { BalanceKind } from '../balanceStatus'

const earth = (over: Partial<{ cut: number; fill: number; net: number; outOfBalance: boolean; bedOnly: boolean; balance: BalanceKind }> = {}) => ({
  cut: 48.8,
  fill: 48.4,
  net: 0.4,
  pad: 45,
  deepestCut: 1.1,
  deepestFill: 0.9,
  balancedRL: 45.2,
  outOfBalance: false,
  bedOnly: false,
  balance: 'balanced' as BalanceKind,
  slabBed: 0.1,
  ...over,
})
const walls = (maxHeight: number) => ({ count: 2, length: 12, maxHeight, face: 8, engineer: maxHeight > 0.6 })

describe('the earthworks verdict', () => {
  it('says nothing needs doing when it is balanced, no wall is over 600 mm and nothing runs past the boundary', () => {
    expect(earthworksVerdict({ earth: earth({ net: 0.01 }), retaining: walls(0.45), batters: null })).toEqual({
      ok: true,
      text: 'Looks OK: cut and fill balance; retaining walls up to 0.45 m; nothing past the boundary.',
      issues: [],
    })
    expect(earthworksVerdict({ earth: earth({ net: 0.01 }), retaining: null, batters: null })!.text).toBe('Looks OK: cut and fill balance; no retaining wall over 600 mm; nothing past the boundary.')
  })

  it('calls a little left over about balance, in the words every place uses,, and only earth kept on purpose as meant', () => {
    // Cut 200, fill 191 m³: within the tolerance (5% of the larger), with nothing ticked.
    const about = earthworksVerdict({ earth: earth({ cut: 200, fill: 191, net: 9, balance: 'balanced' }), retaining: null, batters: null })!
    expect(about.text).toBe('Looks OK: cut and fill about balance: 9.0 m³ to take away; no retaining wall over 600 mm; nothing past the boundary.')
    expect(earthworksVerdict({ earth: earth({ cut: 191, fill: 200, net: -9, balance: 'balanced' }), retaining: null, batters: null })!.text).toMatch(/^Looks OK: cut and fill about balance: 9\.0 m³ to bring in;/)
    // "I mean to take earth away" ticked: out of balance on purpose.
    const meant = earthworksVerdict({ earth: earth({ cut: 236.7, fill: 200, net: 36.7, balance: 'away' }), retaining: null, batters: null })!
    expect(meant.text).toBe('Looks OK: 36.7 m³ to take away, as you mean to; no retaining wall over 600 mm; nothing past the boundary.')
  })

  it('lists what needs attention', () => {
    const v = earthworksVerdict({ earth: earth({ net: -53.6, outOfBalance: true }), retaining: walls(0.98), batters: 'the south and east boundaries' })!
    expect(v.ok).toBe(false)
    expect(v.text).toBe('Needs attention: out of balance, 53.6 m³ to bring in; a retaining wall over 600 mm needs an engineer; earth slopes (batters) cross the south and east boundaries.')
  })

  it('has nothing to say before anything is levelled', () => {
    expect(earthworksVerdict({ earth: null, retaining: null, batters: null })).toBeNull()
  })
})

describe('the earthworks cost', () => {
  const line = (id: string, amount: number) => ({ id, amount }) as never
  it('adds the dig, fill, earth carted and retaining walls from the estimate’s own lines, and nothing else', () => {
    const c = earthworksCost({ lines: [line('site-setup', 9500), line('cut', 2685), line('fill', 2179), line('spoil', 34), line('retaining-block', 5000), line('retaining-implied', 2344), line('frame', 90000)] })
    expect(c).toEqual({ total: 12242, dig: 2685, fill: 2179, away: 34, walls: 7344 })
    expect(earthworksCost({ lines: [line('import', 800)] })).toEqual({ total: 800, dig: 0, fill: 0, away: 800, walls: 0 })
    expect(earthworksCost({ lines: [line('frame', 90000)] })).toBeNull()
  })
})

describe('under the floor level box', () => {
  it('gives the cut, fill, what is left over and the tallest wall', () => {
    expect(floorResultLines({ earth: earth(), retaining: walls(0.98) })).toEqual(['Cut 48.8 · fill 48.4 m³ · about balance: 0.4 m³ to take away', 'Retaining walls up to 0.98 m: over 600 mm, needs an engineer'])
    expect(floorResultLines({ earth: earth({ net: 0 }), retaining: null })).toEqual(['Cut 48.8 · fill 48.4 m³ · in balance', 'No retaining walls needed'])
    expect(floorResultLines({ earth: earth({ net: -53.6, outOfBalance: true, balance: 'in' as BalanceKind }), retaining: null })[0]).toBe('Cut 48.8 · fill 48.4 m³ · 53.6 m³ to bring in')
    // None drawn, but Retaining walls suggests some: it doesn't say none is needed.
    expect(floorResultLines({ earth: earth({ net: 0 }), retaining: null }, 2)[1]).toBe('No retaining walls drawn, 2 suggested')
    expect(floorResultLines({ earth: null, retaining: null })).toEqual([])
  })
})

describe('the ground under the house', () => {
  it('says how deep the floor digs uphill and how much it builds up downhill, and when a wall is likely', () => {
    expect(digWords(45.15, { minRL: 43.63, maxRL: 46.31 })).toEqual({ dig: 'up to 1.16 m on the uphill side', build: 'up to 1.52 m on the downhill side', wallLikely: true })
    expect(digWords(45, { minRL: 44.6, maxRL: 45.4 })).toEqual({ dig: 'up to 0.40 m on the uphill side', build: 'up to 0.40 m on the downhill side', wallLikely: false })
    expect(digWords(47, { minRL: 44.6, maxRL: 45.4 }).dig).toBe('none: the floor is above all the ground under it')
  })
})
