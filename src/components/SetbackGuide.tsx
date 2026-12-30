// Setbacks while drawing (U4): as walls are drawn or dragged, each side's setback shows as a dashed
// line in from the boundary, by the checks' own numbers, and a wall that crosses one (or the
// boundary) turns red with a short label, so the house running past the side of the block shows
// on the plan, not only in the strip.

import { useMemo } from 'react'
import type { Vec2 } from '../lib/geom'
import type { Survey } from '../lib/survey'
import { useLiveSetbacks } from '../checks/liveSetbacks'
import { fromSite, houseWalls, toSite, type Plan } from '../plan/model'
import { needText, ROLE_WORD, setbackLines, wallSetbackHit, type SetbackHit } from '../plan/setbackGuide'
import type { Mark, Marks } from '../plancanvas/picture'
import { PlanLayer } from '../plancanvas/PlanLayer'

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
/** How far off its wall's face a label starts (px): past the wall's own length. */
const LABEL_OFF = 24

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
  // The middle of the walls: a label goes on the side of its wall away from it.
  const middle = S([segs.reduce((n, s) => n + (s.a[0] + s.b[0]) / 2, 0) / (segs.length || 1), segs.reduce((n, s) => n + (s.a[1] + s.b[1]) / 2, 0) / (segs.length || 1)])
  /** The label beside its wall, outside the house and past the wall's own length, which is written close along it (draw-12). */
  const tag = (a: Vec2, b: Vec2, half: number, hit: SetbackHit, key: string): Mark => {
    const pa = S(a)
    const pb = S(b)
    const len = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) || 1
    const m: Vec2 = [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2]
    let n: Vec2 = [-(pb[1] - pa[1]) / len, (pb[0] - pa[0]) / len]
    if ((middle[0] - m[0]) * n[0] + (middle[1] - m[1]) * n[1] > 0) n = [-n[0], -n[1]]
    // The wall's length sits 12 px off its face and is some 14 px high.
    const off = (half * len) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1) + LABEL_OFF
    const beside = Math.abs(n[0]) > 0.5
    const p: Vec2 = [m[0] + n[0] * off, m[1] + n[1] * off + (beside ? 4 : n[1] > 0 ? 9 : -2)]
    return { t: 'text', key, cls: `setback-guide-tag ${hit.kind}`, x: p[0], y: p[1], anchor: !beside ? 'middle' : n[0] > 0 ? 'start' : 'end', text: hit.label }
  }
  const line = (a: Vec2, b: Vec2) => `M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}`
  const marks: Marks = [
    ...lines.map((l): Mark => {
      const a = screen(l.a)
      const b = screen(l.b)
      const mx = (a[0] + b[0]) / 2
      const my = (a[1] + b[1]) / 2
      let ang = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI
      if (ang > 90) ang -= 180
      if (ang < -90) ang += 180
      return {
        t: 'group',
        key: `line-${l.index}`,
        cls: 'setback-guide-line',
        marks: [
          { t: 'path', d: line(a, b) },
          { t: 'text', x: mx, y: my, dy: -4, transform: `rotate(${ang.toFixed(1)} ${mx} ${my})`, anchor: 'middle', text: `${needText(l.need)} ${ROLE_WORD[l.role]}` },
        ],
      }
    }),
    ...hits.map((h): Mark => ({ t: 'path', key: h.id, cls: `setback-guide-wall ${h.hit.kind}`, d: line(S(h.a), S(h.b)) })),
    ...labelled.map(h => tag(h.a, h.b, h.half, h.hit, `tag-${h.id}`)),
  ]
  return <PlanLayer sheet="live" order={40} marks={[{ t: 'group', cls: 'setbacks setback-guide', label: 'Setbacks', marks }]} />
}
