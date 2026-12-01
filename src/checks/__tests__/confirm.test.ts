// "I've checked this": a tick on a row the app can't judge counts as OK while what it was about
// stays the same, is cleared once that changes, and prints as the designer's, not the app's.

import { describe, expect, it } from 'vitest'
import { checkCells } from '../../da/pack'
import { aboutOf, clearedText, confirmedText, dayText, tickFor, today, withConfirmations } from '../confirm'
import { countChecks, countsWords } from '../rules'
import type { CheckResult } from '../types'

const SRC = { clause: 'AS/NZS 2890.1', confidence: 'secondary' as const, asAt: 'test' }
const turn: CheckResult = { id: 'drive-turn', title: 'Turning in from the street', status: 'warn', value: 'Check with the designer', source: SRC, confirmable: true, about: 'drive A', aboutWhat: 'the driveway' }
const height: CheckResult = { id: 'hc-height', title: 'Building height', status: 'warn', value: '8.4 m', source: SRC }

describe('a tick on a check the app can’t judge', () => {
  const tick = tickFor(turn, ' Checked against the council’s drawing ', '2026-12-02')

  it('keeps the day, the note and what it was about', () => {
    expect(tick).toEqual({ on: '2026-12-02', about: 'drive A', note: 'Checked against the council’s drawing' })
    expect(tickFor(turn, '  ', '2026-12-02')).toEqual({ on: '2026-12-02', about: 'drive A' })
    expect(aboutOf({ ...turn, about: undefined, note: 'n' })).toBe('Check with the designer|n')
  })

  it('makes the row OK, confirmed by you, and counts it with the OKs', () => {
    const [r] = withConfirmations([turn], { confirmed: { 'drive-turn': tick } })
    expect(r.status).toBe('pass')
    expect(r.confirmed).toEqual(tick)
    expect(confirmedText(r.confirmed!)).toBe('Confirmed by you on 2 Dec 2026')
    expect(countsWords(countChecks([r]))).toEqual(['1 OK'])
  })

  it('is cleared, and says so, once what it was about changes', () => {
    const [r] = withConfirmations([{ ...turn, about: 'drive B' }], { confirmed: { 'drive-turn': tick } })
    expect(r.status).toBe('warn')
    expect(r.confirmed).toBeUndefined()
    expect(clearedText(r.cleared!, r)).toBe('You ticked this on 2 Dec 2026, but the driveway has changed since, so the tick was cleared. Check it again.')
  })

  it('never applies to a check the app can judge', () => {
    const [r] = withConfirmations([height], { confirmed: { 'hc-height': { on: '2026-12-02', about: aboutOf(height) } } })
    expect(r).toBe(height)
  })

  it('prints as confirmed by the designer, with the note, never as a pass', () => {
    const [r] = withConfirmations([turn], { confirmed: { 'drive-turn': tick } })
    const cells = checkCells(r)
    expect(cells[3].text).toBe('Confirmed by the designer')
    expect(cells[4].text).toMatch(/^Designer’s note: Checked against the council’s drawing/)
    expect(checkCells({ ...turn, status: 'pass' })[3].text).toBe('Yes')
  })

  it('writes the day as the panel does', () => {
    expect(dayText('2026-12-02')).toBe('2 Dec 2026')
    expect(today(new Date(2026, 11, 2))).toBe('2026-12-02')
  })
})
