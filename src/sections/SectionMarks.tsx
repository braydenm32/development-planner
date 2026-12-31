// What sections add to the plan editor, kept out of PlanEditor itself (as the design flow is):
// drawing a section line with two clicks, and the lines with their A–A marks while Design ›
// Sections is open. PlanEditor hands it the pointer, clicks and keys first, and renders `over`.

import type { ReactNode } from 'react'
import { segmentDistance, type Vec2 } from '../lib/geom'
import { tabRoute } from '../nav/route'
import { navigate, useRouter } from '../nav/router'
import type { Plan } from '../plan/model'
import { usePlan } from '../plan/store'
import { showToast } from '../safety/store'
import { FREE_KEY } from '../pointer/snapping'
import { addSection, MIN_SECTION, sectionsOf, snapEnd, squareEnd } from './lines'
import { Mark, Preview } from './MarkSvg'
import { showDrawing, startSectionLine, stopSectionLine, useSections } from './store'
import { Following } from '../pointer/Following'
import { useLiveValue } from '../pointer/liveValue'

/** The key that starts a section line on the plan (L and E belong to other tools). */
export const SECTION_KEY = 'X'

/** Whether Design › Sections is open. */
const onSectionsTab = (r: ReturnType<typeof useRouter.getState>['route']) => r.kind === 'app' && r.area === 'design' && r.tab === 'sections'

/** Start drawing a section line: from the tab's button, the X key or ⌘K. Opens Design › Sections, where its drawing shows. */
export function beginSectionLine() {
  const r = useRouter.getState().route
  if (!onSectionsTab(r)) navigate(tabRoute(r, 'design', 'sections'))
  startSectionLine()
}

export interface SectionMarksArgs {
  plan: Plan
  /** House frame to screen pixels. */
  S: (p: Vec2) => Vec2
  /** Pixels per metre. */
  k: number
  /** A phone in View: nothing is drawn. */
  viewOnly: boolean
}

export function useSectionMarks({ plan, S, k, viewOnly }: SectionMarksArgs) {
  const route = useRouter(s => s.route)
  const drawing = useSections(s => s.drawing)
  const shown = useSections(s => s.shown)
  const cursor = useLiveValue<{ p: Vec2; free: boolean; square: boolean } | null>(null)
  const lines = sectionsOf(plan)
  const active = !!drawing && !viewOnly
  const visible = active || onSectionsTab(route)

  /** The end of the line being drawn, at the pointer: kept square with Shift (`square`), snapped unless `free`. */
  const end = (p: Vec2, free: boolean, square: boolean) => (!drawing?.a ? p : square ? squareEnd(drawing.a, p) : snapEnd(drawing.a, p, free))

  const move = (world: Vec2, free: boolean, square: boolean) => {
    cursor.set(active ? { p: world, free, square } : null)
  }

  /** A click: true when sections used it. */
  const click = (world: Vec2, free: boolean, square: boolean): boolean => {
    if (active && drawing) {
      if (!drawing.a) {
        useSections.setState({ drawing: { a: world } })
        return true
      }
      const b = end(world, free, square)
      if (Math.hypot(b[0] - drawing.a[0], b[1] - drawing.a[1]) < MIN_SECTION) return true
      const st = usePlan.getState()
      const cur = st.plan
      if (!cur) return true
      const { plan: next, line } = addSection(cur, drawing.a, b)
      st.commit(() => next)
      stopSectionLine()
      cursor.set(null)
      showDrawing({ kind: 'section', id: line.id })
      return true
    }
    // On the Sections tab, a click on a line shows its drawing.
    if (visible) {
      const hit = lines.find(l => segmentDistance(S(world), S(l.a), S(l.b)) < 8)
      if (hit) {
        showDrawing({ kind: 'section', id: hit.id })
        return true
      }
    }
    return false
  }

  /** X starts a line, Esc stops one. True when the key was used. */
  const key = (e: KeyboardEvent): boolean => {
    if (e.key === 'Escape' && drawing) {
      stopSectionLine()
      cursor.set(null)
      return true
    }
    if (e.key.toUpperCase() === SECTION_KEY && !e.metaKey && !e.ctrlKey && !e.altKey && !viewOnly) {
      const from = useRouter.getState().route
      beginSectionLine()
      // One key took you to another tab: say where, with the way back.
      if (!onSectionsTab(from))
        showToast({
          text: 'Section line: you’re now in Design › Sections.',
          link: {
            label: 'Back',
            go: () => {
              stopSectionLine()
              navigate(from)
            },
          },
        })
      return true
    }
    return false
  }

  const hint = !active ? null : drawing?.a ? `Click where the section ends. It snaps square to the house; Shift holds it square, ${FREE_KEY} draws it at any angle. Esc stops.` : 'Click where the section starts, then where it ends. Esc stops.'

  let over: ReactNode = null
  if (visible) {
    const sel = shown?.kind === 'section' ? shown.id : null
    over = (
      <g className="sec-marks">
        {lines.map(l => (
          <Mark key={l.id} line={l} S={S} on={l.id === sel} />
        ))}
      </g>
    )
  }
  // The line being drawn follows the pointer: it goes on the plan's top sheet, not in the plan
  // (a pointer move then redraws that sheet alone).
  const live: ReactNode =
    visible && active ? (
      <Following value={cursor}>
        {at =>
          at && (
            <g className="sec-marks">
              {drawing?.a ? <Preview a={drawing.a} b={end(at.p, at.free, at.square)} S={S} k={k} /> : <circle className="sec-start" cx={S(at.p)[0]} cy={S(at.p)[1]} r={4} />}
            </g>
          )
        }
      </Following>
    ) : null
  return { active, move, click, key, hint, over, live }
}
