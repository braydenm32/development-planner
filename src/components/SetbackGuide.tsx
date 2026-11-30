// Setbacks while drawing (U4): as walls are drawn or dragged, each side's setback shows as a dashed
// line in from the boundary, by the checks' own numbers, and a wall that crosses one (or the
// boundary) turns red with a short label, so the house running past the side of the block shows
// on the plan, not only in the strip.

import { useMemo } from 'react'
import type { Vec2 } from '../lib/geom'
import type { Survey } from '../lib/survey'
import { useLiveSetbacks } from '../checks/liveSetbacks'
import { fromSite, houseWalls, toSite, type Plan } from '../plan/model'
import { needText, setbackLines, wallSetbackHit, type SetbackHit } from '../plan/setbackGuide'
import './setbacks.css'

interface Props {
  plan: Plan
  level: string
  survey: Survey
  /** Walls being drawn, not yet on the plan (house frame): the chain so far and the side to the pointer. */
  drawing: { a: Vec2; b: Vec2; half: number }[]
  /** House frame to the screen. */
  S: (p: Vec2) => Vec2
}

/** Labels on the plan at most, so a whole outline in a setback doesn't bury the drawing in words. */
const MAX_LABELS = 3

export function SetbackGuide({ plan, level, survey, drawing, S }: Props) {
  const needs = useLiveSetbacks(s => s.needs)
  const pl = plan.placement
  const lines = useMemo(() => setbackLines(survey.boundary, needs), [survey.boundary, needs])
  const site = (p: Vec2) => toSite(p, pl, survey.origin)
  const screen = (p: Vec2) => S(fromSite(p, pl, survey.origin))
  const segs = [...houseWalls(plan.walls.filter(w => w.level === level)).map(w => ({ a: w.a, b: w.b, half: w.thickness / 2, id: w.id })), ...drawing.map((d, i) => ({ ...d, id: `draft-${i}` }))]
  const hits = segs.flatMap(s => {
    const hit = wallSetbackHit(site(s.a), site(s.b), s.half, survey.boundary, needs)
    return hit ? [{ ...s, hit }] : []
  })
  // The wall being drawn is labelled first: it's the one under the pointer.
  const labelled = [...hits].sort((x, y) => Number(y.id.startsWith('draft')) - Number(x.id.startsWith('draft'))).slice(0, MAX_LABELS)
  const tag = (a: Vec2, b: Vec2, hit: SetbackHit, key: string) => {
    const p = S([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
    return (
      <text key={key} className={`setback-guide-tag ${hit.kind}`} x={p[0]} y={p[1]} dy={-10} textAnchor="middle">
        {hit.label}
      </text>
    )
  }
  return (
    <g className="setbacks setback-guide" aria-label="Setbacks">
      {lines.map(l => {
        const a = screen(l.a)
        const b = screen(l.b)
        const mx = (a[0] + b[0]) / 2
        const my = (a[1] + b[1]) / 2
        let ang = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI
        if (ang > 90) ang -= 180
        if (ang < -90) ang += 180
        return (
          <g key={l.index} className="setback-guide-line">
            <path d={`M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}`} />
            <text x={mx} y={my} dy={-4} transform={`rotate(${ang.toFixed(1)} ${mx} ${my})`} textAnchor="middle">
              {needText(l.need)} {l.role}
            </text>
          </g>
        )
      })}
      {hits.map(h => {
        const a = S(h.a)
        const b = S(h.b)
        return <path key={h.id} className={`setback-guide-wall ${h.hit.kind}`} d={`M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}`} />
      })}
      {labelled.map(h => tag(h.a, h.b, h.hit, `tag-${h.id}`))}
    </g>
  )
}
