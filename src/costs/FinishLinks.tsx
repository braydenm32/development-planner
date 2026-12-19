// The one quiet line in each of Design › Interior › Finishes and Review › Costs › Materials that
// names the other's choice, with a link, and one button when the cladding or roof differ
// (./finishLink.ts). Nothing changes until it's pressed; Undo takes it back.

import { navigate, useRouter } from '../nav/router'
import { pickRoofFinish, pickWallFinish, resolveFinishes } from '../finishes/model'
import { usePlan } from '../plan/store'
import { goCosts, interiorRoute } from '../shell/parts'
import { lookForPrice, lookText, priceForLook, pricedText } from './finishLink'
import { useCosts } from './store'

/** In Finishes: what the estimate prices, and "Also price it" when the look's cladding or roof differ. */
export function PricedLine() {
  const finishes = usePlan(s => s.plan?.finishes)
  const walls = useCosts(s => s.data.choices.walls)
  const roof = useCosts(s => s.data.choices.roof)
  const look = resolveFinishes(finishes)
  const change = priceForLook({ walls: look.walls, roof: look.roof }, { walls, roof })
  const differs = Object.keys(change).length > 0
  return (
    <p className="muted small finish-link">
      The estimate prices {pricedText({ walls, roof })} for every design, set in{' '}
      <button type="button" className="link small" onClick={() => goCosts('materials')}>
        Review › Costs › Materials
      </button>
      .{' '}
      {differs && (
        <button type="button" className="secondary small" onClick={() => useCosts.getState().commit(d => ({ ...d, choices: { ...d.choices, ...change } }))}>
          Also price it
        </button>
      )}
    </p>
  )
}

/** In Materials: what the 3D shows for this design, and "Also show it" when the priced cladding or roof differ. */
export function LookLine() {
  const finishes = usePlan(s => s.plan?.finishes)
  const walls = useCosts(s => s.data.choices.walls)
  const roof = useCosts(s => s.data.choices.roof)
  const look = resolveFinishes(finishes)
  const change = lookForPrice({ walls, roof }, { walls: look.walls, roof: look.roof })
  const differs = Object.keys(change).length > 0
  const show = () =>
    usePlan.getState().commit(p => {
      let next = p
      if (change.walls) next = pickWallFinish(next, change.walls)
      if (change.roof) next = pickRoofFinish(next, change.roof)
      return next
    })
  return (
    <p className="muted small finish-link">
      In 3D this design shows {lookText({ walls: look.walls, roof: look.roof })}, set in{' '}
      <button type="button" className="link small" onClick={() => navigate(interiorRoute(useRouter.getState().route, 'finishes'))}>
        Design › Interior › Finishes
      </button>
      .{' '}
      {differs && (
        <button type="button" className="secondary small" onClick={show}>
          Also show it
        </button>
      )}
    </p>
  )
}
