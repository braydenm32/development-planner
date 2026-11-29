// Balance, beside the house's floor level in Earthworks › Place (it moves that floor): what moving
// the floor would change, before and after, and only then the move. A design that cuts or fills on
// purpose can say so, and the strip's "Out of balance" goes quiet.

import { useEffect, useMemo, useRef, useState } from 'react'
import { useCheckTrees } from '../checks/siteTrees'
import { checksFor } from '../checks/useChecks'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { useMap } from '../map/store'
import { balancedFloorRL, slabBedOnly } from '../plan/keyNumbers'
import { isPieceId } from '../plan/groundPieces'
import { earthworksOf, floorRL, slabBedOf, type Earthworks, type Plan } from '../plan/model'
import { usePlan } from '../plan/store'
import type { Earth } from '../plan/useEarthworks'
import { useProjects } from '../projects/session'
import { showToast } from '../safety/store'
import { levelWords } from '../start/sketch'
import { useSunFacts } from '../sun/useSun'
import { balancePreview, balanceRows, type BalancePreview, type CountFails } from './balance'
import { closeBalance, useBalanceAsk } from './balanceAsk'
import './grading.css'

interface Props {
  plan: Plan
  survey: Survey
  terrain: Terrain
  earth: Earth | null
}

const setEarthworks = (patch: Partial<Earthworks>) => usePlan.getState().commit(p => ({ ...p, earthworks: { ...earthworksOf(p), ...patch } }))

/** Counts the checks that fail as Design › Checks does: the same trees, planning facts and sun. */
function useCountFails(plan: Plan, survey: Survey, terrain: Terrain, earth: Earth | null): CountFails {
  const trees = useCheckTrees()
  const planning = useMap(s => s.place?.planning ?? null)
  const dem = !!useProjects().opened?.survey?.dem
  const sun = useSunFacts(plan, survey, terrain, earth)
  return useMemo(() => (p: Plan, e: Earth) => checksFor({ plan: p, survey, terrain, earth: e, trees, sun, dem, planning }).counts.fail, [survey, terrain, trees, sun, dem, planning])
}

/**
 * Balance, which asks first: what moving the floor would change (the floor, cut and fill, the
 * tallest wall, the roof, the batters and the checks), before and after, and only then moves it.
 * A design that cuts or fills on purpose can say so, and the strip's "Out of balance" goes quiet.
 */
export function BalanceBlock({ plan, survey, terrain, earth }: Props) {
  // The earth left over is only the slab's own bed: nothing to balance, as Cut & fill says.
  const bedOnly = useMemo(
    () =>
      !!earth &&
      earth.platforms.length > 0 &&
      !earth.prep.platforms.some(p => isPieceId(p.id)) &&
      slabBedOnly(balancedFloorRL(plan, earth.prep), floorRL(plan), slabBedOf(plan), earth.platforms.some(p => p.pad)),
    [plan, earth],
  )
  const open = useBalanceAsk(s => s.open)
  const fails = useCountFails(plan, survey, terrain, earth)
  const [preview, setPreview] = useState<BalancePreview | null | 'none' | 'working'>(null)
  useEffect(() => {
    if (!open) {
      setPreview(null)
      return
    }
    setPreview('working')
    // A moment after the box draws, so it opens at once while the ground is worked out again.
    const t = setTimeout(() => setPreview(balancePreview(plan, survey, terrain, earth, fails) ?? 'none'), 30)
    return () => clearTimeout(t)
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
  const sketch = !!useProjects().opened?.survey?.sketch
  const ew = earthworksOf(plan)
  const net = earth ? earth.result.cut - earth.result.fill : 0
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
        <section className="cf-balance-card" role="dialog" aria-label="Balance cut and fill">
          {preview === 'working' || preview === null ? (
            <p className="muted small">Working out what would move…</p>
          ) : preview === 'none' ? (
            <p className="small">Cut and fill can’t be balanced by moving the floor up or down within 6 m.</p>
          ) : (
            <BalanceTable p={preview} sketch={sketch} />
          )}
          <div className="row">
            {preview && typeof preview === 'object' && (
              <button className="primary" onClick={() => apply(preview)}>
                Move the floor
              </button>
            )}
            <button className="secondary" onClick={closeBalance}>
              Cancel
            </button>
          </div>
        </section>
      )}
      {Math.abs(net) >= 0.05 && (!bedOnly || !!ew.keepNet) && (
        <label className="check cf-keep">
          <input type="checkbox" checked={!!ew.keepNet} onChange={e => setEarthworks({ keepNet: e.target.checked || undefined })} />
          <span>
            I mean to {net > 0 ? 'take earth away' : 'bring fill in'}
            <span className="muted small"> · the strip stops saying “Out of balance”</span>
          </span>
        </label>
      )}
    </div>
  )
}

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
