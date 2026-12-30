// The earthworks in one answer (NU-10): how much digging, which walls, what it costs, and whether
// anything needs doing. The numbers come from the strip's own helper (useKeyNumbers) and the
// estimate's own lines (Review › Costs), so they read the same as there.

import { ENGINEER_TEXT } from '../checks/engineer'
import type { Estimate } from '../costs/estimate'
import type { KeyNumbers } from '../shell/useKeyNumbers'
import { aboutWords, balanceWords, keptText, netText } from '../shell/format'

export interface EarthVerdict {
  /** Nothing to do, or something to look at. */
  ok: boolean
  /** One line: "Looks OK: balanced, no wall over 600 mm, nothing past the boundary." */
  text: string
  /** What needs attention, each in a few words. */
  issues: string[]
}

/** The earthworks' verdict, from the strip's numbers; null before anything is levelled. */
export function earthworksVerdict(n: Pick<KeyNumbers, 'earth' | 'retaining' | 'batters'>): EarthVerdict | null {
  const e = n.earth
  if (!e) return null
  const issues: string[] = []
  if (e.outOfBalance) issues.push(`out of balance, ${netText(e.net)}`)
  if (n.retaining?.engineer) issues.push(`a retaining wall over ${ENGINEER_TEXT} needs an engineer`)
  if (n.batters) issues.push(`earth slopes (batters) reach ${n.batters}`)
  if (issues.length) return { ok: false, text: `Needs attention: ${issues.join('; ')}.`, issues }
  const walls = n.retaining && n.retaining.maxHeight > 0 ? `retaining walls up to ${n.retaining.maxHeight.toFixed(2)} m` : `no retaining wall over ${ENGINEER_TEXT}`
  // Left over within the tolerance is about balanced; only earth taken away or brought in on purpose (keepNet) is meant.
  // Said in the words Cut and fill, Place and the Overview use (src/shell/format.ts), so one state reads one way.
  const balance = e.bedOnly ? balanceWords(0) : e.balance === 'balanced' ? balanceWords(e.net) : keptText(e.net)
  return { ok: true, text: `Looks OK: ${balance}; ${walls}; nothing past the boundary.`, issues }
}

/** The estimate's earthworks lines: dig, fill, earth taken away or brought in, and retaining walls. */
const EARTH_LINES = { dig: ['cut', 'topsoil'], fill: ['fill'], away: ['spoil', 'import'], walls: ['retaining-sleeper', 'retaining-block', 'retaining-implied', 'retaining-implied-sleeper'] } as const

export interface EarthCost {
  total: number
  dig: number
  fill: number
  /** Earth taken away, or fill brought in. */
  away: number
  walls: number
}

/** What the earthworks and retaining walls cost in the estimate, from its own lines; null when it has none. */
export function earthworksCost(est: Pick<Estimate, 'lines'>): EarthCost | null {
  const sum = (ids: readonly string[]) => est.lines.filter(l => ids.includes(l.id)).reduce((t, l) => t + l.amount, 0)
  const dig = sum(EARTH_LINES.dig)
  const fill = sum(EARTH_LINES.fill)
  const away = sum(EARTH_LINES.away)
  const walls = sum(EARTH_LINES.walls)
  const total = dig + fill + away + walls
  if (total <= 0) return null
  return { total, dig, fill, away, walls }
}

/**
 * The two lines under the floor level box (NU-09, AP-06): what this floor digs and fills, and the walls it needs.
 * `suggested`: how many walls Retaining walls suggests, so none is said to be needed only when none is.
 */
export function floorResultLines(n: Pick<KeyNumbers, 'earth' | 'retaining'>, suggested = 0): string[] {
  const e = n.earth
  if (!e) return []
  // The balance in the shared words (src/shell/format.ts); out of balance it is just what's left over, with Place's link to the cut and fill.
  const left = e.bedOnly || Math.abs(e.net) < 0.05 ? 'in balance' : e.balance === 'balanced' ? aboutWords(e.net) : e.outOfBalance ? netText(e.net) : keptText(e.net)
  const lines = [`Cut ${e.cut.toFixed(1)} · fill ${e.fill.toFixed(1)} m³ · ${left}`]
  const r = n.retaining
  if (r && r.maxHeight > 0) lines.push(`Retaining walls up to ${r.maxHeight.toFixed(2)} m${r.engineer ? `: over ${ENGINEER_TEXT}, needs an engineer` : ''}`)
  else lines.push(suggested > 0 ? `No retaining walls drawn, ${suggested} suggested` : 'No retaining walls needed')
  return lines
}
