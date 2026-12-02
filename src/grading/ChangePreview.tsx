// Before and after, on Design › Ground › Levelling (NU-02, NU-06, FL-04, NU-07): a levelled thing's
// edge choice is set the moment it's picked from the list, and what it changed shows before and
// after (cut and fill, the earth to take away, the walls, the tallest, the cost and the checks),
// with a way back. "Compare the choices" sets the three side by side first, where "Use" changes
// the plan. A painted area's new level is shown before and after, and changes only when asked.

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
import { chooseEdge, edgeBack, type EdgeChange } from './edgePick'
import { changeMade, changeRows, columnsFor, compareEdges, previewChange, type ChangeColumn, type Worked } from './previewFigures'
import { failsCounter } from './balance'
import { useFailsContext } from './countFails'
import { useShowActions } from './showActions'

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
 * plan or `key` changes: on the earthworks worker where there is one (src/plan/earthAside.ts), so
 * the page doesn't stop while each choice's ground is worked out, and otherwise here. `key` is
 * what the columns are of besides the plan (a painted area's new level).
 */
function useColumns(open: boolean, plan: Plan, work: () => ChangeColumn[], away: Away, key: unknown = null): ChangeColumn[] | null {
  const [cols, setCols] = useState<Worked | null>(null)
  useEffect(() => {
    if (!open) return
    let off: (() => void) | null = null
    const here = () => setCols({ plan, key, cols: work() })
    const t = setTimeout(() => {
      off = away(got => (got ? setCols({ plan, key, cols: got }) : here()))
      if (!off) here()
    }, 30)
    return () => {
      clearTimeout(t)
      off?.()
    }
    // The columns follow the plan and the key; `work` and `away` are made fresh each render from those.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, plan, key])
  return columnsFor(cols, open, plan, key)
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
 * A levelled thing's edge choice. Picking one from the list sets it at once, as one undo step, with
 * a toast to undo it; then what it changed shows before and after, with a button back to the choice
 * it had. The list only ever shows the choice that's saved. "Compare the choices" sets the three
 * side by side, where "Use" makes the change.
 */
export function EdgeChooser({ g, live = g.plan, id, label = 'Edges', walls }: { g: Ground; live?: Plan; id: string; label?: string; walls?: string | null }) {
  // The comparison is of the plan the earthworks belong to; the field shows the choice as it is now.
  const now = edgeOf(g.plan, id)
  const [open, setOpen] = useState(false)
  const [made, setMade] = useState<EdgeChange | null>(null)
  const costs = useCosts(s => s.data)
  const ctx = useFailsContext(g.plan, g.survey, g.terrain, g.earth)
  // "What this changed" stays only while the plan is the one the change made: another edit (or Undo) closes it.
  const change = made && made.after === live ? made : null
  // Its numbers wait for the change's own earthworks: until they arrive the card says it's working them out.
  const landed = !!change && g.plan === live
  const cols = useColumns(
    open,
    g.plan,
    () => compareEdges(g.plan, id, now, g.survey, g.terrain, g.earth, costs, failsCounter(ctx, g.survey, g.terrain)),
    done => workAside({ kind: 'edges', plan: g.plan, id, current: now, costs, fails: ctx }, got => done(got && withPlans(g.plan, id, got))),
  )
  const changeLabels = change ? { before: `Before (${EDGE_LABELS[change.from]})`, after: `Now (${EDGE_LABELS[change.to]})` } : null
  const changeCols = useColumns(
    landed,
    g.plan,
    () => (change && changeLabels ? changeMade(change.before, change.after, changeLabels, g.survey, g.terrain, g.earth, costs, failsCounter(ctx, g.survey, g.terrain)) : []),
    // On the worker the plan as it is now is the one whose earthworks are on show, and the plan before is worked out again.
    done =>
      change && changeLabels
        ? workAside({ kind: 'change', plan: change.after, next: change.before, costs, fails: ctx }, got =>
            done(
              got && [
                { key: 'before', label: changeLabels.before, plan: change.before, facts: got[1], now: true },
                { key: 'after', label: changeLabels.after, plan: change.after, facts: got[0], now: false },
              ],
            ),
          )
        : null,
  )
  const pick = (c: EdgeChoice) => {
    setOpen(false)
    setMade(chooseEdge(id, c))
  }
  const back = (c: EdgeChange) => {
    setMade(null)
    edgeBack(id, c)
  }
  const actions = useShowActions<HTMLDivElement>(open && !change && !!cols)
  // The list shows the choice that's saved, in the plan as it is now.
  const saved = edgeOf(live, id)
  const options = EDGE_CHOICES.some(c => c.id === saved) ? EDGE_CHOICES : [...EDGE_CHOICES, { id: saved, label: EDGE_LABELS[saved] }]
  return (
    <div className="edge-choice">
      <Select<EdgeChoice> label={label} value={saved} options={options} onChange={pick} />
      <p className="muted small">
        {EDGE_WHY[saved]}
        {walls ? ` ${walls}` : ''}{' '}
        {!open && !change && (
          <button className="link" onClick={() => setOpen(true)}>
            Compare the choices
          </button>
        )}
      </p>
      {change && (
        <section className="cf-balance-card cf-edge-compare" aria-label="What this changed" onKeyDown={e => e.key === 'Escape' && setMade(null)}>
          <p className="small">
            <strong>What this changed</strong>
          </p>
          {changeCols ? <ChangeTable cols={changeCols} picked="after" /> : <p className="muted small">Working out what changed…</p>}
          <div className="row">
            <button className="secondary" onClick={() => back(change)}>
              Back to {EDGE_LABELS[change.from]}
            </button>
            <button className="secondary" onClick={() => setMade(null)}>
              Close
            </button>
          </div>
        </section>
      )}
      {open && !change && (
        <section className="cf-balance-card cf-edge-compare" aria-label="Edge choices compared" onKeyDown={e => e.key === 'Escape' && setOpen(false)}>
          {cols ? (
            <>
              <ChangeTable cols={cols} />
              <p className="muted small">Walls count those the edges make and any drawn ones. Nothing changes until you pick one.</p>
              <div className="row cf-actions" ref={actions}>
                {cols
                  .filter(c => !c.now)
                  .map(c => (
                    <button key={c.key} className="secondary" onClick={() => pick(c.key as EdgeChoice)}>
                      Use {c.label}
                    </button>
                  ))}
                <button className="secondary" onClick={() => setOpen(false)}>
                  Close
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
  const rlIn = (p: Plan) => p.grading?.areas.find(a => a.id === areaId)?.rl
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
    to,
  )
  const actions = useShowActions<HTMLDivElement>(to !== null && !!cols)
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
          <div className="row cf-actions" ref={actions}>
            {cols && (
              <button className="primary" onClick={() => (setTo(null), applyColumn(cols[1], `Level changed to RL ${(rlIn(cols[1].plan) ?? to).toFixed(2)}.`))}>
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
