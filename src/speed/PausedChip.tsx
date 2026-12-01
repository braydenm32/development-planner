import { catchUpNow, useRested } from '../plan/settled'
import { useCalcMode } from './mode'
import './speed.css'

/**
 * With the numbers set to wait until asked (Design › More › Speed): says they are out of date once
 * the plan has changed, and brings them up to date. `float` where there is no strip to sit in (a phone).
 */
export function PausedChip({ float = false }: { float?: boolean }) {
  const mode = useCalcMode(s => s.mode)
  const behind = useRested(s => s.behind)
  if (mode !== 'ask' || !behind) return null
  return (
    <button className={`paused-chip${float ? ' float' : ''}`} onClick={catchUpNow} title="The numbers wait until you ask (Design › More › Speed). They show the plan as it was when they were last worked out.">
      <b>Numbers paused</b>
      <span>Update</span>
    </button>
  )
}
