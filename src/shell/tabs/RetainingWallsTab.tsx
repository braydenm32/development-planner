/**
 * Earthworks › Walls. A retaining wall that is selected, or just drawn with the Retaining wall tool,
 * shows its own panel here (RetainingWallPanel, the one the plan's inspector shows). With none
 * selected, every wall is in one list, tallest first: the drawn ones and the ones suggested (or
 * implied by the earthworks), dashed with Add (and Dismiss), named by where they are as Checks
 * name them (a row lights its wall on the plan; on a phone a tap zooms to it). Then a way to add a
 * wall by typing, Draw a wall (while the tool is drawing, its options take the button's place),
 * and at the foot when to suggest one.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { DemFlag } from '../../map/DemNotes'
import { addSuggestion, dismissWall } from '../../grading/actions'
import { impliedWalls } from '../../grading/implied'
import { ENGINEER_NOTE } from '../../grading/suggest'
import { undismissAll } from '../../grading/walls'
import { useSuggestions } from '../../grading/words'
import { RetainingToolOptions } from '../../components/PlanSections'
import { retainedText, useRetainingWalls } from '../../components/planNumbers'
import { RetainingWallPanel } from '../../components/RetainingWallPanel'
import { RetainEdges } from '../../components/RetainEdges'
import { Num, Select } from '../../components/fields'
import { levelLabel } from '../../components/retainingWords'
import { ENGINEER_TEXT, needsEngineer } from '../../checks/engineer'
import { focusLost } from '../../a11y/rowFocus'
import { OfferSettings } from '../../flow/OfferSettings'
import { usePhone } from '../../phone/device'
import { isRetaining, levelById, padLevelOf, sortedLevels } from '../../plan/model'
import { usePlan } from '../../plan/store'
import { hoverWall, zoomToWall } from '../../plan/wallFocus'
import { TYPED_DIRECTIONS, typedEnd, typedStarts, wallCounts, wallRows, type WallRow } from '../../plan/wallList'
import { newRetainingWall, placeRetainingWall, useRetaining } from '../../plan/retainingSession'
import { pickTool, selectOnPlan, useLoaded, type Loaded } from '../useSite'
import { Waiting } from './Waiting'

/** The last wall opened from the list: when its panel closes, keyboard focus goes back to its row (AP-08). */
let lastOpened: string | null = null

export function RetainingWallsTab() {
  const d = useLoaded()
  const selection = usePlan(s => s.selection)
  if (!d) return <Waiting />
  const wall = selection?.type === 'wall' ? d.plan.walls.find(w => w.id === selection.id && isRetaining(w)) : undefined
  if (wall) return <RetainingWallPanel wall={wall} plan={d.plan} survey={d.survey} terrain={d.terrain} earth={d.earth} />
  return <Walls d={d} />
}

/** The button that picks the Retaining wall tool, or the tool's options while it's drawing. */
function Draw() {
  const drawing = usePlan(s => s.tool) === 'retaining'
  if (drawing) return <RetainingToolOptions />
  return (
    <div className="row">
      <button className="secondary" onClick={() => pickTool('retaining')}>
        Draw a retaining wall <kbd>T</kbd>
      </button>
    </div>
  )
}

function Walls({ d }: { d: Loaded }) {
  const drawn = useRetainingWalls(d.plan, d.survey, d.terrain, d.earth)
  const suggested = useSuggestions(d.plan, d.survey, d.earth)
  const implied = useMemo(() => impliedWalls(d.survey, d.earth), [d.survey, d.earth])
  const rows = useMemo(() => wallRows(d.plan, d.survey, drawn, suggested, implied), [d.plan, d.survey, drawn, suggested, implied])
  const phone = usePhone()
  const list = useRef<HTMLUListElement>(null)
  const head = useRef<HTMLHeadingElement>(null)
  // Back from a wall's panel (Done, Delete) or from another tab, keyboard focus lands on the list:
  // the row of the wall it came from, or the list's heading, never the page (AP-08).
  useEffect(() => {
    if (!focusLost()) return
    const row = lastOpened ? list.current?.querySelector<HTMLElement>(`[data-wall="${CSS.escape(lastOpened)}"]`) : null
    ;(row ?? head.current)?.focus()
  }, [])
  const counts = wallCounts(rows, needsEngineer)
  const tall = counts.drawn.tall + counts.suggested.tall + counts.implied.tall
  const split = d.plan.levels.length > 1
  const dismissed = d.plan.grading?.dismissed?.length ?? 0
  const natural = d.earth?.prep.natural ?? null
  const m = (v: number) => `${v.toFixed(1)} m`
  const of = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
  return (
    <>
      <h3 ref={head} tabIndex={-1}>
        Walls
      </h3>
      {rows.length ? (
        <>
          {/* Drawn, suggested and implied side by side, each saying what it counts (FL-08). */}
          <dl className="stats">
            <div>
              <dt>{of(counts.drawn.n, 'wall drawn', 'walls drawn')}</dt>
              <dd>{m(counts.drawn.length)}</dd>
            </div>
            {counts.suggested.n > 0 && (
              <div>
                <dt>{of(counts.suggested.n, 'wall suggested', 'walls suggested')}</dt>
                <dd>{m(counts.suggested.length)}</dd>
              </div>
            )}
            {counts.implied.n > 0 && (
              <div>
                <dt>{of(counts.implied.n, 'wall the earthworks need', 'walls the earthworks need')}</dt>
                <dd>{m(counts.implied.length)}</dd>
              </div>
            )}
            {drawn.length > 0 && (
              <>
                <div>
                  <dt>Drawn walls hold back up to</dt>
                  <dd>{retainedText(Math.max(...drawn.map(w => w.maxHeight)))}</dd>
                </div>
                <div>
                  <dt>Drawn walls’ face, ground to ground</dt>
                  <dd>
                    <strong>{drawn.reduce((t, w) => t + w.faceArea, 0).toFixed(1)} m²</strong>
                  </dd>
                </div>
              </>
            )}
          </dl>
          <DemFlag what="these heights" />
          {tall > 0 && (
            <p className="notice small">
              {tall === 1 ? 'One wall in the list holds' : `${tall} walls in the list hold`} back over {ENGINEER_TEXT}
              {tall > counts.drawn.tall ? ` (${[counts.drawn.tall ? `${counts.drawn.tall} drawn` : '', counts.suggested.tall ? `${counts.suggested.tall} suggested` : '', counts.implied.tall ? `${counts.implied.tall} the earthworks need` : ''].filter(Boolean).join(', ')})` : ''}:{' '}
              {tall === 1 ? 'it needs' : 'they need'} a professional engineer’s certificate.
            </p>
          )}
          <ul className="pick-list rw-list" ref={list} onPointerLeave={() => hoverWall(null)}>
            {rows.map(r => (r.kind === 'drawn' ? <DrawnRow key={r.id} r={r} d={d} split={split} phone={phone} /> : <SuggestedRow key={r.id} r={r} d={d} natural={natural} />))}
          </ul>
          <p className="muted small">
            Tallest first. Pick a drawn wall to set which side it holds back and how high{phone ? '; the plan zooms to it' : ''}. Suggested walls are dashed on the plan: Add draws one, and Undo takes it back.
          </p>
        </>
      ) : (
        <p className="muted">No retaining walls yet. Draw one where the batters run too far: it’s kept as soon as it’s drawn, and its panel asks which side it holds back and how high. It carries on round corners.</p>
      )}
      {dismissed > 0 && (
        <button className="link" onClick={() => usePlan.getState().commit(undismissAll)}>
          Show {dismissed} dismissed suggestion{dismissed > 1 ? 's' : ''} again
        </button>
      )}
      <RetainEdges plan={d.plan} what="house" />
      <AddByTyping d={d} />
      <Draw />
      <section className="rw-suggest-settings" aria-labelledby="rw-suggest-head">
        <h4 id="rw-suggest-head">When to suggest a wall</h4>
        <OfferSettings />
      </section>
    </>
  )
}

function DrawnRow({ r, d, split, phone }: { r: Extract<WallRow, { kind: 'drawn' }>; d: Loaded; split: boolean; phone: boolean }) {
  const eng = needsEngineer(r.height)
  const wall = r.profile.wall
  const level = split ? levelById(d.plan, padLevelOf(d.plan, wall))?.name : undefined
  return (
    <li>
      <button
        data-wall={r.id}
        onPointerEnter={() => hoverWall(r.id)}
        onFocus={() => hoverWall(r.id)}
        onBlur={() => hoverWall(null)}
        onClick={() => {
          hoverWall(null)
          lastOpened = r.id
          selectOnPlan(wall.level, { type: 'wall', id: r.id })
          if (phone) zoomToWall(wall)
        }}
      >
        <span className="rw-row-name">
          {r.name}
          <span className="muted">
            {level ? ` · ${levelLabel(level)}` : ''} · {r.length.toFixed(1)} m
          </span>
        </span>
        <span className={eng ? 'warn-text' : 'muted'} title={`Holds back up to ${retainedText(r.height)}${eng ? `: an engineer is needed over ${ENGINEER_TEXT}` : ''}`}>
          {r.height.toFixed(2)} m{eng ? ' ⚠' : ''}
        </span>
      </button>
    </li>
  )
}

/** A suggested wall (or one the earthworks imply) in the list: dashed, with what Add makes, Add and Dismiss. */
function SuggestedRow({ r, d, natural }: { r: Extract<WallRow, { kind: 'suggested' | 'implied' }>; d: Loaded; natural: Loaded['terrain']['grid'] | null }) {
  const s = r.suggestion
  const eng = needsEngineer(r.height)
  const returns = r.returns.length ? (r.returns.length === 1 ? ` plus a ${r.returns[0].toFixed(1)} m return` : ` plus returns of ${r.returns.map(x => `${x.toFixed(1)} m`).join(', ')}`) : ''
  const tag = r.kind === 'implied' ? (s.step ? 'Step between floor levels' : 'Needed by the earthworks') : 'Suggested'
  return (
    <li className={`rw-suggested ${r.kind}`}>
      <div className="rw-suggested-body" onPointerEnter={() => hoverWall(null)}>
        <span className="rw-row-name">
          <span className="rw-kind-tag">{tag}</span> {r.name}
          <span className="muted">
            {' '}
            · {r.length.toFixed(1)} m{returns}
          </span>
        </span>
        <span className={eng ? 'warn-text' : 'muted'}>
          {r.height.toFixed(2)} m{eng ? ' ⚠' : ''}
        </span>
      </div>
      <p className="muted small">{s.why}.</p>
      {eng && <p className="small eng">{ENGINEER_NOTE}</p>}
      <div className="actions">
        <button
          type="button"
          className="secondary"
          aria-label={`Add ${r.name}, ${r.length.toFixed(1)} m${returns}, holding back about ${r.height.toFixed(2)} m`}
          onClick={() => addSuggestion(s, d.survey, natural)}
        >
          Add wall
        </button>
        {r.kind === 'suggested' && (
          <button type="button" className="link" onClick={() => dismissWall(s, d.survey.origin)}>
            Dismiss
          </button>
        )}
      </div>
    </li>
  )
}

/**
 * Add a retaining wall by typing (AP-02): where it starts (a corner of the house, or the end of a
 * wall), how long it is and which way it runs. It's drawn as the tool draws one, kept, and its
 * panel opens to set its earth side and height, all from the keyboard.
 */
function AddByTyping({ d }: { d: Loaded }) {
  const [open, setOpen] = useState(false)
  const level = sortedLevels(d.plan)[0]?.id ?? 'level_ground'
  const starts = useMemo(() => typedStarts(d.plan, d.survey, level), [d.plan, d.survey, level])
  const [from, setFrom] = useState<string>('')
  const [length, setLength] = useState(5)
  const [deg, setDeg] = useState(0)
  const form = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (open) form.current?.querySelector<HTMLElement>('select, input')?.focus()
  }, [open])
  const start = starts.find(s => s.id === from) ?? starts[0]
  const add = () => {
    if (!start) return
    const b = typedEnd(d.plan, d.survey, start.at, length, deg)
    const w = newRetainingWall(d.plan, level, start.at, b, useRetaining.getState().thickness, d.survey.origin, d.terrain.grid)
    // Selected with its panel open: the panel's heading takes focus from there.
    placeRetainingWall(w)
    setOpen(false)
  }
  return (
    <>
      <div className="row">
        <button type="button" className="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
          Add a retaining wall by typing…
        </button>
      </div>
      {open && (
        <div className="tool-options add-by-typing" role="group" aria-label="Add a retaining wall by typing" ref={form}>
          {starts.length ? (
            <>
              <Select label="Starts at" value={start?.id ?? ''} options={starts.map(s => ({ id: s.id, label: s.label }))} onChange={setFrom} />
              <Num label="Length" unit="mm" value={length} min={0.1} max={200} onCommit={setLength} />
              <Select label="Runs" value={deg} options={TYPED_DIRECTIONS} onChange={setDeg} />
              <div className="row">
                <button type="button" className="primary" onClick={add}>
                  Add wall
                </button>
                <button type="button" className="link" onClick={() => setOpen(false)}>
                  Cancel
                </button>
              </div>
              <p className="muted small">Its panel then asks which side the earth is on and how high it is. To start out from the house, add it, then set its gap to the house in its panel.</p>
            </>
          ) : (
            <p className="muted small">Draw the house first: a typed wall starts at one of its corners, or at the end of another retaining wall.</p>
          )}
        </div>
      )}
    </>
  )
}
