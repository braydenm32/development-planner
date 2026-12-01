// Before and after, on Design › Ground › Levelling (NU-02, NU-06, FL-04, NU-07): picking another edge
// choice for a levelled thing shows the three choices side by side first (cut and fill, the earth
// to take away, the walls, the tallest, the cost and the checks), and only "Use" changes the plan.
// A painted area's new level is shown before and after the same way. Nothing changes until asked.

import { useEffect, useState } from 'react'
import { Num, Select } from '../components/fields'
import { useCosts } from '../costs/store'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { EDGE_CHOICES, EDGE_LABELS, EDGE_WHY, edgeOf, withEdge } from '../plan/edges'
import type { EdgeChoice, Plan } from '../plan/model'
import { usePlan } from '../plan/store'
import type { Earth } from '../plan/useEarthworks'
import { showToast } from '../safety/store'
import { workAside } from '../plan/earthAway'
import type { PlainColumn } from '../plan/earthAside'
import { changeRows, compareEdges, previewChange, type ChangeColumn } from './previewFigures'
import { failsCounter } from './balance'
import { useFailsContext } from './countFails'

interface Ground {
  plan: Plan
  survey: Survey
  terrain: Terrain
  earth: Earth
}

/** Commit a column's plan, with Undo in the toast. */
function applyColumn(col: ChangeColumn, text: string) {
  usePlan.getState().commit(() => col.plan)
  const after = usePlan.getState().plan
  showToast({
    text,
    undo: () => {
      if (usePlan.getState().plan === after) usePlan.getState().undo()
    },
  })
}

/** Hands the columns to the earthworks worker: null where there is none, otherwise a way to call it off. */
type Away = (done: (cols: ChangeColumn[] | null) => void) => (() => void) | null

/**
 * Works the columns out a moment after the card opens (so it draws at once), again whenever the
 * plan changes: on the earthworks worker where there is one (src/plan/earthAside.ts), so the page
 * doesn't stop while each choice's ground is worked out, and otherwise here.
 */
function useColumns(open: boolean, plan: Plan, work: () => ChangeColumn[], away: Away): ChangeColumn[] | null {
  const [cols, setCols] = useState<{ plan: Plan; cols: ChangeColumn[] } | null>(null)
  useEffect(() => {
    if (!open) return
    let off: (() => void) | null = null
    const here = () => setCols({ plan, cols: work() })
    const t = setTimeout(() => {
      off = away(got => (got ? setCols({ plan, cols: got }) : here()))
      if (!off) here()
    }, 30)
    return () => {
      clearTimeout(t)
      off?.()
    }
    // The columns follow the plan; `work` and `away` are made fresh each render from the same inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, plan])
  return open && cols?.plan === plan ? cols.cols : null
}

/** The page's own plan for each column the worker sent back. */
const withPlans = (plan: Plan, id: string, cols: PlainColumn[]): ChangeColumn[] => cols.map(c => ({ ...c, plan: c.now ? plan : withEdge(plan, id, c.key as EdgeChoice) }))

/** The columns side by side, the one picked in bold, what got worse than now flagged. */
export function ChangeTable({ cols, picked }: { cols: ChangeColumn[]; picked?: string }) {
  const rows = changeRows(cols)
  return (
    <table className="cf-delta cf-compare">
      <thead>
        <tr>
          <th scope="col" />
          {cols.map(c => (
            <th key={c.key} scope="col" className={c.key === picked ? 'picked' : undefined}>
              {c.label}
              {c.now && cols.length > 2 ? ' (now)' : ''}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(r => (
          <tr key={r.label} className={r.changed ? 'changed' : undefined}>
            <th scope="row">{r.label}</th>
            {r.values.map((v, n) => (
              <td key={cols[n].key} className={[cols[n].key === picked ? 'picked' : '', r.worse[n] ? 'worse' : ''].filter(Boolean).join(' ') || undefined}>
                {v}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/**
 * A levelled thing's edge choice. Picking another opens the three side by side, with the picked one
 * marked; "Use" makes the change. "Compare the choices" opens them without picking.
 */
export function EdgeChooser({ g, live = g.plan, id, label = 'Edges', walls }: { g: Ground; live?: Plan; id: string; label?: string; walls?: string | null }) {
  // The comparison is of the plan the earthworks belong to; the field shows the choice as it is now.
  const now = edgeOf(g.plan, id)
  const [picked, setPicked] = useState<EdgeChoice | null>(null)
  const [open, setOpen] = useState(false)
  const costs = useCosts(s => s.data)
  const ctx = useFailsContext(g.plan, g.survey, g.terrain, g.earth)
  const cols = useColumns(
    open,
    g.plan,
    () => compareEdges(g.plan, id, now, g.survey, g.terrain, g.earth, costs, failsCounter(ctx, g.survey, g.terrain)),
    done => workAside({ kind: 'edges', plan: g.plan, id, current: now, costs, fails: ctx }, got => done(got && withPlans(g.plan, id, got))),
  )
  const options = EDGE_CHOICES.some(c => c.id === now) ? EDGE_CHOICES : [...EDGE_CHOICES, { id: now, label: EDGE_LABELS[now] }]
  const close = () => {
    setOpen(false)
    setPicked(null)
  }
  const shown = picked ?? edgeOf(live, id)
  return (
    <div className="edge-choice">
      <Select<EdgeChoice>
        label={label}
        value={shown}
        options={options}
        onChange={c => {
          setPicked(c === now ? null : c)
          setOpen(c !== now || open)
        }}
      />
      <p className="muted small">
        {EDGE_WHY[shown]}
        {walls && !picked ? ` ${walls}` : ''}{' '}
        {!open && (
          <button className="link" onClick={() => setOpen(true)}>
            Compare the choices
          </button>
        )}
      </p>
      {open && (
        <section className="cf-balance-card cf-edge-compare" aria-label="Edge choices compared" onKeyDown={e => e.key === 'Escape' && close()}>
          {cols ? (
            <>
              <ChangeTable cols={cols} picked={picked ?? undefined} />
              <p className="muted small">Walls count those the edges make and any drawn ones. Nothing changes until you pick one.</p>
              <div className="row">
                {cols
                  .filter(c => !c.now)
                  .map(c => (
                    <button key={c.key} className={c.key === picked ? 'primary' : 'secondary'} onClick={() => (close(), applyColumn(c, `Edges set to ${c.label}.`))}>
                      Use {c.label}
                    </button>
                  ))}
                <button className="secondary" onClick={close}>
                  {picked ? 'Keep ' + EDGE_LABELS[now] : 'Close'}
                </button>
              </div>
            </>
          ) : (
            <p className="muted small">Working out each choice…</p>
          )}
        </section>
      )}
    </div>
  )
}

/** A painted area's level: a new one is shown before and after, and set with "Change the level". */
export function PaintedLevel({ g, live = g.plan, areaId }: { g: Ground; live?: Plan; areaId: string }) {
  const area = g.plan.grading?.areas.find(a => a.id === areaId)
  const level = live.grading?.areas.find(a => a.id === areaId)?.rl ?? area?.rl
  const [to, setTo] = useState<number | null>(null)
  const costs = useCosts(s => s.data)
  const ctx = useFailsContext(g.plan, g.survey, g.terrain, g.earth)
  const next = (rl: number): Plan =>
    g.plan.grading ? { ...g.plan, grading: { ...g.plan.grading, areas: g.plan.grading.areas.map(a => (a.id === areaId ? { ...a, rl } : a)) } } : g.plan
  const cols = useColumns(
    to !== null,
    g.plan,
    () => previewChange(g.plan, next(to!), g.survey, g.terrain, g.earth, costs, failsCounter(ctx, g.survey, g.terrain)),
    done => {
      const after = next(to!)
      return workAside({ kind: 'change', plan: g.plan, next: after, costs, fails: ctx }, got =>
        done(
          got && [
            { key: 'now', label: 'Now', plan: g.plan, facts: got[0], now: true },
            { key: 'after', label: 'After', plan: after, facts: got[1], now: false },
          ],
        ),
      )
    },
  )
  if (!area) return null
  return (
    <>
      <Num
        label={area.mode === 'cut' ? 'Cut down to' : 'Fill up to'}
        unit="RL"
        value={to ?? level ?? area.rl}
        onCommit={rl => {
          const r = Math.round(rl * 1000) / 1000
          setTo(Math.abs(r - area.rl) < 0.0005 ? null : r)
        }}
      />
      {to !== null && (
        <section className="cf-balance-card" aria-label="New level, before and after" onKeyDown={e => e.key === 'Escape' && setTo(null)}>
          {cols ? <ChangeTable cols={cols} picked="after" /> : <p className="muted small">Working out what would change…</p>}
          <div className="row">
            {cols && (
              <button className="primary" onClick={() => (setTo(null), applyColumn(cols[1], `Level changed to RL ${to.toFixed(2)}.`))}>
                Change the level
              </button>
            )}
            <button className="secondary" onClick={() => setTo(null)}>
              Cancel
            </button>
          </div>
        </section>
      )}
    </>
  )
}
