// Under the tank size (Review › Stormwater, and BASIX's roof and tank): when the plan draws a
// rainwater tank (Design › Interior › Furniture), what it holds, offered as the size to use.

import type { Plan } from '../plan/model'
import { planTanks, tanksText } from '../plan/library'
import { setStormwater, stormwaterOf } from './model'

export function TankOffer({ plan }: { plan: Plan }) {
  const tanks = planTanks(plan)
  if (!tanks.count || tanks.litres <= 0) return null
  const now = stormwaterOf(plan).tankLitres
  if (now === tanks.litres) return <p className="muted small">That’s what the plan’s {tanks.count === 1 ? 'tank holds' : 'tanks hold together'}, from {tanks.count === 1 ? 'its' : 'their'} size.</p>
  return (
    <p className="small" role="note">
      The plan draws {tanksText(tanks)}{now > 0 ? `, not the ${now.toLocaleString()} L here` : ''}.{' '}
      <button className="link" onClick={() => setStormwater({ tankLitres: tanks.litres })}>
        Use {tanks.litres.toLocaleString()} L
      </button>
    </p>
  )
}
