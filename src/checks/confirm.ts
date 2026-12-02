// "I've checked this": the checks the app can't judge by itself (the car turning in from the
// street, the land's flags from the planning maps, a report a steep block needs) never pass on
// their own, whatever is drawn. Each rule marks those rows `confirmable`; ticking one keeps the
// date, a note and what the row was about with the plan. While what it was about stays the same the
// row counts as OK, "confirmed by you"; once it changes (the driveway moves) the tick no longer
// holds and the row says so. The DA pack prints it as confirmed by the designer, never as a pass.

import type { CheckResult, CheckSettings, Confirmation } from './types'

/** What a confirmable row is about: its own `about`, else what it says. A change to it clears the tick. */
export const aboutOf = (r: CheckResult): string => r.about ?? `${r.value ?? ''}|${r.note ?? ''}`

/** Today as the tick keeps it: "2026-12-02". */
export const today = (now = new Date()): string => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`

/** "2 Dec 2026". */
export function dayText(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return iso
  return new Date(y, m - 1, d).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** The rows with the person's ticks applied: a tick that still holds makes its row OK, one that no longer does is said on the row. */
export function withConfirmations(results: CheckResult[], settings: Pick<CheckSettings, 'confirmed'>): CheckResult[] {
  const ticks = settings.confirmed
  if (!ticks) return results
  return results.map(r => {
    const t = ticks[r.id]
    if (!t || !r.confirmable) return r
    if (t.about !== aboutOf(r)) return { ...r, cleared: t }
    return { ...r, status: 'pass', confirmed: t }
  })
}

/** The tick for a row, as kept with the plan. */
export const tickFor = (r: CheckResult, note?: string, on = today()): Confirmation => ({ on, about: aboutOf(r), ...(note?.trim() ? { note: note.trim() } : {}) })

/** "Confirmed by you on 2 Dec 2026". */
export const confirmedText = (c: Confirmation) => `Confirmed by you on ${dayText(c.on)}`

/** Said on a row whose tick no longer holds. */
export const clearedText = (c: Confirmation, r: CheckResult) =>
  `You ticked this on ${dayText(c.on)}, but ${r.aboutWhat ?? 'what it checks'} has changed since, so the tick was cleared. Check it again.`

/** What a printed checklist says in a confirmed row's "Complies" column. */
export const CONFIRMED_PRINT = 'Confirmed by the designer'
