// Design › Ground (R1): what was the Earthworks area, one part at a time: Place (where the house
// sits and how high), Cut and fill (the cut and fill, was Earthworks' Ground tab) and Retaining walls
// (was Earthworks' Walls tab). Design › Interior is Furniture and Finishes the same way.

import { navigate, useRouter } from '../../nav/router'
import { FinishesTab } from '../../finishes/FinishesPanel'
import { GROUND_PARTS, INTERIOR_PARTS, groundRoute, interiorRoute, useParts, type GroundPart, type InteriorPart } from '../parts'
import { CutFillTab, PlaceTab } from './EarthworksTabs'
import { FurnitureTab } from './DesignTabs'
import { RetainingWallsTab } from './RetainingWallsTab'

function Parts<T extends string>({ label, parts, on, go }: { label: string; parts: { id: T; label: string }[]; on: T; go: (p: T) => void }) {
  return (
    <div className="segmented tab-parts" role="tablist" aria-label={label}>
      {parts.map(p => (
        <button key={p.id} type="button" role="tab" aria-selected={on === p.id} className={on === p.id ? 'on' : ''} onClick={() => go(p.id)}>
          {p.label}
        </button>
      ))}
    </div>
  )
}

export function GroundTab() {
  const part = useParts(s => s.ground)
  const go = (p: GroundPart) => navigate({ ...groundRoute(useRouter.getState().route, p), view: 'plan' })
  return (
    <>
      <Parts label="Parts of Ground" parts={GROUND_PARTS} on={part} go={go} />
      {part === 'place' ? <PlaceTab /> : part === 'levelling' ? <CutFillTab /> : <RetainingWallsTab />}
    </>
  )
}

export function InteriorTab() {
  const part = useParts(s => s.interior)
  const go = (p: InteriorPart) => navigate(interiorRoute(useRouter.getState().route, p))
  return (
    <>
      <Parts label="Parts of Interior" parts={INTERIOR_PARTS} on={part} go={go} />
      {part === 'furniture' ? <FurnitureTab /> : <FinishesTab />}
    </>
  )
}
