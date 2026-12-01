// Design › Driveway: the swept path for one drive. Which design car to drive in (the standard's
// B85, an ordinary car, or the B99, a large one), and the rows Review › Checks lists for it: can it
// drive in and back out, and on a battle-axe lot, turn round and leave forwards. The plan shows
// the path (SweptPathLayer); the geometry is src/plan/swept.ts.

import { checkSettingsOf } from '../checks/councils'
import { sweptChecks } from '../checks/swept'
import type { Survey } from '../lib/survey'
import type { Area, CrossingFacts, Plan } from '../plan/model'
import { updateArea } from '../plan/ops'
import { usePlan } from '../plan/store'
import { DESIGN_CARS, type CarId } from '../plan/swept'
import { CheckRow } from '../shell/tabs/ChecksTab'
import { useSweptPaths } from './useSweptPaths'
import type { Earth } from '../plan/useEarthworks'

const setCar = (area: Area, car: CarId) => {
  const next: CrossingFacts = { ...(area.crossing ?? {}), car }
  if (car === 'B85') delete next.car
  usePlan.getState().commit(p => updateArea(p, area.id, { crossing: Object.keys(next).length ? next : undefined }))
}

export function DrivewaySwept({ plan, area, survey, earth = null }: { plan: Plan; area: Area; survey: Survey; earth?: Earth | null }) {
  const paths = useSweptPaths(plan, survey, earth)
  const s = paths.find(p => p.site.id === area.id)
  const battleAxe = checkSettingsOf(plan.checks).battleAxe
  const car = area.crossing?.car ?? 'B85'
  return (
    <div className="drive-levels drive-swept">
      <h4>Swept path</h4>
      <div className="segmented" role="group" aria-label="Which car to drive in">
        {(Object.keys(DESIGN_CARS) as CarId[]).map(id => (
          <button key={id} className={car === id ? 'on' : ''} aria-pressed={car === id} onClick={() => setCar(area, id)}>
            {id === 'B85' ? 'Ordinary car (B85)' : 'Large car (B99)'}
          </button>
        ))}
      </div>
      <p className="muted small">
        {DESIGN_CARS[car].length.toFixed(2)} × {DESIGN_CARS[car].width.toFixed(2)} m, turning in a {DESIGN_CARS[car].circle} m circle. The plan shows the ground its body covers driving in from the street, with 300 mm round it; amber where it comes closer than that, red where it hits.
        {battleAxe ? ' On a battle-axe lot it also looks for a way to turn round and leave forwards, shaded purple.' : ''}
      </p>
      {s ? (
        <ul className="check-list drive-checks">
          {sweptChecks(s, '', battleAxe).map(r => (
            <CheckRow key={r.id} r={r} />
          ))}
        </ul>
      ) : (
        <p className="muted small explain">The app can’t find this drive’s two ends from its outline, so the car isn’t driven along it.</p>
      )}
    </div>
  )
}
