// Each driveway's swept path on the plan, while Design › Driveway is open: the ground the design
// car's body covers as it drives in from the street and parks in the garage (backing out covers
// the same), with the 300 mm it wants all round as a lighter band. Where it comes within that
// band of a wall, the boundary, a tree or a retaining wall the car is drawn amber, and red where
// it runs into one. On a battle-axe lot, the way it turns round to leave forwards, shaded purple.
// The geometry is src/plan/swept.ts; Review › Checks has the rows (src/checks/swept.ts).

import type { Vec2 } from '../lib/geom'
import type { Survey } from '../lib/survey'
import { useRouter } from '../nav/router'
import { fromSite, type Plan } from '../plan/model'
import { CLEARANCE, corners, type DesignCar, type Pose, type PoseState, type SweptPath } from '../plan/swept'
import { useSweptPaths } from './useSweptPaths'
import type { Earth } from '../plan/useEarthworks'

interface Props {
  plan: Plan
  survey: Survey
  earth?: Earth | null
  /** Plan frame to screen pixels. */
  S: (p: Vec2) => Vec2
}

export function SweptPathLayer(props: Props) {
  const route = useRouter(s => s.route)
  const tab = route.kind === 'app' && route.area === 'design' && route.tab === 'driveway'
  return tab ? <Layer {...props} /> : null
}

function Layer({ plan, survey, earth = null, S }: Props) {
  const paths = useSweptPaths(plan, survey, earth)
  const toScreen = (p: Vec2) => S(fromSite(p, plan.placement, survey.origin))
  /** The car's outline at each pose, as one path (one path fills their union once, without darker overlaps). */
  const outline = (car: DesignCar, poses: Pose[], grow = 0, every = 2) =>
    poses
      .filter((_, i) => i % every === 0 || i === poses.length - 1)
      .map(p => {
        const c = corners(car, p, grow).map(toScreen)
        return `M${c.map(q => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join('L')}Z`
      })
      .join('')
  const line = (pts: Vec2[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${toScreen(p)[0].toFixed(1)} ${toScreen(p)[1].toFixed(1)}`).join('')
  const only = (s: SweptPath['run'], st: PoseState) => s.poses.filter((_, i) => s.states[i] === st)
  if (!paths.length) return null
  return (
    <g className="swept" aria-label="Swept path: the car driven in along the driveway">
      {paths.map(s => (
        <g key={s.site.id}>
          <path className="swept-room" d={outline(s.car, s.run.poses, CLEARANCE, 3)} />
          <path className="swept-body" d={outline(s.car, s.run.poses)} />
          <path className="swept-tight" d={outline(s.car, only(s.run, 'tight'), 0, 1)} />
          <path className="swept-hit" d={outline(s.car, only(s.run, 'hit'), 0, 1)} />
          <path className="swept-axle" d={line(s.run.poses.map(p => p.p))} />
          <path className="swept-park" d={outline(s.car, [s.park], 0, 1)} />
          {s.turn && (
            <>
              <path className="swept-turn" d={outline(s.car, s.turn.run.poses, 0, 1)} />
              <path className="swept-hit" d={outline(s.car, only(s.turn.run, 'hit'), 0, 1)} />
            </>
          )}
          {[...s.run.hits, ...(s.turn?.run.hits ?? [])].map((h, i) => {
            const q = toScreen(h.at)
            return <circle key={i} className={h.gap < 0 ? 'swept-mark hit' : 'swept-mark tight'} cx={q[0]} cy={q[1]} r={6} />
          })}
          {s.run.offPaving && (() => {
            const q = toScreen(s.run.offPaving)
            return <circle className="swept-mark tight" cx={q[0]} cy={q[1]} r={5} />
          })()}
        </g>
      ))}
    </g>
  )
}
