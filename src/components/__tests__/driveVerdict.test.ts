// Design › Driveway: the driveway checks as one line ahead of the folded rows (GROUND-7).

import { describe, expect, it } from 'vitest'
import type { CheckResult, CheckStatus } from '../../checks/types'
import { driveVerdict } from '../driveVerdict'

const row = (title: string, status: CheckStatus) => ({ id: title, title, status }) as CheckResult
const six = (over: Record<string, CheckStatus> = {}) =>
  ['Driveway grade', 'Tilt across', 'Footpath crossing', 'Changes of grade', 'Scraping underneath', 'Turning in from the street'].map(t => row(t, over[t] ?? 'pass'))

describe('the driveway checks in one line', () => {
  it('says plainly when a car gets in', () => {
    expect(driveVerdict(six())).toEqual({ tone: 'ok', text: 'OK to drive: all 6 driveway checks pass.' })
  })

  it('names what fails, and what else needs a look', () => {
    expect(driveVerdict(six({ 'Driveway grade': 'fail', 'Scraping underneath': 'warn' }))).toEqual({
      tone: 'fix',
      text: 'Not OK to drive yet: 1 to fix (driveway grade), and 1 to look at.',
    })
    expect(driveVerdict(six({ 'Footpath crossing': 'unknown' })).text).toBe('Looks drivable, with 1 to look at (footpath crossing).')
  })

  it('counts the swept path, so it never says drivable while the car hits something', () => {
    const swept = (status: CheckStatus) => [{ id: 'drive-swept', title: 'B85 car can drive in', status } as CheckResult]
    expect(driveVerdict(six(), swept('fail'))).toEqual({ tone: 'fix', text: 'Not OK to drive yet: 1 to fix (the car’s path in).' })
    expect(driveVerdict(six(), swept('warn')).text).toBe('Looks drivable, with 1 to look at (the car’s path in).')
    expect(driveVerdict(six(), swept('pass')).text).toBe('OK to drive: all 6 driveway checks pass, and the car fits.')
  })

  it('says which wait for something to be drawn', () => {
    expect(driveVerdict(six({ 'Turning in from the street': 'incomplete' })).text).toBe('1 of the 6 checks waits for something to be drawn (turning in from the street); the rest are OK.')
  })
})
