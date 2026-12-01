// Flags on the plan for what the drawing gets wrong on the level showing: a stair, door, window or
// wall drawn on top of another ("Drawn twice", src/plan/drawnTwice.ts), a stair nobody can walk
// (src/plan/stairLanding.ts), and a window or glass door that can't see out
// (src/plan/openingOutlook.ts). The cards say why; these show where.

import { useMemo } from 'react'
import type { Vec2 } from '../lib/geom'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { drawnTwice, twiceAt } from '../plan/drawnTwice'
import { pointOnWall, toSite, type Plan } from '../plan/model'
import { blindOpenings } from '../plan/openingOutlook'
import { retainingProfiles } from '../plan/retaining'
import { stairLandingIssues, UNWALKABLE } from '../plan/stairLanding'
import { stairLayout } from '../plan/stairs'
import type { Earth } from '../plan/useEarthworks'
import { useSettledPlan } from '../plan/settled'

interface Flag {
  key: string
  at: Vec2
  text: string
}

/** Every flag on a level, worked out once per plan and ground. */
function drawingFlags(plan: Plan, level: string, groundAt?: (p: Vec2) => number, retained?: ReturnType<typeof retainingProfiles>): Flag[] {
  const out: Flag[] = []
  for (const t of drawnTwice(plan)) if (t.level === level) out.push({ key: `twice-${t.id}`, at: twiceAt(t), text: 'Drawn twice' })
  for (const s of plan.stairs) {
    if (s.level !== level || !stairLandingIssues(plan, s).some(i => UNWALKABLE.includes(i.id))) continue
    // Beside the bottom step, where UP is written, so it doesn't sit on "Meets no floor" at the top.
    const w = stairLayout(s).walk
    out.push({ key: `blocked-${s.id}`, at: w[0], text: 'Can’t be walked' })
  }
  const walls = new Map(plan.walls.map(w => [w.id, w]))
  for (const [id, v] of blindOpenings(plan, groundAt ? { at: groundAt, retained } : undefined)) {
    const o = plan.openings.find(x => x.id === id)
    const w = o && walls.get(o.wall)
    if (!o || !w || w.level !== level) continue
    out.push({ key: `blind-${id}`, at: pointOnWall(w, o.offset), text: v.why === 'level' ? 'Can’t see out' : 'Below the ground' })
  }
  return out
}

export function DrawingFlags({ plan, level, survey, terrain, earth, S }: { plan: Plan; level: string; survey: Survey; terrain: Terrain; earth: Earth | null; S: (p: Vec2) => Vec2 }) {
  // Worked out on the settled plan: a beat behind a drag, not on every frame of it.
  const settled = useSettledPlan(plan)
  const flags = useMemo(() => {
    const grid = earth?.result.grid ?? terrain.grid
    const groundAt = (p: Vec2) => {
      const q = toSite(p, settled.placement, survey.origin)
      return grid.sample(q[0], q[1])
    }
    return drawingFlags(settled, level, groundAt, retainingProfiles(settled, survey.origin, grid))
  }, [settled, level, survey, terrain, earth])
  if (!flags.length) return null
  // Flags close together on screen stack one under the other instead of on top of each other.
  const placed: Vec2[] = []
  return (
    <g className="drawing-flags">
      {flags.map(f => {
        const at = S(f.at)
        const near = placed.filter(q => Math.abs(q[0] - at[0]) < 60 && Math.abs(q[1] - at[1]) < 12).length
        placed.push(at)
        const [x, y] = [at[0], at[1] + near * 12]
        return (
          <g key={f.key} className="drawing-flag">
            <circle cx={x} cy={y} r={4} />
            <text x={x + 7} y={y - 6}>
              {f.text}
            </text>
          </g>
        )
      })}
    </g>
  )
}
