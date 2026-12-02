// Each driveway's direction on the plan: an arrow down its middle from the garage end to the
// street end, the one direction its levels, grades, cut and fill and checks run along
// (driveEndPoints in src/plan/driveway.ts). Shown while Design › Driveway is open, and on a
// driveway while it is selected; Swap ends in the panel turns it round.

import { useMemo } from 'react'
import type { Vec2 } from '../lib/geom'
import type { Survey } from '../lib/survey'
import { useRouter } from '../nav/router'
import { driveEndPoints } from '../plan/driveway'
import { areaKind, fromSite, type Plan } from '../plan/model'
import { usePlan } from '../plan/store'

interface Props {
  plan: Plan
  survey: Survey
  /** Plan frame to screen pixels. */
  S: (p: Vec2) => Vec2
}

export function DrivewayArrows({ plan, survey, S }: Props) {
  const route = useRouter(s => s.route)
  const selection = usePlan(s => s.selection)
  const tab = route.kind === 'app' && route.area === 'design' && route.tab === 'driveway'
  const picked = selection?.type === 'area' ? selection.id : null
  const drives = useMemo(
    () =>
      plan.areas
        .filter(a => areaKind(a) === 'driveway' && (tab || a.id === picked))
        .flatMap(a => {
          const e = driveEndPoints(plan, a, survey.origin, survey.boundary)
          const line = (e?.path ?? (e ? [e.garage, e.street] : [])).map(p => fromSite(p, plan.placement, survey.origin))
          return e ? [{ id: a.id, garage: line[0], street: line[line.length - 1], line }] : []
        }),
    [plan, survey, tab, picked],
  )
  if (!drives.length) return null
  return (
    <g className="drive-arrows" aria-label="Driveway direction: garage end to street end">
      {drives.map(d => {
        // Along its centreline, which bends down a battle-axe lot's handle; straight otherwise.
        const pts = d.line.map(S)
        const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]))
        const l = lens.reduce((t, x) => t + x, 0)
        if (l < 24) return null
        const at = (s: number): Vec2 => {
          let run = 0
          for (let i = 0; i < lens.length; i++) {
            if (s <= run + lens[i] || i === lens.length - 1) {
              const t = lens[i] ? Math.min(1, Math.max(0, (s - run) / lens[i])) : 0
              return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t]
            }
            run += lens[i]
          }
          return pts[pts.length - 1]
        }
        // In from each end, so the arrow sits on the drive and clear of the garage door.
        const inset = Math.min(l * 0.18, 26)
        const a: Vec2 = at(inset)
        const b: Vec2 = at(l - inset)
        const before = at(l - inset - 1)
        const ul = Math.hypot(b[0] - before[0], b[1] - before[1]) || 1
        const u: Vec2 = [(b[0] - before[0]) / ul, (b[1] - before[1]) / ul]
        let run = 0
        const bends: Vec2[] = []
        for (let i = 0; i + 1 < lens.length; i++) {
          run += lens[i]
          if (run > inset && run < l - inset) bends.push(pts[i + 1])
        }
        const wing = (t: number) => `${(b[0] - u[0] * 11 - u[1] * t).toFixed(1)} ${(b[1] - u[1] * 11 + u[0] * t).toFixed(1)}`
        // The words sit beside the arrow, level, whichever way it points.
        const side: Vec2 = [-u[1], u[0]]
        const flip = side[0] < 0 ? -1 : 1
        const tx = (p: Vec2) => p[0] + side[0] * flip * 10
        const ty = (p: Vec2) => p[1] + side[1] * flip * 10 + 4
        return (
          <g key={d.id}>
            <path d={`M${a[0].toFixed(1)} ${a[1].toFixed(1)}${bends.map(p => `L${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('')}L${b[0].toFixed(1)} ${b[1].toFixed(1)}M${wing(6)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}L${wing(-6)}`} />
            <circle cx={a[0]} cy={a[1]} r={3.5} />
            {l > 90 && (
              <>
                <text x={tx(a)} y={ty(a)}>
                  garage end
                </text>
                <text x={tx(b)} y={ty(b)}>
                  street end
                </text>
              </>
            )}
          </g>
        )
      })}
    </g>
  )
}
