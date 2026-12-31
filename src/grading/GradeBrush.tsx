// What the grading brush adds to the plan editor, kept out of PlanEditor itself (as sections and
// the design flow are): painting with a drag, picking a level with a click, the painted areas, and
// the suggested retaining walls with Add and Dismiss. PlanEditor hands it the pointer, clicks and
// keys first, and renders `over`.

import { useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { CanvasFrame } from '../components/canvasFrame'
import { useCheckTrees } from '../checks/siteTrees'
import type { Vec2 } from '../lib/geom'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { navigate, useRouter } from '../nav/router'
import { nearestContour, type ContourLine } from '../plan/contourPick'
import type { ContourRun } from '../plan/finishedContours'
import { fromSite, isRetaining, toSite, type Plan } from '../plan/model'
import type { Mark } from '../plancanvas/picture'
import { PlanLayer } from '../plancanvas/PlanLayer'
import { useSettledPlan } from '../plan/settled'
import { usePlan, type Tool } from '../plan/store'
import type { Earth } from '../plan/useEarthworks'
import { showToast } from '../safety/store'
import { areaLabelAt, areaName, areaOutline, paintedAt, paintPlan, strokeCells } from './model'
import { onGroundTabs, useParts, type GroundPart } from '../shell/parts'
import { BRUSH_KEY, beginBrush, isGroundTab, isWallsTab, onCutFill, setBrushLevel, stepBrushRadius, stopBrush, stopLevelPick, useBrush } from './store'
import { addSuggestion, dismissWall, slopeOpenEdge } from './actions'
import { Suggested } from './SuggestedWall'
import { placeTags, type Box } from './tags'
import { useCovers } from '../phone/covers'
import { planWallSuggestions } from './walls'
import { scheduleAddHeights, useAddHeights, withAddHeights } from './addHeights'
import { useSuggester } from './words'
import { Following } from '../pointer/Following'
import { useLiveValue } from '../pointer/liveValue'

/** A contour this close to the pointer (px) is the one picked; a finger reaches further. */
const CONTOUR_PX = 7
const CONTOUR_TOUCH_PX = 18

export interface GradeBrushArgs {
  plan: Plan
  survey: Survey
  terrain: Terrain
  earth?: Earth | null
  tool: Tool
  /** House frame to screen pixels. */
  S: (p: Vec2) => Vec2
  /** The same for the painted ground, which lies under the plan (planedit/paper.ts). */
  paper?: (p: Vec2) => Vec2
  /** Pixels per metre. */
  k: number
  /** The finished ground's contours, while the plan shows them. */
  finished: readonly ContourRun[] | null
  /** A phone in View: nothing paints, and suggestions only show. */
  viewOnly: boolean
  /** A finger, not a mouse: picking reaches further. */
  touch: boolean
  /** The plan's size on screen (px), so the suggestions' tags stay clear of the buttons round its edges. */
  size?: { w: number; h: number }
  /** The plan itself, so the tags keep out from under the buttons over it, wherever they really are (AP-10). */
  svg?: RefObject<SVGSVGElement | null>
}

const NO_SVG: RefObject<SVGSVGElement | null> = { current: null }

/** Which of the ground's tabs is open, if any: a part of Design › Ground, or the driveway. */
function earthTab(r: ReturnType<typeof useRouter.getState>['route'], part: GroundPart): string | null {
  if (!onGroundTabs(r) || r.kind !== 'app') return null
  return r.tab === 'driveway' ? 'driveway' : part
}

export function useGradeBrush(a: GradeBrushArgs) {
  const { plan, survey, terrain, earth, S, k, viewOnly } = a
  /** The plan the earthworks belong to: the walls suggested are for its slopes. */
  const calm = useSettledPlan(plan)
  const frame = useContext(CanvasFrame)
  const route = useRouter(s => s.route)
  const part = useParts(s => s.ground)
  const tab = earthTab(route, part)
  const brush = useBrush()
  const trees = useCheckTrees()
  const suggester = useSuggester()
  useAddHeights(s => s.n)
  const covers = useCovers(a.svg ?? NO_SVG, !!tab)
  const selection = usePlan(s => s.selection)
  const extra = usePlan(s => s.extra)
  const level = usePlan(s => s.activeLevel)
  const picked = new Set([selection, ...extra].filter(x => x?.type === 'grade').map(x => x!.id))
  const active = brush.on && isGroundTab(tab ?? undefined) && !viewOnly
  const painting = active && !brush.picking && (brush.mode === 'erase' || brush.rl !== null)
  const o = survey.origin
  // Survey coordinates (eastings, northings) to and from the house frame.
  const toAbs = (world: Vec2): Vec2 => {
    const s = toSite(world, plan.placement, o)
    return [s[0] + o[0], s[1] + o[1]]
  }
  const fromAbs = (p: Vec2): Vec2 => fromSite([p[0] - o[0], p[1] - o[1]], plan.placement, o)
  const SA = (p: Vec2) => S(fromAbs(p))
  const ground = a.paper ?? S

  // The brush's ring and the stroke under it follow the pointer, so neither draws the plan again (src/pointer/liveValue.ts).
  const cursor = useLiveValue<Vec2 | null>(null)
  const strokePts = useLiveValue<Vec2[] | null>(null)
  /** A stroke is being painted: the suggested walls are put away until it ends. */
  const [stroking, setStroking] = useState(false)
  const stroke = useRef<{ pts: Vec2[]; cells: Set<string> } | null>(null)

  // Leaving Ground, or picking up a drawing tool, puts the brush down.
  useEffect(() => {
    if (brush.on && !isGroundTab(tab ?? undefined)) stopBrush()
  }, [brush.on, tab])
  useEffect(() => {
    if (a.tool !== 'select') stopBrush()
  }, [a.tool])

  const lines: ContourLine[] = useMemo(
    () => [...survey.contours.map(c => ({ z: c.z, pts: c.pts })), ...(a.finished ?? []).map(r => ({ z: r.z, pts: r.pts, finished: true }))],
    [survey, a.finished],
  )
  /** The level a click at a point picks: the contour under it, or the finished ground there, to the 10 mm. */
  const levelAt = (world: Vec2): { rl: number; contour: boolean } => {
    const local = toSite(world, plan.placement, o)
    const c = nearestContour(local, lines, (a.touch ? CONTOUR_TOUCH_PX : CONTOUR_PX) / k)
    if (c) return { rl: c.z, contour: true }
    const g = earth?.result.grid ?? terrain.grid
    return { rl: Math.round(g.sample(local[0], local[1]) * 100) / 100, contour: false }
  }

  /** Start a stroke: true when the brush took the pointer. */
  const down = (world: Vec2): boolean => {
    if (!painting) return false
    const p = toAbs(world)
    stroke.current = { pts: [p], cells: strokeCells([p], brush.radius, plan.grading?.cell) }
    strokePts.set([world])
    setStroking(true)
    cursor.set(world)
    return true
  }

  const move = (world: Vec2) => {
    cursor.set(active ? world : null)
    if (!active) return
    const st = stroke.current
    if (!st) return
    const p = toAbs(world)
    const last = st.pts[st.pts.length - 1]
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) < Math.min(brush.radius / 3, 0.25)) return
    strokeCells([last, p], brush.radius, plan.grading?.cell, st.cells)
    st.pts.push(p)
    strokePts.set([...(strokePts.now ?? []), world])
  }

  const letGo = () => {
    stroke.current = null
    strokePts.set(null)
    setStroking(false)
  }

  /** The end of a stroke: it goes into the plan as one undo step. True when there was one. */
  const up = (): boolean => {
    const st = stroke.current
    if (!st) return false
    letGo()
    const s = { mode: brush.mode, rl: brush.rl ?? undefined, cells: st.cells }
    const cur = usePlan.getState().plan
    if (cur && paintPlan(cur, s) !== cur) usePlan.getState().commit(p => paintPlan(p, s))
    return true
  }

  const cancel = () => {
    letGo()
  }

  /** A click while picking a level: true when it was used. */
  const click = (world: Vec2): boolean => {
    if (!active || !brush.picking) return false
    setBrushLevel(levelAt(world).rl)
    return true
  }

  /**
   * A press on painted ground with nothing else under it, on Ground's tabs with the brush down:
   * picks that area (TI-11), so Delete takes it away. True when it did.
   */
  const pick = (world: Vec2): boolean => {
    if (!tab || active || !plan.grading?.areas.length) return false
    const id = paintedAt(plan.grading, toAbs(world))
    if (!id) return false
    usePlan.getState().select({ type: 'grade', id })
    return true
  }

  /** B picks the brush up or puts it down, Esc stops picking or puts it down, [ and ] change its size. True when the key was used. */
  const key = (e: KeyboardEvent): boolean => {
    if (e.metaKey || e.ctrlKey || e.altKey || viewOnly) return false
    if (e.key.toUpperCase() === BRUSH_KEY) {
      if (active) stopBrush()
      else {
        const from = useRouter.getState().route
        beginBrush()
        // One key took you to another area: say where, with the way back.
        if (!onCutFill(from))
          showToast({
            text: 'Grading brush: you’re now in Design › Ground › Cut and fill.',
            link: {
              label: 'Back',
              go: () => {
                stopBrush()
                navigate(from)
              },
            },
          })
      }
      return true
    }
    if (!active) return false
    if (e.key === 'Escape') {
      cancel()
      if (brush.picking) stopLevelPick()
      else stopBrush()
      return true
    }
    if (e.key === '[' || e.key === ']') {
      stepBrushRadius(e.key === ']' ? 1 : -1)
      return true
    }
    return false
  }

  const levelText = brush.rl !== null ? `RL ${brush.rl.toFixed(2)}` : 'a level'
  const hint = !active
    ? null
    : brush.picking
      ? 'Click a contour, or a spot on the ground, for the level to paint to. Esc stops.'
      : brush.mode === 'erase'
        ? `Drag over painted ground to rub it out. [ and ] change the brush size; Esc stops.`
        : `Drag to paint ground to ${brush.mode === 'cut' ? 'cut down' : 'fill up'} to ${levelText}. [ and ] change the brush size; Esc stops.`

  // ---- what it draws ----
  const g = plan.grading
  const path = (pts: Vec2[], close = true) => (pts.length ? `M${pts.map(p => ground(fromAbs(p)).map(n => n.toFixed(1)).join(' ')).join('L')}${close ? 'Z' : ''}` : '')
  const found = isGroundTab(tab ?? undefined) || isWallsTab(tab ?? undefined) ? planWallSuggestions(calm, survey, earth ?? null, trees, suggester) : []
  // Each suggestion's tag says the height Add will give its wall, once measured (TI-16); a wall the design already has says the one the list and the strip count.
  if (found.length) scheduleAddHeights(calm, found, survey, earth ?? null, { trees, suggester })
  const suggestions = withAddHeights(found, earth ?? null)
  /** Roughly where the plan's own names are (px): the rooms' of the level on show, the outdoor areas' and the painted ground's, and the retaining wall picked. */
  const wordsOnPlan = (): Box[] => {
    const round = ([x, y]: Vec2, w: number, h: number): Box => ({ x0: x - w / 2, y0: y - h / 2, x1: x + w / 2, y1: y + h / 2 })
    const out = plan.rooms.filter(r => r.level === level).map(r => round(S(r.at), Math.max(54, r.name.length * 6.5), 34))
    for (const ar of plan.areas) if (ar.pts.length) out.push(round(S([0, 1].map(i => ar.pts.reduce((t, p) => t + p[i], 0) / ar.pts.length) as Vec2), Math.max(54, ar.name.length * 6.5), 34))
    for (const ar of plan.grading?.areas ?? []) {
      const at = areaLabelAt(ar, plan.grading?.cell ?? 0.5)
      if (at) out.push(round(SA(at), areaName(ar).length * 6.2, 16))
    }
    const w = selection?.type === 'wall' ? plan.walls.find(x => x.id === selection.id && isRetaining(x)) : undefined
    if (w) {
      // In pieces along it, so a wall at an angle isn't one big box.
      const [A, B] = [S(w.a), S(w.b)]
      const n = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / 16))
      for (let i = 0; i <= n; i++) out.push(round([A[0] + ((B[0] - A[0]) * i) / n, A[1] + ((B[1] - A[1]) * i) / n], 18, 18))
    }
    return out
  }
  /** The brush at the pointer, as wide as it paints. */
  const ring = (at: Vec2) => {
    const [x, y] = S(at)
    return (
      <g className={`grade-cursor ${brush.mode}`}>
        <circle cx={x} cy={y} r={Math.max(3, brush.radius * k)} />
        <text x={x} y={y - brush.radius * k - 6} textAnchor="middle">
          {brush.mode === 'erase' ? 'Eraser' : `${brush.mode === 'cut' ? 'Cut' : 'Fill'} to ${levelText}`}
        </text>
      </g>
    )
  }
  /** The level a click there would pick. */
  const pickMark = (at: Vec2) => {
    const [x, y] = S(at)
    const l = levelAt(at)
    return (
      <g className="grade-pick">
        <circle cx={x} cy={y} r={4} />
        <text x={x + 10} y={y - 10}>
          {`${l.contour ? 'Contour' : 'Ground'} RL ${l.rl.toFixed(2)}`}
        </text>
      </g>
    )
  }
  /** The suggested walls, their tags clear of the buttons over the plan, which come and go and change size by themselves (the line at its foot as the pointer moves). */
  const suggested = (covered: Box[]) => {
    const scr = (p: Vec2) => S(fromSite(p, plan.placement, o))
    const ends = suggestions.map(s => ({ A: scr(s.a), B: scr(s.b), height: s.height, implied: s.rule === 'implied', open: s.edge === 'open' }))
    const ins = frame?.insets
    const view = a.size && ins ? { x0: ins.l, y0: ins.t, x1: a.size.w - ins.r, y1: a.size.h - ins.b } : undefined
    // With the brush in hand the tags only say what they are: a stroke past one never presses its Add.
    const quiet = viewOnly || active
    const at = placeTags(ends, !quiet, view, covered, wordsOnPlan())
    return [
      ...suggestions.map((s, n) => <path key={`l${n}`} className={`grade-suggest-line${s.rule === 'implied' ? ' implied' : ''}`} d={`M${s.path.map(p => scr(p).map(v => v.toFixed(1)).join(' ')).join('L')}`} />),
      ...suggestions.map((s, n) => (
        <Suggested key={s.key} n={n + 1} s={s} at={at[n]} readOnly={quiet} onAdd={() => addSuggestion(s, survey, terrain.grid)} onDismiss={() => dismissWall(s, o)} onSlope={() => slopeOpenEdge(s)} />
      )),
    ]
  }
  let under: ReactNode = null
  let over: ReactNode = null
  let live: ReactNode = null
  if (tab) {
    const c = g?.cell ?? 0.5
    const painted = (g?.areas ?? []).map((ar): Mark => {
      const fill = ar.rows.map(([j, i0, i1]) => path([[i0 * c, j * c], [(i1 + 1) * c, j * c], [(i1 + 1) * c, (j + 1) * c], [i0 * c, (j + 1) * c]])).join('')
      const edge = areaOutline(ar, c).map(([p, q]) => path([p, q], false)).join('')
      return {
        t: 'group',
        key: ar.id,
        cls: `grade-area ${ar.mode}${picked.has(ar.id) ? ' selected' : ''}`,
        marks: [
          { t: 'path', cls: 'grade-fill', d: fill },
          { t: 'path', cls: 'grade-edge', d: edge },
        ],
      }
    })
    under = <PlanLayer sheet="ground" marks={[{ t: 'group', cls: 'grade-marks', marks: painted }]} />
    over = (
      <g className="grade-marks">
        {g?.areas.map(ar => {
          const at = areaLabelAt(ar, c)
          if (!at) return null
          const [lx, ly] = SA(at)
          return (
            <text key={ar.id} className="grade-label" x={lx} y={ly} textAnchor="middle" dominantBaseline="middle">
              {areaName(ar)}
            </text>
          )
        })}
        {!stroking && suggestions.length > 0 && <Following value={covers}>{suggested}</Following>}
      </g>
    )
    // The brush's ring, the stroke being painted and the level being picked follow the pointer:
    // they go on the plan's top sheet, not in the plan (a pointer move then redraws that sheet alone).
    live = (
      <g className="grade-marks">
        <Following value={strokePts}>
          {pts =>
            pts &&
            pts.length > 0 && (
              <path
                className={`grade-stroke ${brush.mode}`}
                d={pts.length === 1 ? `M${S(pts[0]).join(' ')}l0.01 0` : `M${pts.map(p => S(p).map(n => n.toFixed(1)).join(' ')).join('L')}`}
                strokeWidth={Math.max(2, brush.radius * 2 * k)}
              />
            )
          }
        </Following>
        {active && <Following value={cursor}>{at => at && (brush.picking ? pickMark(at) : ring(at))}</Following>}
      </g>
    )
  }
  return { active, painting, down, move, up, cancel, click, pick, key, hint, under, over, live }
}
