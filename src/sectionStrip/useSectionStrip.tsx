// What the live section strip adds to the plan editor, kept out of PlanEditor itself (as the
// sections and the design flow are): the cut line across the plan, with its ends and middle to
// drag, and the strip under the plan. PlanEditor renders `over` in its drawing,
// `live` on the layer over it (the line while it's dragged, so the drawing under it isn't redrawn with
// each move) and `html` beside it.

import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import type { Vec2 } from '../lib/geom'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import type { Plan } from '../plan/model'
import type { Earth } from '../plan/useEarthworks'
import { snapEnd } from '../sections/lines'
import { bearingToLineUp } from './geometry'
import { stripCut } from './keep'
import { SectionStrip } from './SectionStrip'
import { setCut, useStrip, type Cut } from './store'
import { FREE_KEY, snapFree } from '../pointer/snapping'

export interface SectionStripArgs {
  /** The strip shows here: Design or Earthworks, in the app's frame. */
  shows: boolean
  plan: Plan
  survey: Survey
  terrain: Terrain
  earth?: Earth | null
  S: (p: Vec2) => Vec2
  /** A point on the page (clientX, clientY) in the house frame. */
  toHouse: (cx: number, cy: number) => Vec2
  k: number
  width: number
  left: number
  right: number
  /** Where the strip starts, right of the plan's tool rail (px). */
  from?: number
  /** The project, whose cut is remembered. */
  projectKey: string | null
  /** Levels, eaves and the cut can be dragged; a phone, or a plan for looking at, only views. */
  editable: boolean
  /** The cut's handles show: Select is the tool. */
  handles: boolean
  phone: boolean
  /** Set the plan's top of view. */
  onUp: (up: number) => void
}

/** The room "Live section" takes off the left end of its line, and what the buttons over the plan leave clear above its top end (px). */
const TAG_W = 88
const TAG_TOP = 90

export function useSectionStrip(a: SectionStripArgs): { over: ReactNode; live: ReactNode; html: ReactNode } {
  const { shows, plan, survey, S, toHouse, k, projectKey, editable, handles, phone } = a
  const key = projectKey ?? 'this-view'
  const stored = useStrip(s => s.cuts[key])
  const open = useStrip(s => s.open)
  // Until it's moved, the cut follows the house as it's drawn, down the way the ground falls across
  // it: the same cut Keep turns into a section line (./keep.ts), so the line kept is the one shown.
  const terrain = a.terrain
  const auto = useMemo(() => stripCut(plan, survey, terrain, null), [plan, survey, terrain])
  const cut = stored ?? auto
  const drag = useRef<{ end: 'a' | 'b' | 'mid'; from: Vec2; start: Cut; stored: Cut | null } | null>(null)
  /** Where the line was when the drag under way started: its handles stay there, unseen, holding the pointer. */
  const [lifted, setLifted] = useState<Cut | null>(null)

  if (!shows) return { over: null, live: null, html: null }

  const down = (e: ReactPointerEvent<SVGElement>, end: 'a' | 'b' | 'mid') => {
    if (e.button !== 0) return
    // The plan's own press (select, pan) never sees it.
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { end, from: toHouse(e.clientX, e.clientY), start: cut, stored: stored ?? null }
    setLifted(cut)
  }
  const move = (e: ReactPointerEvent<SVGElement>, keep = false) => {
    const d = drag.current
    if (!d) return
    const p = toHouse(e.clientX, e.clientY)
    let next: Cut
    if (d.end === 'mid') {
      const dx = p[0] - d.from[0]
      const dy = p[1] - d.from[1]
      next = { a: [d.start.a[0] + dx, d.start.a[1] + dy], b: [d.start.b[0] + dx, d.start.b[1] + dy] }
    } else {
      // An end keeps the cut square to the house (or at 45°) unless snapping is off (Alt), as a section line does.
      const other = d.end === 'a' ? d.start.b : d.start.a
      const q = snapEnd(other, p, snapFree(e))
      if (Math.hypot(q[0] - other[0], q[1] - other[1]) < 2) return
      next = d.end === 'a' ? { a: q, b: other } : { a: other, b: q }
    }
    const round = (v: Vec2): Vec2 => [Math.round(v[0] * 1000) / 1000, Math.round(v[1] * 1000) / 1000]
    setCut(key, { a: round(next.a), b: round(next.b) }, keep)
  }
  const up = (e: ReactPointerEvent<SVGElement>) => {
    if (!drag.current) return
    move(e, true)
    drag.current = null
    setLifted(null)
  }
  /** The browser took the pointer away (a call, a gesture of its own): the line goes back where it was. */
  const cancel = () => {
    const d = drag.current
    if (!d) return
    drag.current = null
    setLifted(null)
    setCut(key, d.stored)
  }

  const grab = editable && handles && open
  const line = (at: Cut, held: boolean) => {
    const pa = S(at.a)
    const pb = S(at.b)
    const mid: Vec2 = [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2]
    // The label sits by whichever end is on the left of the screen, or the top one of a cut running up it.
    const lead = Math.abs(pa[0] - pb[0]) > 1 ? (pa[0] < pb[0] ? pa : pb) : pa[1] < pb[1] ? pa : pb
    // Off that end, away from the house the line runs over, where there is room (journey-24); else just over the line.
    const level = Math.abs(pa[0] - pb[0]) > Math.abs(pa[1] - pb[1])
    const spot = level && lead[0] - TAG_W > a.left ? { x: lead[0] - 10, y: lead[1] + 4, textAnchor: 'end' as const } : !level && lead[1] > TAG_TOP ? { x: lead[0], y: lead[1] - 11, textAnchor: 'middle' as const } : { x: lead[0] + 8, y: lead[1] - 8 }
    return (
      <g className={`sstrip-cut${open ? '' : ' folded'}${held ? ' lifted' : ''}`}>
        <line className="line" x1={pa[0]} y1={pa[1]} x2={pb[0]} y2={pb[1]} />
        <text className="tag" {...spot}>
          Live section
        </text>
        {grab &&
          (['a', 'b'] as const).map(end => {
            const p = end === 'a' ? pa : pb
            return (
              <circle key={end} className="end" cx={p[0]} cy={p[1]} r={6} onPointerDown={e => down(e, end)} onPointerMove={e => move(e)} onPointerUp={up} onPointerCancel={cancel}>
                <title>Drag to swing the live section’s line ({FREE_KEY} for any angle)</title>
              </circle>
            )
          })}
        {grab && (
          <rect
            className="mid"
            x={mid[0] - 6}
            y={mid[1] - 6}
            width={12}
            height={12}
            rx={2}
            transform={`rotate(45 ${mid[0]} ${mid[1]})`}
            onPointerDown={e => down(e, 'mid')}
            onPointerMove={e => move(e)}
            onPointerUp={up}
            onPointerCancel={cancel}
          >
            <title>Drag to move the live section’s line across the plan</title>
          </rect>
        )}
      </g>
    )
  }
  const over = line(lifted ?? cut, !!lifted)
  const live = lifted ? line(cut, false) : null
  const html = (
    <SectionStrip
      plan={plan}
      survey={survey}
      terrain={a.terrain}
      earth={a.earth}
      S={S}
      k={k}
      width={a.width}
      left={a.left}
      right={a.right}
      from={a.from}
      cut={cut}
      alongHouse={!stored}
      onReset={() => setCut(key, null)}
      onLineUp={() => a.onUp(bearingToLineUp(cut, plan.placement.rotation))}
      editable={editable}
      phone={phone}
    />
  )
  return { over, live, html }
}
