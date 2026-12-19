// Design › Driveway's one line for the driveway checks (GROUND-7): whether a car gets in, and what
// to look at, ahead of the rows themselves, which fold shut beneath it. The rows are the same ones
// Review › Checks lists (src/checks/crossing.ts).

import type { CheckResult } from '../checks/types'
import { WORD_OF } from '../checks/topics'

export interface DriveVerdict {
  /** 'ok' when nothing needs doing, 'confirm' when something needs a look, 'fix' when one fails. */
  tone: 'ok' | 'confirm' | 'fix'
  text: string
}

const names = (rows: CheckResult[]) => rows.map(r => r.title.toLowerCase()).join(', ')

/** The driveway checks in one sentence: "Not OK to drive yet: 1 to fix (driveway grade)." */
export function driveVerdict(rows: CheckResult[]): DriveVerdict {
  const of = (w: string) => rows.filter(r => WORD_OF[r.status] === w)
  const fix = of('fix')
  const look = [...of('confirm'), ...of('fact')]
  const waiting = of('draw')
  if (fix.length) return { tone: 'fix', text: `Not OK to drive yet: ${fix.length} to fix (${names(fix)})${look.length ? `, and ${look.length} to look at` : ''}.` }
  if (look.length) return { tone: 'confirm', text: `Looks drivable, with ${look.length} to look at (${names(look)}).` }
  if (waiting.length) return { tone: 'confirm', text: `${waiting.length} of the ${rows.length} checks ${waiting.length === 1 ? 'waits' : 'wait'} for something to be drawn (${names(waiting)}); the rest are OK.` }
  return { tone: 'ok', text: `OK to drive: all ${rows.length} driveway checks pass.` }
}
