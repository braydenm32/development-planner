// Balancing cut and fill quickly for each spot tried: when they can't balance within the range
// (6 m up or down), it says so rather than putting the floor at the end of the range and calling
// it balanced. The earthworks are stood in for: fill less cut is 100 m³ for each metre the
// levelled ground is raised past where it balances.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PreparedEarthworks } from '../../lib/earthworks'
import { quickBalance } from '../score'

let balanceAt = 0
const tried: number[] = []
vi.mock('../../lib/earthworks', async importOriginal => ({
  ...(await importOriginal<typeof import('../../lib/earthworks')>()),
  evaluateEarthworks: (_prep: unknown, s: number) => {
    tried.push(s)
    const v = 100 * (s - balanceAt)
    return { fill: Math.max(0, v), cut: Math.max(0, -v) }
  },
}))

const prep = { platforms: [{ fixed: false }] } as unknown as PreparedEarthworks
const balance = (at: number, area: number) => {
  balanceAt = at
  return quickBalance(prep, area)
}

beforeEach(() => {
  tried.length = 0
})

describe('balancing cut and fill quickly', () => {
  it('finds the balance inside the range, with no extra try', () => {
    expect(balance(3, 100)).toBeCloseTo(3, 2)
    expect(tried.some(s => Math.abs(s) === 6)).toBe(false)
    expect(balance(-2.5, 100)).toBeCloseTo(-2.5, 2)
    expect(balance(5.95, 100)).toBeCloseTo(5.95, 1)
  })

  it('says they can’t balance when the balance is beyond the range', () => {
    // Before: 6, -6 and 6, each said to balance.
    expect(balance(10, 100)).toBeNull()
    expect(balance(-10, 100)).toBeNull()
    expect(balance(7, 100)).toBeNull()
  })

  it('says so too when the steps stop just short of the end of the range', () => {
    // Before: 5.98 and -5.98.
    expect(balance(10, 500)).toBeNull()
    expect(balance(-10, 500)).toBeNull()
  })
})
