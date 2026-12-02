// What a retaining wall's card says about the walls round it: the one wall it's part of when it
// turns corners, the walls whose ends its ends stop short of (with Join these walls), and a wall drawn twice
// (with Remove the copy). Worked out in src/plan/retainJoin.ts.

import { useMemo } from 'react'
import type { Survey } from '../lib/survey'
import { wallLength, type Plan, type Wall } from '../plan/model'
import { joinOffers, joinWalls, removeCopy, runsById, wallCopies } from '../plan/retainJoin'
import { usePlan } from '../plan/store'
import { retainingNames } from '../plan/wallNames'
import { showToast } from '../safety/store'

/** A gap between two walls' ends: "120 mm", "1.13 m". */
const gapWords = (m: number) => (m < 1 ? `${Math.round(m * 1000)} mm` : `${m.toFixed(2)} m`)
const corners = (n: number) => (n === 1 ? 'one corner' : `${n} corners`)

/** "It lies along the West wall by Living": the words for a wall drawn twice, from the copy's side or the other's. */
function copyWords(isCopy: boolean, other: string): string {
  return isCopy
    ? `This wall lies along ${other}: it looks drawn twice, and both are counted in the estimate.`
    : `${other} lies along this wall: it looks drawn twice, and both are counted in the estimate.`
}

export function RetainingSetNotes({ wall: w, plan, survey }: { wall: Wall; plan: Plan; survey: Pick<Survey, 'origin' | 'boundary'> }) {
  const names = useMemo(() => retainingNames(plan, survey), [plan, survey])
  const run = useMemo(() => runsById(plan).get(w.id) ?? [w.id], [plan, w.id])
  const offers = useMemo(() => joinOffers(plan, w.id).slice(0, 2), [plan, w.id])
  const copy = useMemo(() => wallCopies(plan).find(c => c.copy === w.id || c.of === w.id), [plan, w.id])
  const name = (id: string) => names.get(id) ?? 'another retaining wall'
  const pieces = run.map(id => plan.walls.find(x => x.id === id)).filter((x): x is Wall => !!x)
  const closed = pieces.length > 2 && Math.hypot(pieces[0].a[0] - pieces[pieces.length - 1].b[0], pieces[0].a[1] - pieces[pieces.length - 1].b[1]) < 0.01
  const turns = closed ? pieces.length : pieces.length - 1

  const join = (other: string) => {
    usePlan.getState().commit(p => joinWalls(p, w.id, other))
    const after = usePlan.getState().plan
    showToast({
      text: `Joined into one wall with ${name(other)}. Undo takes it back.`,
      undo: () => {
        if (usePlan.getState().plan === after) usePlan.getState().undo()
      },
    })
  }
  const remove = (id: string) => {
    const st = usePlan.getState()
    st.commit(p => removeCopy(p, id))
    // The copy's own card closes with it; the wall it lay along stays picked.
    if (id === w.id && copy) st.select({ type: 'wall', id: copy.of })
    const after = usePlan.getState().plan
    showToast({
      text: 'Removed the copy. Undo brings it back.',
      undo: () => {
        if (usePlan.getState().plan === after) usePlan.getState().undo()
      },
    })
  }

  if (pieces.length < 2 && !offers.length && !copy) return null
  return (
    <div className="rw-set">
      {pieces.length > 1 && (
        <p className="rw-note">
          One wall {closed ? 'all the way round' : 'turning'} {corners(turns)}, {pieces.reduce((t, x) => t + wallLength(x), 0).toFixed(1)} m in all; this stretch is {wallLength(w).toFixed(1)} m.
        </p>
      )}
      {copy && (
        <p className="rw-note rw-warn-text rw-copy">
          {copyWords(copy.copy === w.id, name(copy.copy === w.id ? copy.of : copy.copy))}{' '}
          <button type="button" className="rw-link" onClick={() => remove(copy.copy)}>
            Remove the copy
          </button>
        </p>
      )}
      {offers.map(o => {
        const near = `Its ${o.end === 'a' ? 'start' : 'end'} is ${gapWords(o.gap)} from the ${o.otherEnd === 'a' ? 'start' : 'end'} of ${name(o.id)}`
        return (
          <p key={o.id} className="rw-note rw-join">
            {o.why === null ? (
              <>
                {near}.{' '}
                <button type="button" className="rw-link" onClick={() => join(o.id)}>
                  Join these walls
                </button>
              </>
            ) : o.why === 'side' ? (
              `${near}, but they hold back opposite sides, so they stay two walls.`
            ) : (
              `${near}, but they’re built differently (sleepers and block), so they stay two walls.`
            )}
          </p>
        )
      })}
    </div>
  )
}
