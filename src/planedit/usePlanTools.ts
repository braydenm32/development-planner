// The tools that keep to themselves: the site's, the design flow's, comments, sections, the grading
// brush, measuring and notes, sketching, landscaping and the rectangle room. Each draws its own part of
// the plan and takes the pointer and the keys while it is out.

import { useMemo } from 'react'
import { useCommentsPlan } from '../comments/PlanComments'
import { useRectRoom } from '../components/RectRoom'
import { usePlanFlow } from '../flow/PlanFlow'
import { useGradeBrush } from '../grading/GradeBrush'
import { groundOf } from '../landscape/calc'
import { useLandscapeLayer } from '../landscape/useLandscapeLayer'
import { useMeasureNotes } from '../measure/useMeasure'
import { useTapMeasure } from '../phone/tapMeasure'
import { snap } from '../plan/snap'
import type { PlanEnv } from './env'
import { planPicking, type Hit } from './picking'
import { usePlanPointer } from '../pointer/usePlanPointer'
import { useSectionStrip } from '../sectionStrip/useSectionStrip'
import { useSectionMarks } from '../sections/SectionMarks'
import { useSitePlan } from '../site/SitePlanLayer'
import { useSketchLayer } from '../sketch/useSketchLayer'

export type PlanTools = ReturnType<typeof usePlanTools>

export function usePlanTools({ now, hand, scene, screen, handles, symbols, aim, run }: Omit<PlanEnv, 'draft' | 'tools'>) {
  const { earth, fitToken, frame, groundDrawn, guarded, level, onUpChange, plan, stripShows, survey, terrain, tool, touch, viewKey, viewOnly } = now
  const { cursor, dragKind } = hand
  const { calmPlan, contours, guides, planContourLines, sketchShown, walls } = scene
  const { S, W, canvasRect, k, paper, path, setAround, setView, showing, size, svgRef, v } = screen
  const { dimLabel, liveDim, tag } = symbols
  const { snapHere } = aim
  const { askSince } = run
  // The sketch layer: drawing it with the Sketch tool, its lines under the walls, kept measurements over them.
  const sk = useSketchLayer({ plan, level, tool, shown: sketchShown, S, paper: paper.S, k, snapAt: snapHere, cursor, viewOnly, tag, dim: dimLabel })
  // Landscaping (src/landscape): paths and beds under the walls, steps and fences over them, on the finished ground.
  const landGround = useMemo(() => groundOf(groundDrawn?.result.grid ?? terrain.grid, survey.origin), [groundDrawn, terrain, survey.origin])
  const ld = useLandscapeLayer({ plan, survey, ground: landGround, tool, S, paper: paper.S, k, snapAt: snapHere, cursor, viewOnly, tag })
  const picking = planPicking({ now, scene, screen, handles }, sk, ld)
  // Site features: drawings under the plan, features on it, and their tools, which take over clicks and keys while picked.
  const site = useSitePlan({
    survey,
    placement: plan.placement,
    S,
    paper: paper.S,
    // Tracing snaps to the sketch layer too: its points, then onto its lines.
    snapHouse: (p, tolM) => {
      if (!guides.points.length && !guides.segs.length) return null
      const s = snap(p, { walls: [], guides, tol: tolM })
      return s.kind === 'end' || s.kind === 'wall' ? s.p : null
    },
    toHouse: (cx, cy) => {
      const r = canvasRect()
      return W(cx - r.left, cy - r.top)
    },
    k: v.k,
    // Fitted afresh as the plan's size settles (it may have only just opened).
    fitTo: pts => {
      setAround({ pts, token: fitToken })
      setView(null)
    },
  })
  // The design flow: hover tooltips, picking a contour or a retaining wall's earth side, and its cards.
  const flow = usePlanFlow({
    plan,
    level,
    tool,
    survey,
    terrain,
    earth,
    S,
    k: v.k,
    size,
    // Hover tips are about what's built: a sketch line over a room leaves the tip to the room.
    pickAt: (world, sx, sy) => picking.pickAt(world, sx, sy, true, false) as Exclude<Hit, { type: 'sketch' }> | null,
    finished: planContourLines ? (contours?.finished ?? null) : null,
    siteActive: site.active,
    viewOnly,
  })
  // Comments from share links: their pins, and on a shared view, tapping a spot for a new one.
  const comments = useCommentsPlan({
    plan,
    level,
    S,
    size,
    fitTo: pts => {
      if (showing(pts)) return
      setAround({ pts, token: fitToken })
      setView(null)
    },
  })
  // Section lines: drawing one with two clicks, and their A–A marks while Design › Sections is open.
  const sections = useSectionMarks({ plan, S, k: v.k, viewOnly })
  // The live section strip: its cut on the plan, and the strip under it.
  const strip = useSectionStrip({
    shows: stripShows,
    plan: calmPlan,
    survey,
    terrain,
    earth,
    S,
    toHouse: (cx, cy) => {
      const r = canvasRect()
      return W(cx - r.left, cy - r.top)
    },
    k: v.k,
    width: size.w,
    left: frame?.insets.l ?? 0,
    right: frame?.insets.r ?? 0,
    from: frame?.rail ?? 0,
    projectKey: viewKey,
    editable: !viewOnly && !touch?.phone,
    handles: tool === 'select',
    phone: !!touch?.phone,
    onUp: onUpChange,
  })
  // The grading brush (Design › Ground › Cut and fill): painting ground to a level, and the retaining walls it suggests.
  const brush = useGradeBrush({
    plan,
    survey,
    terrain,
    earth,
    tool,
    S,
    paper: paper.S,
    k: v.k,
    finished: planContourLines ? (contours?.finished ?? null) : null,
    viewOnly,
    touch: !!touch?.phone,
    size,
    svg: svgRef,
  })
  // The Measure and Note tools: the ruler and the plan's text notes.
  const mn = useMeasureNotes({ plan, level, tool, survey, terrain, S, walls, tol: 10 / v.k, guides, viewOnly, size, snapAt: (raw, o) => snapHere(raw, o).p })
  // A phone in View: Measure's two taps (PH-29).
  const tm = useTapMeasure({ on: viewOnly && !!touch?.phone, plan, level, survey, terrain, S, snapAt: (raw, o) => snapHere(raw, o).p })
  // Habits from other planners (src/pointer): Space to pan, the right-click menu, a length typed on its label, the grid.
  const habits = usePlanPointer({
    plan,
    svg: svgRef,
    S,
    paper: paper.S,
    W,
    k: v.k,
    size,
    edits: !viewOnly,
    lengths: tool === 'select' && !viewOnly && !guarded && !site.active && !flow.active && !sections.active && !brush.active,
    cursor,
    snaps: dragKind ? ['joint', 'areaVertex', 'roofVertex', 'furniture', 'sketch'].includes(dragKind) : ['wall', 'retaining', 'area', 'roof', 'stair', 'furniture', 'sketch', 'path', 'steps', 'bed', 'fence'].includes(tool),
  })

  // The Wall tool's Rectangle room: four walls and their room from two corners.
  const rectRoom = useRectRoom({
    level,
    tool,
    S,
    snapAt: snapHere,
    cursor,
    viewOnly,
    phone: !!touch?.phone,
    path,
    tag,
    dim: liveDim,
    // As after a run of walls: the first walls set the floor, and a closed space asks its floor type.
    made: askSince,
  })
  return { site, flow, comments, sections, strip, brush, mn, tm, habits, sk, ld, rectRoom, picking }
}
