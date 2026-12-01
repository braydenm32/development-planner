// A quote for a whole group (added on the Quotes tab), the walls the earthworks need that the
// estimate prices before anyone draws them, and each line's way to its rate. Made-up house.

import { describe, expect, it } from 'vitest'
import type { Plan } from '../../plan/model'
import { designQuantities } from '../../plan/quantities'
import { box } from '../../plan/__tests__/fixtures'
import { estimate, groupQuoteId, quotedGroup } from '../estimate'
import { estimateCsv } from '../format'
import { emptyCosts, normalizeCosts, type CostsData } from '../model'

const G = 'ground'

/** A 10 x 8 m brick veneer box with two windows, a front door and a door inside. */
function house(): Plan {
  return {
    version: 1,
    levels: [{ id: G, name: 'Ground floor', elevation: 0, height: 2.7 }],
    walls: [...box(G, 'w', 0, 0, 10, 8), { id: 'mid', level: G, a: [5, 0], b: [5, 8], thickness: 0.11, kind: 'internal' }],
    openings: [
      { id: 'win1', wall: 'w_0', kind: 'window', offset: 2, width: 1.8, height: 1.2, sill: 0.9, flipHinge: false, flipSwing: false },
      { id: 'win2', wall: 'w_1', kind: 'window', offset: 4, width: 1.2, height: 1.2, sill: 0.9, flipHinge: false, flipSwing: false },
      { id: 'front', wall: 'w_2', kind: 'door', offset: 5, width: 0.92, height: 2.04, sill: 0, flipHinge: false, flipSwing: false },
      { id: 'inner', wall: 'mid', kind: 'door', offset: 4, width: 0.82, height: 2.04, sill: 0, flipHinge: false, flipSwing: false },
    ],
    rooms: [
      { id: 'r1', level: G, name: 'Living', at: [2.5, 4] },
      { id: 'r2', level: G, name: 'Bedroom', at: [7.5, 4] },
    ],
    areas: [],
    roofs: [],
    stairs: [],
    furniture: [],
    placement: { e: 1000, n: 1000, rotation: 0, ffl: 50 },
  }
}

const q = designQuantities(house(), null, [])
const quote = (amount: number, from = 'A supplier') => ({ amount, from, date: '2026-11-28' })
const withQuotes = (quotes: CostsData['quotes']): CostsData => ({ ...emptyCosts(), quotes })
const group = (e: ReturnType<typeof estimate>, id: string) => e.groups.find(g => g.id === id)!

describe('a quote for a whole group', () => {
  const plain = estimate(q, emptyCosts())
  const e = estimate(q, withQuotes({ [groupQuoteId('openings')]: quote(9000, 'Window Co') }))

  it('is kept under its group’s name, among the quotes by line, and survives a save', () => {
    expect(groupQuoteId('openings')).toBe('group:openings')
    expect(quotedGroup('group:openings')).toBe('openings')
    expect(quotedGroup('windows')).toBeNull()
    expect(quotedGroup('group:nonsense')).toBeNull()
    expect(normalizeCosts(JSON.parse(JSON.stringify(withQuotes({ 'group:openings': quote(9000) })))).quotes['group:openings']).toEqual(quote(9000))
  })

  it('replaces the group’s estimate: its lines come to the quote, each its share by its estimate', () => {
    const g = group(e, 'openings')
    expect(g.total).toBeCloseTo(9000, 6)
    expect(g.whole).toBe(true)
    const before = group(plain, 'openings')
    for (const l of g.lines) {
      const was = before.lines.find(x => x.id === l.id)!
      expect(l.byGroup).toBe(true)
      expect(l.quote).toMatchObject({ amount: 9000, from: 'Window Co' })
      expect(l.estimate).toBeCloseTo(was.estimate, 6)
      expect(l.amount).toBeCloseTo((9000 * was.estimate) / before.total, 6)
      expect(l.materials + l.labour).toBeCloseTo(l.amount, 6)
    }
    // Every other group is as it was.
    for (const other of plain.groups.filter(x => x.id !== 'openings' && x.id !== 'gov')) expect(group(e, other.id).total).toBeCloseTo(other.total, 6)
    expect(e.quoted).toBe(g.lines.length)
    expect(group(plain, 'openings').whole).toBe(false)
  })

  it('leaves a line with a quote of its own to that quote, and covers the rest', () => {
    const x = estimate(q, withQuotes({ windows: quote(2500, 'Glazier'), 'group:openings': quote(4000) }))
    const g = group(x, 'openings')
    const own = g.lines.find(l => l.id === 'windows')!
    expect(own).toMatchObject({ amount: 2500, quote: { from: 'Glazier' } })
    expect(own.byGroup).toBeFalsy()
    expect(g.total).toBeCloseTo(6500, 6)
    expect(g.lines.filter(l => l.byGroup).reduce((t, l) => t + l.amount, 0)).toBeCloseTo(4000, 6)
  })

  it('counts for nothing once every line in the group has its own', () => {
    const plainOpenings = group(plain, 'openings').lines.map(l => l.id)
    const own = Object.fromEntries(plainOpenings.map(id => [id, quote(100)]))
    const x = estimate(q, withQuotes({ ...own, 'group:openings': quote(4000) }))
    expect(group(x, 'openings').total).toBeCloseTo(100 * plainOpenings.length, 6)
    expect(group(x, 'openings').whole).toBe(false)
  })

  it('works on the fees too, after the margin is worked out', () => {
    const x = estimate(q, withQuotes({ 'group:fees': quote(20000) }))
    expect(group(x, 'fees').total).toBeCloseTo(20000, 6)
    expect(x.works).toBeCloseTo(plain.works, 6)
  })

  it('shows in the CSV as each line’s share, not the whole quote on every line', () => {
    const csv = estimateCsv(e, 'Test house', 'November 2026')
    const row = csv.split('\n').find(r => r.startsWith('Windows and doors,"Windows, aluminium"'))!
    expect(row).toContain('Its share of windows and doors’s quote from Window Co')
    expect(row).not.toContain(',9000,')
  })
})

describe('the walls the earthworks need that aren’t drawn', () => {
  const implied = { count: 2, length: 16, maxHeight: 1.5, face: 20, sleeperFace: 0, engineer: 1 }
  const e = estimate({ ...q, impliedRetaining: implied }, emptyCosts())

  it('are priced on a line that says so, with a link to them', () => {
    const l = e.lines.find(x => x.id === 'retaining-implied')!
    expect(l.from).toBe('Includes 2 walls the pad edges need that aren’t drawn yet, 16.0 m long, holding back up to 1.50 m')
    expect(l.link).toEqual({ label: 'Show them', at: 'design/ground/retaining' })
  })

  it('say it of one wall too', () => {
    const one = estimate({ ...q, impliedRetaining: { ...implied, count: 1 } }, emptyCosts())
    const l = one.lines.find(x => x.id === 'retaining-implied')!
    expect(l.from).toMatch(/^Includes 1 wall the pad edges need that isn’t drawn yet/)
    expect(l.link!.label).toBe('Show it')
  })

  it('leave the drawn walls’ lines without a link', () => {
    expect(e.lines.filter(x => x.link).map(x => x.id)).toEqual(['retaining-implied'])
  })
})

describe('each line’s rate', () => {
  it('is named on every line that has one, so the line can open it', () => {
    const e = estimate(q, emptyCosts())
    for (const l of e.lines.filter(x => x.group !== 'gov' && !x.computed)) expect(l.rateId, l.id).not.toBeNull()
  })
})
