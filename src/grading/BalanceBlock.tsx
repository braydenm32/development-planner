// Balance, beside the house's floor level in Design › Ground › Place (it moves that floor): what moving
// the floor would change, before and after, and only then the move. A design that cuts or fills on
// purpose can say so, and the strip's "Out of balance" goes quiet.

import { useEffect, useRef, useState } from 'react'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import type { Plan } from '../plan/model'
import { usePlan } from '../plan/store'
import type { Earth } from '../plan/useEarthworks'
import { useProjectsState } from '../projects/session'
import { showToast } from '../safety/store'
import { levelWords } from '../start/sketch'
import { workAside } from '../plan/earthAway'
import { balancedPlan, balancePreview, balanceRows, failsCounter, type BalancePreview } from './balance'
import { useFailsContext } from './countFails'
import { balanceKey, closeBalance, useBalanceAsk } from './balanceAsk'
import { useShowActions } from './showActions'

interface Props {
  plan: Plan
  survey: Survey
  terrain: Terrain
  earth: Earth | null
}

/**
 * Balance, which asks first: what moving the floor would change (the floor, cut and fill, the
 * tallest wall, the roof, the batters and the checks), before and after, and only then moves it.
 * (A design that cuts or fills on purpose says so at the foot of Design › Ground › Cut and fill's totals.)
 */
export function BalanceBlock({ plan, survey, terrain, earth }: Props) {
  const open = useBalanceAsk(s => s.open)
  const ctx = useFailsContext(plan, survey, terrain, earth)
  const [preview, setPreview] = useState<BalancePreview | null | 'none' | 'working'>(null)
  useEffect(() => {
    if (!open) {
      setPreview(null)
      return
    }
    setPreview('working')
    let off: (() => void) | null = null
    const here = () => setPreview(balancePreview(plan, survey, terrain, earth, failsCounter(ctx, survey, terrain)) ?? 'none')
    // A moment after the box draws, so it opens at once while the ground is worked out again: on the
    // earthworks worker where there is one (src/plan/earthAside.ts), otherwise here.
    const t = setTimeout(() => {
      off = earth
        ? workAside({ kind: 'balance', plan, fails: ctx }, got => (!got ? here() : setPreview(got === 'none' ? 'none' : { ...got, plan: balancedPlan(plan, got.to) })))
        : null
      if (!off) here()
    }, 30)
    return () => {
      clearTimeout(t)
      off?.()
    }
    // Worked out once each time it opens; a change to the plan closes it (./balanceAsk.ts).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  // The card takes focus as it opens, and its button takes it back as it closes: never the page body.
  const box = useRef<HTMLDivElement>(null)
  const wasOpen = useRef(false)
  useEffect(() => {
    const at = document.activeElement
    if ((open || wasOpen.current) && (!at || at === document.body || box.current?.contains(at))) box.current?.querySelector<HTMLElement>('button')?.focus()
    wasOpen.current = open
  }, [open])
  const actions = useShowActions<HTMLDivElement>(open && preview !== null && preview !== 'working')
  const sketch = useProjectsState(s => !!s.opened?.survey?.sketch)
  const apply = (p: BalancePreview) => {
    closeBalance()
    const st = usePlan.getState()
    st.commit(() => p.plan)
    const after = usePlan.getState().plan
    const by = p.after.ffl - p.before.ffl
    showToast({
      text: `Floor moved ${by > 0 ? 'up' : 'down'} ${Math.abs(by).toFixed(2)} m, to ${levelWords(p.to, sketch)}, where cut and fill are about equal.`,
      undo: () => {
        if (usePlan.getState().plan === after) usePlan.getState().undo()
      },
    })
  }
  return (
    <div ref={box} className="cf-balance">
      {!open ? (
        <div className="row">
          <button className="secondary" onClick={() => useBalanceAsk.setState({ open: true })}>
            Balance cut and fill…
          </button>
        </div>
      ) : (
        <section className="cf-balance-card" role="dialog" aria-label="Balance cut and fill" onKeyDown={balanceKey}>
          {preview === 'working' || preview === null ? (
            <p className="muted small">Working out what would move…</p>
          ) : preview === 'none' ? (
            <p className="small">Cut and fill can’t be balanced by moving the floor up or down within 6 m.</p>
          ) : stays(preview) ? (
            <p className="small">Already balanced: the floor is where cut and fill are closest to equal.</p>
          ) : (
            <BalanceTable p={preview} sketch={sketch} />
          )}
          <div className="row cf-actions" ref={actions}>
            {preview && typeof preview === 'object' && !stays(preview) && (
              <button className="primary" onClick={() => apply(preview)}>
                Move the floor
              </button>
            )}
            <button className="secondary" onClick={closeBalance}>
              {preview && typeof preview === 'object' && stays(preview) ? 'Close' : 'Cancel'}
            </button>
          </div>
        </section>
      )}
    </div>
  )
}

/** The move rounds to nothing (it's shown to the 10 mm): the floor is at its balanced level already. */
const stays = (p: BalancePreview) => Math.abs(p.after.ffl - p.before.ffl) < 0.005

function BalanceTable({ p, sketch }: { p: BalancePreview; sketch: boolean }) {
  const rows = balanceRows(p)
  const by = p.after.ffl - p.before.ffl
  const worse = rows.filter(r => r.worse)
  return (
    <>
      <p className="small">
        <b>
          Moves the floor {by > 0 ? 'up' : 'down'} {Math.abs(by).toFixed(2)} m
        </b>
        , to {levelWords(p.to, sketch)}, and every level with it.
      </p>
      <table className="cf-delta">
        <thead>
          <tr>
            <th scope="col" />
            <th scope="col">Now</th>
            <th scope="col">After</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.label} className={r.worse ? 'worse' : r.changed ? 'changed' : undefined}>
              <th scope="row">{r.label}</th>
              <td>{r.before}</td>
              <td>{r.after}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {worse.length > 0 && <p className="notice small">Worse after: {worse.map(r => r.label.toLowerCase()).join(', ')}.</p>}
    </>
  )
}
