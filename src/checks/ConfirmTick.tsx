// "I've checked this" on a Review › Checks row the app can't judge by itself (./confirm.ts): a
// tick with an optional note, kept with the plan as one undoable step. Ticked, the row counts as
// OK and says who confirmed it and when; a tick that no longer holds says why it was cleared.

import { TextField } from '../components/fields'
import { usePlan } from '../plan/store'
import { checkSettingsOf } from './councils'
import { aboutOf, clearedText, confirmedText, tickFor } from './confirm'
import type { CheckResult, Confirmation } from './types'

/** Put a tick on a row, change its note, or take it off (null), as one undoable step. */
function setConfirmed(id: string, tick: Confirmation | null) {
  usePlan.getState().commit(p => {
    const s = checkSettingsOf(p.checks)
    const confirmed = { ...s.confirmed }
    if (tick) confirmed[id] = tick
    else delete confirmed[id]
    return { ...p, checks: { ...s, confirmed } }
  })
}

const CONFIRM_LABEL = 'I’ve checked this'

export function ConfirmTick({ r }: { r: CheckResult }) {
  // The plan's own tick, so the box answers at once; the row's count follows when the checks are worked out again.
  const kept = usePlan(st => st.plan?.checks?.confirmed?.[r.id])
  if (!r.confirmable) return null
  const tick = kept && kept.about === aboutOf(r) ? kept : undefined
  return (
    <div className="check-confirm">
      {r.cleared && !tick && (
        <p className="notice small" role="status">
          {clearedText(r.cleared, r)}
        </p>
      )}
      <label className="check">
        <input type="checkbox" checked={!!tick} onChange={e => setConfirmed(r.id, e.target.checked ? tickFor(r, r.cleared?.note) : null)} />
        <span>{CONFIRM_LABEL}</span>
      </label>
      {tick && (
        <>
          <p className="muted small">
            {confirmedText(tick)}
            {tick.note ? `: ${tick.note}` : '.'}
          </p>
          <TextField label="Note (optional)" value={tick.note ?? ''} onCommit={note => setConfirmed(r.id, { ...tick, note })} />
        </>
      )}
    </div>
  )
}
