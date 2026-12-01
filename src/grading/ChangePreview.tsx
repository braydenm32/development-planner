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
import { changeMade, changeRows, compareEdges, previewChange, type ChangeColumn } from './previewFigures'
import { useCountFails } from './countFails'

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

/** Works the columns out a moment after the card opens (so it draws at once), again whenever the plan changes. */
function useColumns(open: boolean, plan: Plan, work: () => ChangeColumn[]): ChangeColumn[] | null {
  const [cols, setCols] = useState<{ plan: Plan; cols: ChangeColumn[] } | null>(null)
  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => setCols({ plan, cols: work() }), 30)
    return () => clearTimeout(t)
    // The columns follow the plan; `work` is made fresh each render from the same inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, plan])
  return open && cols?.plan === plan ? cols.cols : null
}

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

/** An edge choice just made from the list: the choice and plan before it, and the plan it made. */
export interface EdgeChange {
  from: EdgeChoice
  to: EdgeChoice
  before: Plan
  after: Plan
}

/**
 * A levelled thing's edge choice. Picking one from the list sets it at once, as one undo step, with
 * a toast to undo it; then what it changed shows before and after, with a button back to the choice
 * it had. The list only ever shows the choice that's saved. "Compare the choices" sets the three
 * side by side, where "Use" makes the change.
 */
export function EdgeChooser({ g, id, label = 'Edges', walls }: { g: Ground; id: string; label?: string; walls?: string | null }) {
  const now = edgeOf(g.plan, id)
  const [open, setOpen] = useState(false)
  const [made, setMade] = useState<EdgeChange | null>(null)
  const costs = useCosts(s => s.data)
  const fails = useCountFails(g.plan, g.survey, g.terrain, g.earth)
  // "What this changed" stays only while the plan is the one the change made: another edit (or Undo) closes it.
  const change = made && made.after === g.plan ? made : null
  const cols = useColumns(open, g.plan, () => compareEdges(g.plan, id, now, g.survey, g.terrain, g.earth, costs, fails))
  const changeCols = useColumns(!!change, g.plan, () =>
    change ? changeMade(change.before, change.after, { before: `Before (${EDGE_LABELS[change.from]})`, after: `Now (${EDGE_LABELS[change.to]})` }, g.survey, g.terrain, g.earth, costs, fails) : [],
  )
  const options = EDGE_CHOICES.some(c => c.id === now) ? EDGE_CHOICES : [...EDGE_CHOICES, { id: now, label: EDGE_LABELS[now] }]
  const pick = (c: EdgeChoice) => {
    setOpen(false)
    setMade(chooseEdge(id, c))
  }
  const back = (c: EdgeChange) => {
    setMade(null)
    edgeBack(id, c)
  }
  return (
    <div className="edge-choice">
      <Select<EdgeChoice> label={label} value={now} options={options} onChange={pick} />
      <p className="muted small">
        {EDGE_WHY[now]}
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
              <div className="row">
                {cols
                  .filter(c => !c.now)
                  .map(c => (
                    <button key={c.key} className="secondary" onClick={() => (setOpen(false), applyColumn(c, `Edges set to ${c.label}.`))}>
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

/** Set a thing's edge choice as one undo step, with Undo in the toast; the plan it made. */
function setEdge(plan: Plan, id: string, choice: EdgeChoice, text: string): Plan | null {
  usePlan.getState().commit(() => withEdge(plan, id, choice))
  const after = usePlan.getState().plan
  showToast({
    text,
    undo: () => {
      if (usePlan.getState().plan === after) usePlan.getState().undo()
    },
  })
  return after
}

/** The edge choice picked from the list, set at once (one undo step, a toast to undo it); null when it's the one it has. */
export function chooseEdge(id: string, choice: EdgeChoice): EdgeChange | null {
  const before = usePlan.getState().plan
  if (!before) return null
  const from = edgeOf(before, id)
  if (choice === from) return null
  const after = setEdge(before, id, choice, `Edges set to ${EDGE_LABELS[choice]}.`)
  return after ? { from, to: choice, before, after } : null
}

/** "Back to …": straight back when nothing else has changed since; else the choice alone goes back, as a step of its own. */
export function edgeBack(id: string, change: EdgeChange) {
  const st = usePlan.getState()
  if (st.plan === change.after) st.undo()
  else if (st.plan && edgeOf(st.plan, id) === change.to) setEdge(st.plan, id, change.from, `Edges back to ${EDGE_LABELS[change.from]}.`)
}

/** A painted area's level: a new one is shown before and after, and set with "Change the level". */
export function PaintedLevel({ g, areaId }: { g: Ground; areaId: string }) {
  const area = g.plan.grading?.areas.find(a => a.id === areaId)
  const [to, setTo] = useState<number | null>(null)
  const costs = useCosts(s => s.data)
  const fails = useCountFails(g.plan, g.survey, g.terrain, g.earth)
  const next = (rl: number): Plan =>
    g.plan.grading ? { ...g.plan, grading: { ...g.plan.grading, areas: g.plan.grading.areas.map(a => (a.id === areaId ? { ...a, rl } : a)) } } : g.plan
  const cols = useColumns(to !== null, g.plan, () => previewChange(g.plan, next(to!), g.survey, g.terrain, g.earth, costs, fails))
  if (!area) return null
  return (
    <>
      <Num
        label={area.mode === 'cut' ? 'Cut down to' : 'Fill up to'}
        unit="RL"
        value={to ?? area.rl}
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
