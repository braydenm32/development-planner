// What the design flow adds to the plan editor, kept out of PlanEditor itself: the hover tooltip,
// picking a contour for a floor level, clicking a retaining wall's earth side, and the list of
// questions (a new room's floor type, a retaining wall, the street side…) at the plan's foot.
// PlanEditor hands it the pointer,
// clicks and keys first, and renders what it returns.

import { useContext, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { pointInPolygon, type Vec2 } from '../lib/geom'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { nearestContour, type ContourLine } from '../plan/contourPick'
import type { ContourRun } from '../plan/finishedContours'
import { fromSite, levelById, toSite, wallLength, type Plan, type Wall } from '../plan/model'
import { retainingProfile } from '../plan/retaining'
import { offeredWall } from '../plan/retainOffer'
import { setEarthSide, SIDE_PICK_CLEAR, sideOfWall, stopSidePick, useRetaining } from '../plan/retainingSession'
import type { Tool } from '../plan/store'
import type { Earth } from '../plan/useEarthworks'
import type { SiteFeature } from '../site/model'
import { useSiteFeatures } from '../site/store'
import { useRouter } from '../nav/router'
import { usePhone } from '../phone/device'
import { LockedFor } from '../phone/lockedFor'
import { forTouch } from '../phone/words'
import { useProjectsState } from '../projects/session'
import { QuestionTray } from './QuestionTray'
import { SiteStreetPrompt } from '../start/StreetAsk'
import { EarthSide, Tag } from './PlanMarks'
import { floorMoveWords } from '../plan/floorLevel'
import { cancelContourPick, pickContour, setFlowGround, startContourPick, useFlow } from './store'
import { tooltipText, type TipSubject } from './tooltip'
import { Following } from '../pointer/Following'
import { useLiveValue } from '../pointer/liveValue'

/** How long the pointer rests on something before its tooltip shows (ms). */
const TOOLTIP_DELAY = 400

/** A contour this close to the pointer (px) is the one under it; a finger reaches further. */
const CONTOUR_PX = 7
const CONTOUR_TOUCH_PX = 18

export interface PlanFlowArgs {
  plan: Plan
  level: string
  tool: Tool
  survey: Survey
  terrain: Terrain
  earth?: Earth | null
  /** House frame to screen pixels. */
  S: (p: Vec2) => Vec2
  /** Pixels per metre. */
  k: number
  size: { w: number; h: number }
  /** What a click at a point would pick: the plan's own hit test. */
  pickAt: (world: Vec2, sx: number, sy: number) => TipSubject | null
  /** The finished ground's contours, while the plan shows them. */
  finished: readonly ContourRun[] | null
  /** Site features' own tools have the plan. */
  siteActive: boolean
  /** A phone in View: taps read, nothing hovers. */
  viewOnly: boolean
}

export interface PointerInfo {
  /** A drag or a drawing gesture is under way. */
  dragging: boolean
  pointerType: string
  buttons: number
}

const fine = () => typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches

/** The site feature under a point (local frame), for the tooltip. */
export function siteFeatureAt(features: readonly SiteFeature[], p: Vec2, tol: number): SiteFeature | null {
  const near = (pts: Vec2[]) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]
      const b = pts[i + 1]
      const dx = b[0] - a[0]
      const dy = b[1] - a[1]
      const l2 = dx * dx + dy * dy
      const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0
      if (Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) <= tol) return true
    }
    return false
  }
  // Points and lines first: they sit on top of the areas.
  for (const f of [...features].reverse()) {
    const g = f.geom
    if (g.kind === 'point') {
      const r = f.type === 'tree' ? Math.max((f.canopy ?? 0) / 2, (f.trunk ?? 0) / 2, tol) : tol * 1.5
      if (Math.hypot(p[0] - g.at[0], p[1] - g.at[1]) <= r) return f
    } else if (g.kind === 'line' && near(g.pts)) return f
  }
  for (const f of [...features].reverse()) if (f.geom.kind === 'area' && pointInPolygon(p[0], p[1], f.geom.pts)) return f
  return null
}

export function usePlanFlow(a: PlanFlowArgs) {
  const { plan, level, tool, survey, terrain, S, k, size } = a
  const picking = useFlow(s => s.picking)
  const offer = useFlow(s => s.offer)
  const sidePick = useRetaining(s => s.sidePick)
  const features = useSiteFeatures()
  const phone = usePhone()
  const visitor = !!useContext(LockedFor)
  const sketch = useProjectsState(s => !!s.opened?.survey?.sketch)
  // The questions are about the house: they wait in Design, where it's drawn.
  const drawing = useRouter(s => s.route.kind === 'app' && s.route.area === 'design')
  // The street side is about the block: the Site area's plan asks it too, the first time it's opened.
  // The street question is answered on the plan: the Map covers it, and the Sun tab's card has its place.
  const onSite = useRouter(s => s.route.kind === 'app' && s.route.area === 'site' && s.route.tab !== 'map' && s.route.tab !== 'sun')
  // Both follow the pointer, so neither draws the plan again (src/pointer/liveValue.ts).
  const tip = useLiveValue<{ text: string; x: number; y: number } | null>(null)
  const hover = useLiveValue<{ world: Vec2; sx: number; sy: number } | null>(null)
  const timer = useRef(0)
  const latest = useRef(a)
  useEffect(() => {
    latest.current = a
  })

  useEffect(() => setFlowGround({ survey, natural: terrain.grid }), [survey, terrain])
  useEffect(() => () => window.clearTimeout(timer.current), [])
  // The level being picked for must still exist.
  useEffect(() => {
    if (picking && !levelById(plan, picking.level)) cancelContourPick()
  }, [picking, plan])

  const sideWall: Wall | undefined = sidePick ? plan.walls.find(w => w.id === sidePick) : undefined
  const active = !!picking || !!sideWall

  /** The contours a click can pick: the survey's own, and the finished ground's while they show. */
  const lines: ContourLine[] = useMemo(
    () => [...survey.contours.map(c => ({ z: c.z, pts: c.pts })), ...(a.finished ?? []).map(r => ({ z: r.z, pts: r.pts, finished: true }))],
    [survey, a.finished],
  )
  const contourAt = (world: Vec2) => nearestContour(toSite(world, plan.placement, survey.origin), lines, (fine() ? CONTOUR_PX : CONTOUR_TOUCH_PX) / k)

  const hideTip = () => {
    window.clearTimeout(timer.current)
    tip.set(null)
  }

  /** What the tooltip says about whatever is under a point, or null for nothing. */
  const describe = (world: Vec2, sx: number, sy: number): string | null => {
    const cur = latest.current
    const ground = cur.earth?.result.grid ?? cur.terrain.grid
    const ctx = {
      plan: cur.plan,
      retained: (w: Wall) => (wallLength(w) > 1e-3 ? retainingProfile(w, cur.plan, cur.survey.origin, ground).maxHeight : null),
    }
    const hit = cur.pickAt(world, sx, sy)
    if (hit) return tooltipText(hit, ctx)
    const local = toSite(world, cur.plan.placement, cur.survey.origin)
    const f = siteFeatureAt(features, local, 6 / cur.k)
    if (f) return tooltipText({ type: 'site', item: f }, ctx)
    const c = nearestContour(local, lines, CONTOUR_PX / cur.k)
    if (c) return tooltipText({ type: 'contour', z: c.z, finished: c.finished }, ctx)
    return null
  }

  const move = (world: Vec2, sx: number, sy: number, e: PointerInfo) => {
    if (active) {
      hideTip()
      hover.set({ world, sx, sy })
      return
    }
    hover.set(null)
    // Tooltips: a mouse resting on the plan with Select, never while dragging or drawing.
    hideTip()
    if (a.viewOnly || a.siteActive || tool !== 'select' || e.dragging || e.buttons !== 0 || e.pointerType !== 'mouse' || !fine()) return
    timer.current = window.setTimeout(() => {
      const text = describe(world, sx, sy)
      if (text) tip.set({ text, x: sx, y: sy })
    }, TOOLTIP_DELAY)
  }

  const leave = () => {
    hideTip()
    hover.set(null)
  }

  /** A click while picking: true when it was used. */
  const click = (world: Vec2): boolean => {
    hideTip()
    if (sideWall) {
      // A click on (or right beside) the wall's line is no answer: it's the second click of the
      // double-click that finished the wall, so keep waiting.
      const side = sideOfWall(sideWall, world, SIDE_PICK_CLEAR)
      if (side) {
        stopSidePick()
        const ground = a.earth?.result.grid ?? terrain.grid
        setEarthSide(sideWall.id, side, survey.origin, terrain.grid, retainingProfile(sideWall, plan, survey.origin, ground).maxHeight)
      }
      return true
    }
    if (picking) {
      const c = contourAt(world)
      if (c) pickContour(c.z)
      return true
    }
    return false
  }

  /** Esc stops picking. True when the key was used. */
  const key = (e: KeyboardEvent): boolean => {
    if (e.key !== 'Escape') return false
    hideTip()
    if (sideWall) {
      stopSidePick()
      return true
    }
    if (picking) {
      cancelContourPick()
      return true
    }
    return false
  }

  // ---- what it draws ----
  const path = (pts: Vec2[], close = false) => (pts.length ? `M${pts.map(p => S(p).map(n => n.toFixed(1)).join(' ')).join('L')}${close ? 'Z' : ''}` : '')
  // What follows the pointer (the contour being pointed at, the earth side's arrow) goes on the
  // plan's top sheet, not in the plan: a pointer move then redraws that sheet alone.
  const pointed = (at: { world: Vec2; sx: number; sy: number } | null): ReactNode => {
    if (!at) return null
    if (picking) {
      const c = contourAt(at.world)
      const name = levelById(plan, picking.level)?.name ?? 'this floor'
      return (
        <g className="flow-pick">
          {c && <path className="flow-pick-line" d={path(c.pts.map(p => fromSite(p, plan.placement, survey.origin)))} />}
          <Tag x={at.sx} y={at.sy} size={size} lines={c ? [`RL ${c.z.toFixed(2)}`, forTouch(`Click to put ${name} here`), ...(plan.levels.length > 1 ? [floorMoveWords(plan, picking.level)] : [])] : ['Point at a contour line']} />
        </g>
      )
    }
    const side = sideWall ? sideOfWall(sideWall, at.world, SIDE_PICK_CLEAR) : null
    return sideWall && side ? <EarthSide wall={sideWall} side={side} S={S} k={k} at={[at.sx, at.sy]} size={size} /> : null
  }
  const live = active ? <Following value={hover}>{pointed}</Following> : null

  // The retaining wall the card offers, dashed where it would go, while the card is open.
  const offered = () => {
    if (!offer) return null
    const w = offeredWall(offer.offer, offer.placement, offer.gap)
    return (
      <g className="flow-offer">
        <path className="flow-offer-wall" d={path([w.a, w.b])} style={{ strokeWidth: Math.max(4, w.thickness * k) }} />
        <path className="flow-offer-line" d={path([w.a, w.b])} />
      </g>
    )
  }
  const over = active && offer ? <Following value={hover}>{at => (pointed(at) ? null : offered())}</Following> : offered()

  const html = (
    <>
      <Following value={tip}>
        {at =>
          at && (
            <div className="flow-tip" role="tooltip" style={{ left: Math.min(at.x + 14, size.w - 12), top: at.y + 18 }}>
              {at.text}
            </div>
          )
        }
      </Following>
      {picking && (
        <div className="flow-bar" role="status">
          <span>
            Pick a height line (contour) for <b>{levelById(plan, picking.level)?.name}</b>: {fine() ? 'click' : 'tap'} one to put its floor at that RL.
            {plan.levels.length > 1 && ` ${floorMoveWords(plan, picking.level)}`}
          </span>
          <button type="button" onClick={cancelContourPick}>
            Cancel <kbd>Esc</kbd>
          </button>
        </div>
      )}
      {sideWall && (
        <div className="flow-bar" role="status">
          <span>{fine() ? 'Click' : 'Tap'} the side of the wall the earth is on.</span>
          <button type="button" onClick={stopSidePick}>
            Cancel <kbd>Esc</kbd>
          </button>
        </div>
      )}
      {/* The to-do list is the owner's: someone reading a shared project can answer none of it. */}
      {drawing && !a.siteActive && !picking && !sideWall && !visitor && <QuestionTray plan={plan} level={level} survey={survey} terrain={terrain} phone={phone} viewOnly={a.viewOnly} />}
      {onSite && !a.siteActive && <SiteStreetPrompt survey={survey} terrain={terrain} phone={phone} />}
    </>
  )

  // A sketch block's contours are the app's own, from a rough fall: Pick a contour waits in Design › Levels for who asks.
  const chipAction = sketch ? undefined : (
    <button type="button" className="flow-chip-btn" onClick={() => startContourPick(level)} title={`Click a contour to put this floor at its level. ${floorMoveWords(plan, level)}`}>
      Pick a height line (contour)
    </button>
  )

  return { active, move, leave, click, key, over, live, html, chipAction, hideTip }
}
