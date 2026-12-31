/**
 * Design › Ground › Retaining walls. A retaining wall that is selected, or just drawn with the Retaining wall tool,
 * shows its own panel (RetainingWallPanel) in the plan's one inspector, on the right. Here, every wall is in one list, tallest first: the drawn ones and the ones suggested (or
 * implied by the earthworks), dashed with Add (and Dismiss), named by where they are as Checks
 * name them (a row lights its wall on the plan; on a phone a tap zooms to it). Then a way to add a
 * wall by typing, Draw a wall (while the tool is drawing, its options take the button's place),
 * and at the foot when to suggest one.
 */

import { RETAINING_FREEBOARD } from '../../plan/retaining'
import { useEffect, useMemo, useRef, useState } from 'react'
import { DemFlag } from '../../map/DemNotes'
import { EarthworksSummary } from '../../grading/EarthworksSummary'
import { addSuggestion, dismissWall, slopeOpenEdge } from '../../grading/actions'
import { AddAllWalls } from '../../grading/AddAllWalls'
import { impliedWalls } from '../../grading/implied'
import { WORKS_CLEARANCE } from '../../grading/suggest'
import { undismissAll } from '../../grading/walls'
import { useBoundaryLeft, useSuggestionNumbers, useSuggestions } from '../../grading/words'
import { FragmentRow, RetainingToolOptions } from '../../components/PlanSections'
import { retainedText, useRetainingWalls } from '../../components/planNumbers'
import { Num, Select } from '../../components/fields'
import { levelLabel } from '../../components/retainingWords'
import { ENGINEER_TEXT, needsEngineer } from '../../checks/engineer'
import { useChecks } from '../../checks/useChecks'
import { focusLost } from '../../a11y/rowFocus'
import { OfferSettings } from '../../flow/OfferSettings'
import { usePhone } from '../../phone/device'
import { levelById, sortedLevels } from '../../plan/model'
import { besideLevel } from '../../plan/retaining'
import { removeCopy } from '../../plan/retainJoin'
import { retainingNames } from '../../plan/wallNames'
import { showToast } from '../../safety/store'
import { useSettledPlan } from '../../plan/settled'
import { usePlan } from '../../plan/store'
import { hoverWall, takeLastOpened, zoomToWall } from '../../plan/wallFocus'
import { TYPED_DIRECTIONS, typedEnd, typedStarts, wallCounts, wallRows, type WallRow } from '../../plan/wallList'
import { newRetainingWall, placeRetainingWall, useRetaining } from '../../plan/retainingSession'
import { pickTool, selectOnPlan, useLoaded, type Loaded } from '../useSite'
import { Waiting } from './Waiting'
import { useFoldFocus } from '../../nav/foldFocus'

/** Where When to suggest a wall is, for a link to it (TAB_FOLDS in src/nav/menu.ts). */
const SUGGEST_FOLD = 'when-to-suggest'

export function RetainingWallsTab() {
  const d = useLoaded()
  if (!d) return <Waiting />
  // A wall picked opens its card in the plan's one inspector, on the right (R3, TI-14); the list stays here.
  return (
    <>
      <EarthworksSummary d={d} />
      <Walls d={d} />
    </>
  )
}

/** The button that picks the Retaining wall tool, or the tool's options while it's drawing. */
function Draw() {
  const drawing = usePlan(s => s.tool) === 'retaining'
  if (drawing) return <RetainingToolOptions />
  return (
    <div className="row">
      <button className="secondary" onClick={() => pickTool('retaining')} aria-keyshortcuts="T">
        Draw a retaining wall <kbd aria-hidden="true">T</kbd>
      </button>
    </div>
  )
}

function Walls({ d }: { d: Loaded }) {
  // The list is of the plan its heights were worked out for: a wall just drawn joins it with its height.
  const plan = useSettledPlan(d.plan)
  const drawn = useRetainingWalls(d.plan, d.survey, d.terrain, d.earth)
  // Where the boundary check still fails with nothing left to suggest, the list says what would fix it.
  const close = useChecks(d.plan, d.survey, d.terrain, d.earth).measures.earth?.closestWorks ?? null
  const suggested = useSuggestions(d.plan, d.survey, d.earth, close !== null && close <= WORKS_CLEARANCE)
  const left = useBoundaryLeft(d.plan, d.survey, d.earth)
  const implied = useMemo(() => impliedWalls(d.survey, d.earth), [d.survey, d.earth])
  const numbers = useSuggestionNumbers(d.plan, d.survey, d.earth)
  const rows = useMemo(() => wallRows(plan, d.survey, drawn, suggested, implied), [plan, d.survey, drawn, suggested, implied])
  const phone = usePhone()
  const list = useRef<HTMLUListElement>(null)
  const head = useRef<HTMLHeadingElement>(null)
  // Back from a wall's panel (Done, Delete) or from another tab, keyboard focus lands on the list:
  // the row of the wall it came from, or the list's heading, never the page (AP-08).
  useEffect(() => {
    const back = takeLastOpened()
    if (!back || !focusLost()) return
    const row = list.current?.querySelector<HTMLElement>(`[data-wall="${CSS.escape(back)}"]`)
    ;(row ?? head.current)?.focus()
  }, [])
  const names = useMemo(() => retainingNames(d.plan, d.survey), [d.plan, d.survey])
  // A wall picked (on the plan, or by Go to fix from Checks): its row comes into view.
  const picked = usePlan(s => (s.selection?.type === 'wall' ? s.selection.id : null))
  useEffect(() => {
    if (!picked) return
    const row = [...(list.current?.querySelectorAll<HTMLElement>('[data-walls]') ?? [])].find(el => el.dataset.walls?.split(' ').includes(picked))
    row?.scrollIntoView?.({ block: 'nearest' })
  }, [picked])
  const counts = wallCounts(rows, needsEngineer)
  const tall = counts.drawn.tall + counts.suggested.tall + counts.implied.tall
  const split = d.plan.levels.length > 1
  const dismissed = d.plan.grading?.dismissed?.length ?? 0
  const natural = d.earth?.prep.natural ?? null
  const m = (v: number) => `${v.toFixed(1)} m`
  const of = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
  // The room card's "When to suggest a wall" link lands here (GROUND-15): it is always open, so it only scrolls and flashes.
  const suggestRef = useFoldFocus<HTMLElement>(SUGGEST_FOLD, () => {})
  return (
    <>
      <h3 ref={head} tabIndex={-1}>
        Walls
      </h3>
      {left && <p className="notice small">{left}</p>}
      {rows.length ? (
        <>
          {/* Drawn, suggested and implied side by side, each saying what it counts (FL-08). */}
          <dl className="stats">
            <FragmentRow label={of(counts.drawn.n, 'wall drawn', 'walls drawn')} value={m(counts.drawn.length)} />
            {counts.suggested.n > 0 && <FragmentRow label={of(counts.suggested.n, 'wall suggested', 'walls suggested')} value={m(counts.suggested.length)} />}
            {counts.implied.n > 0 && <FragmentRow label={of(counts.implied.n, 'wall the earthworks need', 'walls the earthworks need')} value={m(counts.implied.length)} />}
            {counts.open.n > 0 && <FragmentRow label={of(counts.open.n, 'open edge flagged', 'open edges flagged')} value={m(counts.open.length)} />}
            {drawn.length > 0 && <FragmentRow label="Drawn walls hold back up to" value={retainedText(Math.max(...drawn.map(w => w.maxHeight)))} />}
            {drawn.length > 0 && <FragmentRow label="Drawn walls’ face, ground to ground" value={`${drawn.reduce((t, w) => t + w.faceArea, 0).toFixed(1)} m²`} strong />}
          </dl>
          <DemFlag what="these heights" />
          {/* The banner above says it once (GROUND-6); this says which rows its ⚠ marks, without a second alarm. */}
          {tall > 0 && (
            <p className="muted small rw-eng-key">
              <span aria-hidden="true">⚠ </span>
              {tall === 1 ? 'marks the one wall that holds' : `marks the ${tall} walls that hold`} back over {ENGINEER_TEXT}
              {tall > counts.drawn.tall ? ` (${[counts.drawn.tall ? `${counts.drawn.tall} drawn` : '', counts.suggested.tall ? `${counts.suggested.tall} suggested` : '', counts.implied.tall ? `${counts.implied.tall} the earthworks need` : ''].filter(Boolean).join(', ')})` : ''}:{' '}
              {tall === 1 ? 'it needs' : 'they need'} a professional engineer’s certificate.
            </p>
          )}
          <AddAllWalls list={rows.flatMap(r => (r.kind === 'drawn' || r.suggestion.edge === 'open' ? [] : [r.suggestion]))} survey={d.survey} />
          <ul className="pick-list rw-list" ref={list} onPointerLeave={() => hoverWall(null)}>
            {rows.map(r => (r.kind === 'drawn' ? <DrawnRow key={r.id} r={r} d={d} split={split} phone={phone} names={names} /> : <SuggestedRow key={r.id} r={r} n={numbers.get(r.suggestion.key)} d={d} natural={natural} />))}
          </ul>
          <p className="muted small">
            Tallest first; each height is the earth it holds back, and its exposed face stands about {Math.round(RETAINING_FREEBOARD * 1000)} mm more, with its posts or footing below the low ground. Pick a drawn wall to set which side it holds back and how high{phone ? '; the plan zooms to it' : ''}. Suggested walls are dashed on the plan: Add draws one, Add all draws every one, and Undo takes them back.
          </p>
        </>
      ) : (
        <p className="muted">No retaining walls yet. Draw one where the earth slopes (batters) run too far: it’s kept as soon as it’s drawn, and its panel asks which side it holds back and how high. It carries on round corners.</p>
      )}
      {dismissed > 0 && (
        <button className="link" onClick={() => usePlan.getState().commit(undismissAll)}>
          Show {dismissed} dismissed suggestion{dismissed > 1 ? 's' : ''} again
        </button>
      )}
      <AddByTyping d={d} />
      <Draw />
      <section className="rw-suggest-settings" aria-labelledby="rw-suggest-head" id={SUGGEST_FOLD} ref={suggestRef}>
        <h4 id="rw-suggest-head">When to suggest a wall</h4>
        <OfferSettings />
      </section>
    </>
  )
}

function DrawnRow({ r, d, split, phone, names }: { r: Extract<WallRow, { kind: 'drawn' }>; d: Loaded; split: boolean; phone: boolean; names: Map<string, string> }) {
  const eng = needsEngineer(r.height)
  const wall = r.profile.wall
  // The part of the house it's beside, when it's near one: not the level it happened to be drawn on.
  const beside = split ? besideLevel(d.plan, wall) : null
  const level = beside?.near ? levelById(d.plan, beside.level)?.name : undefined
  const picked = usePlan(s => s.selection?.type === 'wall' && r.ids.includes(s.selection.id))
  return (
    <li className={picked ? 'on' : undefined}>
      <button
        data-wall={r.id}
        data-walls={r.ids.join(' ')}
        aria-current={picked || undefined}
        onPointerEnter={() => hoverWall(r.id)}
        onFocus={() => hoverWall(r.id)}
        onBlur={() => hoverWall(null)}
        onClick={() => {
          hoverWall(null)
          selectOnPlan(wall.level, { type: 'wall', id: r.id })
          if (phone) zoomToWall(wall)
        }}
      >
        <span className="rw-row-name">
          {r.name}
          <span className="muted">
            {level ? ` · ${levelLabel(level)}` : ''} · {r.length.toFixed(1)} m{r.corners ? ` round ${r.corners === 1 ? 'a corner' : `${r.corners} corners`}` : ''}
          </span>
        </span>
        <span className={eng ? 'warn-text' : 'muted'} title={`Holds back up to ${retainedText(r.height)}${eng ? `: an engineer is needed over ${ENGINEER_TEXT}` : ''}`}>
          {r.height.toFixed(2)} m{eng && <span aria-hidden="true"> ⚠</span>}
          {eng && <span className="sr-only">, needs an engineer</span>}
        </span>
      </button>
      {r.copy && (
        <p className="small warn-text rw-copy">
          Drawn twice: it lies along {names.get(r.copy.of) ?? 'another wall'}, and both are counted in the estimate.{' '}
          <button type="button" className="link" onClick={() => removeCopyNow(r.copy!.id)}>
            Remove the copy
          </button>
        </p>
      )}
    </li>
  )
}

/** Take a wall drawn twice off the plan (one undo step), and say so. */
function removeCopyNow(id: string) {
  const st = usePlan.getState()
  st.commit(p => removeCopy(p, id))
  const after = usePlan.getState().plan
  showToast({
    text: 'Removed the copy. Undo brings it back.',
    undo: () => {
      if (usePlan.getState().plan === after) usePlan.getState().undo()
    },
  })
}

/** A suggested wall (or one the earthworks imply) in the list: dashed, with what Add makes, Add and Dismiss. */
function SuggestedRow({ r, n, d, natural }: { r: Extract<WallRow, { kind: 'suggested' | 'implied' }>; n: number | undefined; d: Loaded; natural: Loaded['terrain']['grid'] | null }) {
  const s = r.suggestion
  const eng = needsEngineer(r.height)
  // Its pieces round a corner said as lengths, not "returns" (NU-08), as Add's note says them.
  const returns = r.returns.length ? `${r.returns.map(x => ` + ${x.toFixed(1)} m`).join('')} round the corner${r.returns.length > 1 ? 's' : ''}` : ''
  const open = s.edge === 'open'
  const tag = r.kind === 'implied' ? (s.step ? 'Step between floor levels' : open ? 'Open edge' : 'Needed by the earthworks') : 'Suggested'
  return (
    <li className={`rw-suggested ${r.kind}`}>
      <div className="rw-suggested-body" onPointerEnter={() => hoverWall(null)}>
        <span className="rw-row-name">
          <span className="rw-kind-tag">
            {/* The number its tag has on the plan. */}
            {n !== undefined && `${n} · `}
            {tag}
          </span> {r.name}
          <span className="muted">
            {' '}
            · {r.length.toFixed(1)} m{returns}
          </span>
        </span>
        <span className={eng ? 'warn-text' : 'muted'}>
          {r.height.toFixed(2)} m{eng && <span aria-hidden="true"> ⚠</span>}
          {eng && <span className="sr-only">, needs an engineer</span>}
        </span>
      </div>
      <p className="muted small">{s.why}.</p>
      <div className="actions">
        <button
          type="button"
          className="secondary"
          aria-label={`Add ${r.name}, ${r.length.toFixed(1)} m${returns}, holding back about ${r.height.toFixed(2)} m`}
          onClick={() => addSuggestion(s, d.survey, natural)}
        >
          Add wall
        </button>
        {open && (
          <button type="button" className="secondary" onClick={() => slopeOpenEdge(s)}>
            Slope it
          </button>
        )}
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
              <p className="muted small explain">Its panel then asks which side the earth is on and how high it is. To start out from the house, add it, then set its gap to the house in its panel.</p>
            </>
          ) : (
            <p className="muted small explain">Draw the house first: a typed wall starts at one of its corners, or at the end of another retaining wall.</p>
          )}
        </div>
      )}
    </>
  )
}
