import { useMemo } from 'react'
import { isRetaining, levelById, padLevelOf, wallLength, type Plan, type Wall } from '../plan/model'
import { presetThickness } from '../plan/ops'
import { runsById } from '../plan/retainJoin'
import { leaveNewRetaining, useRetaining } from '../plan/retainingSession'
import { usePlan } from '../plan/store'
import { wallsPlaced } from '../flow/store'
import { hasHouseOnTop, putHouseOnTop, retainingUnder, seatedShare, takeHouseOffTop, wallsOnTop } from '../plan/wallOnRetaining'

/** What the tick does, in a line under it. */
const HOUSE_ON_TOP_NOTE =
  'The house’s outside wall stands on this wall, as one blockwork wall. The ground stops at it: no slope or fill past it. Where the floor is below its top, it’s the house’s own lower wall, holding back the earth.'

/** The thickness a house wall put on top gets: the Wall tool's, when it's set to outside walls, else the usual outside wall. */
function onTopThickness(): number {
  const s = usePlan.getState().wallStyle
  return s.kind === 'external' ? s.thickness : presetThickness('external')
}

/**
 * On a retaining wall's card: "House wall on top". Ticked, an outside wall of the house goes along
 * the wall's line, on the level of the house it's beside (src/plan/wallOnRetaining.ts); unticked,
 * the house walls standing on it go. A wall drawn in pieces that turn corners offers the same for
 * every piece, so a ring of them closes into a room.
 */
/** What the tick does, in a sentence or two: the card keeps it in its Notes fold. */
export function houseOnTopNote(plan: Plan, w: Wall): string {
  const on = hasHouseOnTop(plan, w.id)
  const partly = !on && wallsOnTop(plan, w.id).length > 0
  const level = levelById(plan, padLevelOf(plan, w))?.name
  return on || partly
    ? `${partly ? 'A house wall stands on part of it. ' : ''}${HOUSE_ON_TOP_NOTE}`
    : `House wall on top: tick to build the house’s outside wall on it${level && plan.levels.length > 1 ? ` (on ${level})` : ''}. ${HOUSE_ON_TOP_NOTE.split('. ').slice(1).join('. ')}`
}

export function HouseOnTop({ wall: w, plan }: { wall: Wall; plan: Plan }) {
  const on = hasHouseOnTop(plan, w.id)
  // Pieces whose earth sides were worked out from a house wall already on them still belong to the
  // wall they were drawn as, though they no longer all hold back the same side.
  const run = useMemo(() => {
    const walls = plan.walls.map(x => (x.retain?.sideBy === 'house' ? { ...x, retain: undefined } : x))
    return (runsById({ walls }).get(w.id) ?? [w.id]).filter(id => plan.walls.some(x => x.id === id && isRetaining(x)))
  }, [plan, w.id])
  const allOn = run.every(id => hasHouseOnTop(plan, id))
  const set = (ids: string[], put: boolean) => {
    const before = usePlan.getState().plan
    usePlan.getState().commit(p => (put ? putHouseOnTop(p, ids, onTopThickness()) : takeHouseOffTop(p, ids)))
    // Each piece has its own earth side now: the card of a run just drawn stops asking one for them all.
    if (put && useRetaining.getState().run.length > 1) leaveNewRetaining()
    // Walls that close round a space ask what drawn ones would: the floor type, then the open sides.
    if (put && before) wallsPlaced(before, padLevelOf(before, w))
  }
  return (
    <div className="rw-group rw-on-top">
      <label className="check">
        <input type="checkbox" checked={on} onChange={e => set([w.id], e.target.checked)} />
        House wall on top
      </label>
      {run.length > 1 && !allOn && (
        <button type="button" className="rw-link" onClick={() => set(run, true)}>
          House wall on all {run.length} pieces of this wall
        </button>
      )}
    </div>
  )
}

/** On a house wall's card, when it stands on a retaining wall: say so, and offer the retaining wall's card. */
export function OnRetainingNote({ wall: w, plan }: { wall: Wall; plan: Plan }) {
  const under = useMemo(() => retainingUnder(plan, w), [plan, w])
  if (!under.length) return null
  const share = seatedShare(plan, w)
  const how = share > 0.97 ? 'Stands on a retaining wall' : `Stands on a retaining wall for ${(share * wallLength(w)).toFixed(1)} m of its length`
  return (
    <p className="notice small" role="note">
      <b>{how}.</b> The two are one blockwork wall: the ground stops at it, with no slope or fill past it.{' '}
      <button type="button" className="rw-link" onClick={() => usePlan.getState().select({ type: 'wall', id: under[0].id })}>
        Open the retaining wall
      </button>
    </p>
  )
}
