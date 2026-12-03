// Treads set by hand: how many risers a stair has, how they split either side of a landing, and a
// straight stair's landing part way up.

import { describe, expect, it } from 'vitest'
import { normalizePlan, type Stair } from '../model'
import { stairLandingIssues } from '../stairLanding'
import { hasLanding, stairFlights, stairLayout, stairRisers, stairRules } from '../stairs'
import { splitLevels } from './fixtures'

const stair = (patch: Partial<Stair> = {}): Stair => ({
  id: 's',
  level: 'level_ground',
  at: [0, 0],
  angle: 0,
  width: 1,
  base: 0,
  rise: 3,
  going: 0.25,
  shape: 'straight',
  turn: 'left',
  ...patch,
})
const along = (s: Stair) => {
  const xs = stairLayout(s).outline.map(p => p[0])
  return Math.max(...xs) - Math.min(...xs)
}

describe('treads set by hand', () => {
  it('keeps the fewest risers within 190 mm until the person sets them', () => {
    expect(stairRisers(stair())).toBe(16)
    expect(stairFlights(stair({ shape: 'l' }))).toEqual([8, 8])
    expect(stairFlights(stair({ shape: 'u', rise: 2.9 }))).toEqual([8, 8])
  })

  it('makes the stair longer with more treads, and its risers shorter', () => {
    const s = stair({ risers: 18 })
    const L = stairLayout(s)
    expect(L.risers).toBe(18)
    expect(L.riser).toBeCloseTo(3 / 18)
    expect(along(s)).toBeCloseTo(17 * 0.25)
    expect(along(s)).toBeGreaterThan(along(stair()))
  })

  it('flags risers over 190 mm when there are too few treads', () => {
    expect(stairRules(stair({ risers: 14 })).find(r => r.id === 'riser')!.ok).toBe(false)
    expect(stairRules(stair({ risers: 17 })).find(r => r.id === 'riser')!.ok).toBe(true)
  })

  it('splits an L stair where the person says, and its steps still climb one riser at a time', () => {
    const s = stair({ shape: 'l', risers: 16, split: 5 })
    expect(stairFlights(s)).toEqual([5, 11])
    const L = stairLayout(s)
    expect(L.treads).toBe(14)
    const tops = L.steps.map(st => st.top)
    tops.forEach((t, i) => expect(t).toBeCloseTo(((i + 1) * 3) / 16))
    // The first flight is 4 treads up to the landing.
    const xs = L.outline.map(p => p[0])
    expect(Math.max(...xs)).toBeCloseTo(4 * 0.25 + 1)
  })

  it('keeps a flight at least one riser either side of the landing', () => {
    expect(stairFlights(stair({ shape: 'u', risers: 10, split: 0 }))).toEqual([1, 9])
    expect(stairFlights(stair({ shape: 'u', risers: 10, split: 12 }))).toEqual([9, 1])
  })

  it('lets a U stair’s longer second flight run back past its bottom step', () => {
    const s = stair({ shape: 'u', risers: 16, split: 4 })
    const xs = stairLayout(s).outline.map(p => p[0])
    expect(Math.min(...xs)).toBeCloseTo(3 * 0.25 - 11 * 0.25)
  })
})

describe('a straight stair with a landing part way up', () => {
  it('has a landing only when one is set', () => {
    expect(hasLanding(stair())).toBe(false)
    expect(hasLanding(stair({ landing: 0 }))).toBe(false)
    expect(hasLanding(stair({ landing: 1 }))).toBe(true)
  })

  it('puts the landing between the flights, the length the person set', () => {
    const s = stair({ landing: 1.2, split: 8 })
    const L = stairLayout(s)
    expect(L.landing).toBe(true)
    expect(L.treads).toBe(14)
    // 7 treads, the landing, 7 treads.
    expect(along(s)).toBeCloseTo(7 * 0.25 + 1.2 + 7 * 0.25)
    const landing = L.steps[7]
    expect(landing.top).toBeCloseTo(8 * (3 / 16))
    const lx = landing.pts.map(p => p[0])
    expect(Math.max(...lx) - Math.min(...lx)).toBeCloseTo(1.2)
    expect(L.treadLines).toHaveLength(16)
  })

  it('is never shorter than the NCC’s 750 mm landing', () => {
    expect(along(stair({ landing: 0.3, split: 8 }))).toBeCloseTo(14 * 0.25 + 0.75)
  })

  it('no longer says a long climb is too many risers for one flight', () => {
    const p = normalizePlan(splitLevels())
    const base = {
      level: 'level_low',
      at: [2, 3] as [number, number],
      rise: 3,
      risers: 20,
      toLevel: 'level_top',
    }
    expect(stairLandingIssues(p, stair(base)).map(i => i.id)).toContain('flight')
    expect(stairLandingIssues(p, stair({ ...base, landing: 1, split: 10 })).map(i => i.id)).not.toContain('flight')
  })

  it('says when a flight has just one riser', () => {
    const p = normalizePlan(splitLevels())
    const issues = stairLandingIssues(
      p,
      stair({
        level: 'level_low',
        at: [2, 3],
        shape: 'l',
        risers: 16,
        split: 1,
      }),
    )
    expect(issues.find(i => i.id === 'flight')?.text).toMatch(/^One riser before the landing/)
  })
})
