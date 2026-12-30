// The second street of a corner lot (review-01): once it's picked under Lot facts that side takes its
// own setback, in the check and on the plan's setback lines. The made-up sample block (810 m²).

import { describe, expect, it } from 'vitest'
import { withSecondEdgeOnto } from '../../plan/streetSide'
import type { Plan } from '../../plan/model'
import { COUNCIL_TABLES } from '../councils'
import type { Measures } from '../measure'
import { hcSecondSetback, runChecks, setbackNeeds } from '../rules'
import { targetOf } from '../targets'
import { topicOf } from '../topics'
import type { CheckSettings, CouncilId, Pathway } from '../types'
import { measureSample, site } from './sample'

const s = site()
const base = measureSample({ checks: { frontEdge: 0, lotWidth: 20 } }, s)
const side = base.edges.find(e => e.role === 'side')!.index

/** The sample with side `side` this far from the house (m). */
function at(clearance: number, checks: Partial<CheckSettings> = {}): Measures {
  const ms = measureSample({ checks: { frontEdge: 0, lotWidth: 20, secondEdge: side, ...checks } }, s)
  return { ...ms, hasRoof: true, edges: ms.edges.map(e => (e.index === side ? { ...e, clearance } : e.role === 'side' ? { ...e, clearance: 6 } : e)) }
}
const row = (ms: Measures, route: Pathway, council: CouncilId = 'wollongong') => runChecks({ ...ms, settings: { ...ms.settings, councils: { [council]: true } } }, route, council).find(r => r.id.endsWith('-second'))

describe('a corner lot’s second street', () => {
  it('asks 2, 3 or 5 m by lot size (Housing Code cl 3.10)', () => {
    expect([200, 600, 600.1, 1500, 1500.1].map(hcSecondSetback)).toEqual([2, 2, 3, 3, 5])
  })

  it('is held to its own setback, not a side boundary’s', () => {
    expect(at(1.97).lotArea).toBeCloseTo(810, -1)
    expect(row(at(1.97), 'cdc')).toMatchObject({ status: 'fail', limit: '3 m on an 810 m² lot' })
    expect(row(at(3), 'cdc')!.status).toBe('pass')
    for (const [council, least] of [['wollongong', 3], ['central-coast', 2], ['blue-mountains', 3]] as const) {
      expect(row(at(least - 0.01), 'da', council)!.status, council).toBe('fail')
      expect(row(at(least), 'da', council)!.status, council).toBe('pass')
    }
    // Kiama has two figures and which street gets which wasn't read: between them it's to confirm.
    expect([2.9, 3.2, 3.5].map(c => row(at(c), 'da', 'kiama')!.status)).toEqual(['fail', 'warn', 'pass'])
    // The side row is about the other side now.
    expect(runChecks(at(1.97), 'cdc').find(r => r.id === 'hc-side')!.value).toMatch(/^6\.00 m/)
    expect(runChecks(at(1.97), 'da', 'wollongong').find(r => r.id === 'da-side-rear')!.value).not.toMatch(/^1\.97/)
  })

  it('says the garage’s own setback isn’t checked, and pins the row on that side', () => {
    expect(row(at(1.97), 'cdc')!.note).toMatch(/garage’s own setback to this street isn’t checked/)
    expect(row(at(1.97), 'da')!.note).toMatch(/\(5\.5 m\) isn’t checked/)
    const r = row(at(1.97), 'cdc')!
    expect(topicOf(r.id)).toBe('setbacks')
    const e = base.edges[side]
    expect(targetOf(r, at(1.97))!.lines).toEqual([[e.a, e.b]])
  })

  it('draws that side’s line at its own setback', () => {
    const line = (ms: Measures, route: Pathway) => setbackNeeds(ms, route, COUNCIL_TABLES.wollongong).find(n => n.index === side)
    expect(line(base, 'cdc')!.need).toBeLessThan(2)
    expect(line(at(4), 'cdc')).toMatchObject({ role: 'second', need: 3 })
    expect(line(at(4), 'da')).toMatchObject({ role: 'second', need: 3 })
  })

  it('changes nothing until it is picked, on a battle-axe lot, or for a side that is the front or gone', () => {
    const roles = (checks: Partial<CheckSettings>) => measureSample({ checks: { frontEdge: 0, ...checks } }, s).edges.map(e => e.role)
    const plain = roles({})
    expect(plain).not.toContain('second')
    expect(roles({ secondEdge: 0 })).toEqual(plain)
    expect(roles({ secondEdge: 40 })).toEqual(plain)
    expect(roles({ secondEdge: side, battleAxe: true })).toEqual(roles({ battleAxe: true }))
    expect(row(base, 'cdc')).toBeUndefined()
  })

  it('stays on the side facing the same way when the survey is replaced', () => {
    const square = [[0, 0], [10, 0], [10, 20], [0, 20]] as [number, number][]
    const from1 = [...square.slice(1), square[0]]
    const plan = { checks: { pathway: 'cdc', battleAxe: false, councils: {}, secondEdge: 1 } } as unknown as Plan
    expect(withSecondEdgeOnto(plan, square, from1).checks!.secondEdge).toBe(0)
    expect(withSecondEdgeOnto(plan, null, from1).checks!.secondEdge).toBeUndefined()
    expect(withSecondEdgeOnto(plan, square, square)).toBe(plan)
  })
})
