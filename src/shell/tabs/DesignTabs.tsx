// Design › Floors, Rooms & areas, Roofs and Furniture, from the plan's sections (src/components/PlanSections.tsx).

import { FurnitureOnPlan, WallsDoorsBody } from '../../a11y/PlanLists'
import { FurniturePicker } from '../../components/FurniturePanel'
import { AreasBody, LevelsBody } from '../../components/LevelsPanel'
import { useDeferredValue, useMemo } from 'react'
import { FragmentRow, RoofOptions } from '../../components/PlanSections'
import { buildingHeight } from '../../plan/keyNumbers'
import { type Plan } from '../../plan/model'
import { fallText, roofGeometry } from '../../plan/roof'
import { roofTheHouse } from '../../plan/roofHouse'
import { coveredRoofWords, roofCoveredBy, roofName } from '../../plan/roofline'
import { usePlan } from '../../plan/store'
import { pickTool, planShowing, selectOnPlan, showPlan, useLoaded } from '../useSite'
import { Waiting } from './Waiting'
import { forTouch } from '../../phone/words'

export function FloorsTab() {
  const d = useLoaded()
  return d ? <LevelsBody plan={d.plan} survey={d.survey} terrain={d.terrain} beforePick={() => planShowing() || showPlan()} /> : <Waiting />
}

export function RoomsTab() {
  const d = useLoaded()
  return d ? <AreasBody plan={d.plan} /> : <Waiting />
}

/** Walls, doors and windows, and stairs as lists, with ways to add by typing (src/a11y/PlanLists.tsx). */
export function WallsTab() {
  const d = useLoaded()
  return d ? <WallsDoorsBody plan={d.plan} /> : <Waiting />
}

const ROOF_NAMES = { hip: 'Hip roof', gable: 'Gable roof', skillion: 'Skillion roof', flat: 'Flat roof', dutch: 'Dutch gable roof' }

function RoofList({ plan }: { plan: Plan }) {
  const selection = usePlan(s => s.selection)
  if (!plan.roofs.length) return <NoRoofs plan={plan} />
  return (
    <>
    <ul className="pick-list">
      {plan.roofs.map(r => {
        const g = roofGeometry(r)
        const on = selection?.type === 'roof' && selection.id === r.id
        // A storey built over all of it: flagged here, and left out of the estimate.
        const over = roofCoveredBy(plan, r)
        return (
          <li key={r.id}>
            <button className={on ? 'on' : ''} aria-pressed={on} title={over ? coveredRoofWords(over) : undefined} onClick={() => selectOnPlan(r.level, { type: 'roof', id: r.id })}>
              <span>
                {roofName(plan, r)} <span className="muted">· {ROOF_NAMES[r.type]}</span>
                {over && <span className="notice"> · under {over.name}: not counted</span>}
              </span>
              <span className="muted">{g.error ? 'won’t build' : r.type === 'flat' ? `${r.fall ? `fall ${fallText(r.fall)} · ` : ''}${g.area.toFixed(1)}\u00a0m²` : `${r.pitch.toFixed(1)}° · ${g.area.toFixed(1)}\u00a0m²`}</span>
            </button>
          </li>
        )
      })}
    </ul>
    <RoofAgain plan={plan} />
    </>
  )
}

/**
 * Roofs on the plan, and Roof one building would now make others (a level added, walls moved, an
 * upper floor drawn): one button makes them again, replacing the roofs it made and keeping those drawn by hand.
 */
function RoofAgain({ plan }: { plan: Plan }) {
  const d = usePlan(s => s.roofDefaults)
  // Worked out when the plan settles, so a drag elsewhere doesn't wait on it.
  const later = useDeferredValue(plan)
  const again = useMemo(() => (later.rooms.length ? roofTheHouse(later, d) : later), [later, d])
  if (again === later || later !== plan) return null
  return (
    <>
      <div className="row">
        <button
          type="button"
          className="secondary"
          onClick={() => {
            usePlan.getState().commit(() => again)
            const made = again.roofs.find(r => !plan.roofs.some(b => b.id === r.id)) ?? again.roofs[0]
            if (made) selectOnPlan(made.level, { type: 'roof', id: made.id })
          }}
        >
          Roof the whole house again
        </button>
      </div>
      <p className="muted small">The roofs Roof one building made no longer match the levels and walls. This makes them again over every level, replacing the ones it made; roofs you drew are kept.</p>
    </>
  )
}

/** No roofs yet: with rooms to roof, one button roofs them all (U16); the Roof tool is for one at a time. */
function NoRoofs({ plan }: { plan: Plan }) {
  const d = usePlan(s => s.roofDefaults)
  // Counted when the plan settles, as RoofAgain does, so a drag elsewhere doesn't wait on it.
  const later = useDeferredValue(plan)
  const roofed = useMemo(() => (later.rooms.length ? roofTheHouse(later, d) : later), [later, d])
  if (roofed === later) return <p className="muted small">{forTouch('No roofs yet. Pick the Roof tool (F) and click inside the walls to roof the building.')}</p>
  const n = roofed.roofs.length
  return (
    <>
      <p className="muted small">No roofs yet.</p>
      <button
        type="button"
        className="primary"
        onClick={() => {
          // Made from the plan as it is now, so a count a beat behind never puts older walls back.
          usePlan.getState().commit(now => roofTheHouse(now, d))
          const first = usePlan.getState().plan?.roofs[0]
          if (first) selectOnPlan(first.level, { type: 'roof', id: first.id })
        }}
      >
        {n > 1 ? `Roof the whole house (${n} roofs)` : 'Roof the whole house'}
      </button>
      <p className="muted small">{forTouch(`Puts a ${ROOF_NAMES[d.type].toLowerCase()} at ${d.pitch}° over the walls, as set under New roofs. Or pick the Roof tool (F) and click inside the walls to roof one part.`)}</p>
    </>
  )
}

/** Building height, the one figure the strip, the Overview and Review › Checks give (buildingHeight). */
function BuildingHeight({ d }: { d: NonNullable<ReturnType<typeof useLoaded>> }) {
  const height = useMemo(() => buildingHeight(d.plan, d.survey, d.terrain), [d.plan, d.survey, d.terrain])
  if (height <= 0) return null
  return (
    <>
      <dl className="stats">
        <FragmentRow label="Building height" value={`${height.toFixed(2)} m`} strong />
      </dl>
      <p className="muted small explain">The highest point of the roof or walls above the natural ground under it, as Review › Checks measures it.</p>
    </>
  )
}

/**
 * The Type, Pitch and Overhang the next roof is drawn with. While a roof is picked they fold away:
 * they looked like that roof's own fields, beside its card, and changed nothing on it (LD-09).
 */
function NewRoofs({ plan }: { plan: Plan }) {
  const picked = usePlan(s => (s.selection?.type === 'roof' ? s.selection.id : null))
  const roof = picked ? plan.roofs.find(r => r.id === picked) : undefined
  if (roof)
    return (
      <p className="notice small">
        <b>
          {roofName(plan, roof)} · {ROOF_NAMES[roof.type]}
        </b>{' '}
        is picked: change its type, pitch and overhang in its card on the plan.{' '}
        <button className="link" onClick={() => usePlan.getState().select(null)}>
          Set up the next roof instead
        </button>
      </p>
    )
  return (
    <>
      <h3>New roofs</h3>
      <p className="muted small explain">What the next roof you draw starts with. To change a roof already on the plan, pick it below.</p>
      <RoofOptions />
      <div className="row">
        <button className="secondary" onClick={() => pickTool('roof')}>
          Draw a roof
        </button>
      </div>
    </>
  )
}

export function RoofsTab() {
  const d = useLoaded()
  if (!d) return <Waiting />
  return (
    <>
      <BuildingHeight d={d} />
      <NewRoofs plan={d.plan} />
      <h3>Roofs on the plan</h3>
      <RoofList plan={d.plan} />
    </>
  )
}

export function FurnitureTab() {
  const d = useLoaded()
  if (!d) return <Waiting />
  return (
    <>
      {/* Picking a piece picks the Furniture tool, ready to click on the plan. */}
      <div
        onClickCapture={e => {
          if ((e.target as HTMLElement).closest('.furniture-items button')) pickTool('furniture')
        }}
      >
        <FurniturePicker />
      </div>
      <FurnitureOnPlan plan={d.plan} />
    </>
  )
}
