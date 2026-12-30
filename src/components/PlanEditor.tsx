import { useCallback, useLayoutEffect, useMemo } from 'react'
import { PlanWords } from '../a11y/PlanWords'
import { PLAN_CANVAS } from '../a11y/planCanvas'
import { ChecksPlanLayer, ChecksPointedLayer } from '../checks/ChecksPlanLayer'
import { DrawingFlags } from './DrawingFlags'
import { DrivewayArrows } from './DrivewayArrows'
import { ContoursKey, FinishedContourLayer } from './FinishedContours'
import { FoldingHint } from './FoldingHint'
import { CornerOffsets, GroundKey, GroundOverlay, GroundReadout, WorksTint } from './GroundOverlay'
import { LevelMenu } from './LevelMenu'
import { RetainingHover, RetainingMarks } from './RetainingMarks'
import { SetbackGuide } from './SetbackGuide'
import { SetbackLines, SetbacksKey } from './SetbackLines'
import { StreetMark } from './StreetMark'
import { SweptPathLayer } from './SweptPathLayer'
import { ZoomButtons } from './ZoomButtons'
import { NAME_LINE_PX, PHONE_LABELS_K, placeName, useLabelDeclutter, wrapWords } from './declutter'
import { ALSO_EARTHWORKS, areaHint } from './planHints'
import { useRestedWhile } from './restedWhile'
import { placeStairLabels, type LabelBox } from './stairLabels'
import { CostsPlanLayer } from '../costs/PlanHighlight'
import { DrainageLayer } from '../drainage/DrainageLayer'
import { PlanHints } from '../guide/PlanHints'
import { pathLength, pointInPolygon, signedArea, type Vec2 } from '../lib/geom'
import { madeContoursText } from '../lib/madeContours'
import { endTyping } from '../nav/keys'
import { tabRoute } from '../nav/route'
import { navigate, useRouter } from '../nav/router'
import { EmptyPlanCard } from '../phone/EmptyPlanCard'
import { KeyChip, PhoneLevelChip } from '../phone/PlanChips'
import { forTouch } from '../phone/words'
import { dormerSides, useDormerPlace } from '../plan/dormers'
import { onNaturalGround, roomFloorNote } from '../plan/floorTypes'
import { memberFootprint, pierFootprint } from '../plan/framing'
import { furnitureName, furnitureToPlan, normDeg } from '../plan/furniture'
import { buildingOutline, planarFaces } from '../plan/geometry'
import { cornerOffsets, floorVsGround, groundAtPlan, isNear, NEAR_FADE, NEAR_HOUSE, nearRings, nearShapes, type NearShapes } from '../plan/groundOverlay'
import { areaKind, areaTopRL, fromSite, isRetaining, pointOnWall, wallDir, wallLength, type Opening, type Stair, type Wall } from '../plan/model'
import { MIN_OPENING, wallClear } from '../plan/openingFit'
import { newStair } from '../plan/ops'
import { TURN_STEP } from '../plan/placement'
import { hasLowSide, hasRoofMarkers, roofSide } from '../plan/roof'
import { stairLayout, stairMeetsNoFloor, stairPlanTag } from '../plan/stairs'
import { isOpeningTool, usePlan } from '../plan/store'
import { faceWord, FLIP_KEY } from '../plan/wallFace'
import { PlanCanvas } from '../plancanvas/PlanLayer'
import { ScaleBar } from '../planedit/ScaleBar'
import { SnapMarker } from '../planedit/SnapMarker'
import { planAim } from '../planedit/aim'
import { near } from '../planedit/corners'
import { planDrags } from '../planedit/drags'
import type { PlanEnv } from '../planedit/env'
import { planGrabbing } from '../planedit/grabbing'
import { planHandles } from '../planedit/handles'
import { DRIVEWAY_HINT, EARTH_SELECT_HINT, GUARDED_HINT, HINTS, PLACE_SELECT_HINT, ROOF_HINTS, VIEW_HINT } from '../planedit/hints'
import { planMoving } from '../planedit/moving'
import { AREA_NAME_CHARS, cornerAverage, nameSpans } from '../planedit/names'
import { planPlacing } from '../planedit/placing'
import { planPress } from '../planedit/press'
import { planRelease } from '../planedit/release'
import { planSymbols, STAIR_MARK_OFF } from '../planedit/symbols'
import { useDraft } from '../planedit/useDraft'
import { useDrawStep } from '../planedit/useDrawStep'
import { useHand } from '../planedit/useHand'
import { usePlanKeys } from '../planedit/usePlanKeys'
import { usePlanScene } from '../planedit/usePlanScene'
import { usePlanState, type PlanEditorProps } from '../planedit/usePlanState'
import { usePlanTools } from '../planedit/usePlanTools'
import { useStackNote } from '../planedit/useStackNote'
import { useViewport } from '../planedit/useViewport'
import { useWallRun } from '../planedit/useWallRun'
import { SnapKey } from '../pointer/PlanGrid'
import { dragDraws, PAN_WHILE_DRAWING } from '../pointer/dragDraw'
import { openingGapDims } from '../pointer/openingGaps'
import { FREE_KEY } from '../pointer/snapping'
import { typedLabel } from '../pointer/typedEntry'
import { mm } from '../shell/format'
import { lazily } from '../shell/lazily'
import { goGround } from '../shell/parts'
import { DrawingsKey } from '../site/DrawingsKey'
import { SketchKey } from '../sketch/SketchPanel'
import { spanDone, spanStart } from '../speed/readout'
import { ShadowPlanLayer, ShadowsKey } from '../sun/ShadowPlan'

// Best spot on the block (src/bestspot) brings its search with it: fetched when the Key is first
// opened or a search has a result to draw (src/shell/lazily.tsx).
const BestSpotLayer = lazily(() => import('../bestspot/BestSpotPlan').then(m => m.BestSpotLayer), null)
const BestSpotKey = lazily(() => import('../bestspot/BestSpotPlan').then(m => m.BestSpotKey), null)

/** From a plan that only reads the house to Design › Plan, with what's selected still selected. */
function toDesign() {
  const r = useRouter.getState().route
  if (r.kind === 'app') navigate({ ...tabRoute(r, 'design', 'plan'), view: 'plan' })
}
/** Review's checks are fixed on Design › Ground as often as anywhere (FL-20): its Cut and fill, on the plan; a selected retaining wall on Retaining walls. */
function toEarthworks() {
  const r = useRouter.getState().route
  if (r.kind !== 'app') return
  const wall = r.sel && usePlan.getState().plan?.walls.some(w => w.id === r.sel && isRetaining(w))
  goGround(wall ? 'retaining' : 'levelling')
}

export function PlanEditor(props: PlanEditorProps) {
  const { survey, terrain, showGround, onShowGroundChange, setbacksSwitch } = props
  // Timed for the speed readout while it's on (src/speed/readout.ts).
  const drawStart = spanStart()
  useLayoutEffect(() => spanDone('Plan drawn', drawStart))
  const now = usePlanState(props)
  const hand = useHand(now.draftKey)
  const draft = useDraft(now.draftKey)
  const scene = usePlanScene(now, hand.dragKind)
  const screen = useViewport(now, hand, scene)
  const handles = planHandles(scene, screen)
  const symbols = planSymbols(now, scene, screen)
  const aim = planAim(now, hand, draft, scene, screen)
  const run = useWallRun(now, draft)
  const tools = usePlanTools({ now, hand, scene, screen, handles, symbols, aim, run })
  const env: PlanEnv = { now, hand, draft, scene, screen, handles, symbols, aim, run, tools }
  const placing = planPlacing(env)
  const noteStack = useStackNote(now.selection)
  const drags = planDrags(env, placing)
  const grabbing = planGrabbing(env, noteStack)
  const press = planPress(env, placing, drags, grabbing)
  const onPointerMove = planMoving(env, drags)
  const { onPointerUp, onPointerCancel } = planRelease(env, placing, drags, press, noteStack)
  usePlanKeys(env, placing, drags)
  useDrawStep(env)
  const {
    area, areaDefault, askingStreet, byFace, earth, frame, groundTabs, group, guarded, houseLocked, inDesign, isSel, level, movingEnd, newRetaining, noFloor, notice,
    onPlaceTab, onRetainingTab, openingDefaults, plan, readsHouse, retainingThickness, roofMode, selection, sketchMode, stairDefaults, streetEdge, streetHover, streetPicked,
    surveyed, tabOpen, tool, touch, viewOnly, wallChanged, wallFace, wallHover, wallMode, wallStyle, worksTab,
  } = now
  const { box, cursor, drag, dragKind, groundPin, hoverOpening, pointer, setCursor, setHoverOpening, setPointer } = hand
  const { areaPts, chain, stairStart, typed } = draft
  const {
    arrivingStairs, calmPlan, changeFinished, contours, earthWords, faces, finishedOn, furniture, gesturing, ghostLevels, ghostStairs, ground, groundOn, grounded, houseless,
    isLowest, levelMenu, levelRL, planContourLines, polys, roofShapes, roofs, roomShapes, selFurniture, selWall, setSketchShown, setbacks, siteLayer, sketchShown, spotDrawn,
    stairs, subfloor, underlay, wallOutlines, walls, works,
  } = scene
  const { S, W, fitView, k, path, rho, setAround, setView, settle, size, svgRef, v, viewSig } = screen
  const { houseTurnHandle, roofMarkers, turnHandle } = handles
  const { dimLabel, furnitureShape, gapMarks, liveDim, openingSymbol, outlineDims, stairSymbol, streetLine, tag } = symbols
  const { faceSide, ghost, stairAngle, typedEnd } = aim
  const { brush, comments, flow, habits, ld, mn, rectRoom, sections, site, sk, strip, tm } = tools
  const { onDoubleClick } = placing

  // Review and Share on a computer say the house is changed in Design, with the way there.
  const readHint =
    area !== null && readsHouse && !touch?.phone ? (
      <>
        {areaHint(area, tabOpen, surveyed)}{' '}
        <button type="button" className="link" onClick={toDesign}>
          Go to Design
        </button>
        {area && ALSO_EARTHWORKS.has(area) && (
          <>
            {' · '}
            <button type="button" className="link" onClick={toEarthworks}>
              Go to Ground
            </button>
          </>
        )}
      </>
    ) : null
  // One thing at a time: the next-step tip waits while the street question is up.

  // ---- rendering ----
  // Labels that would pile up hide the lower of each pair; a phone zoomed out drops the small numbers (C20).
  useLabelDeclutter(svgRef, !!touch?.phone && k < PHONE_LABELS_K, gesturing)
  // Worked out when the rooms or the view change, not on every pointer move (as lag-06).
  const roomNames = useMemo(
    () =>
      new Map(
        roomShapes.map(({ room, shape }) => {
          const [x, y] = S(room.at)
          const { lines, x: at } = placeName(room.name, shape ? shape.inner.map(S) : null, [x, y])
          return [room.id, { x: at, y, lines, whole: wrapWords(room.name, AREA_NAME_CHARS) }]
        }),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [roomShapes, viewSig],
  )

  /** Length and bearing of the side being drawn, the typed length, and the running total. */
  const drawingTag = (a: Vec2, b: Vec2, before: Vec2[]) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    const angle = ((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI + 360) % 360
    const lines = [typed ? typedLabel(typed) : `${mm(len)} mm  ${angle.toFixed(0)}°`]
    // Drawn by a face, the length is that face's: say so.
    if (byFace && before === chain) lines.push(`along the ${faceWord(wallFace)}`)
    if (before.length > 1) lines.push(`Total ${mm(pathLength(before) + len)} mm`)
    // Snapped to another level's faint wall: say whose, as the snap marker alone didn't.
    if (cursor?.on) lines.push(`to the ${cursor.on}`)
    return tag(b, lines)
  }

  /**
   * A first wall drawn by a face: an arrow off the face's middle to the side the wall goes, until
   * the run turns and its turn decides. H, or the Wall card's Flip side, flips it.
   */
  const faceMarker = (a: Vec2, b: Vec2, side: number) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (len * v.k < 40) return null
    const m: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    const out: Vec2 = [(-(b[1] - a[1]) / len) * side, ((b[0] - a[0]) / len) * side]
    const [mx, my] = S(m)
    const q = S([m[0] + out[0], m[1] + out[1]])
    const ux = (q[0] - mx) / v.k
    const uy = (q[1] - my) / v.k
    const r = wallStyle.thickness * v.k + 10
    const tip: Vec2 = [mx + ux * (r + 10), my + uy * (r + 10)]
    const base: Vec2 = [mx + ux * r, my + uy * r]
    const wing = (s: number): Vec2 => [base[0] - uy * 6 * s, base[1] + ux * 6 * s]
    return (
      <g className="face-side" aria-hidden="true">
        <path d={`M${wing(1)[0]} ${wing(1)[1]}L${tip[0]} ${tip[1]}L${wing(-1)[0]} ${wing(-1)[1]}z`} />
        <text x={tip[0] + ux * 8} y={tip[1] + uy * 8 + 4} textAnchor={Math.abs(ux) < 0.3 ? 'middle' : ux > 0 ? 'start' : 'end'}>
          {touch?.phone ? 'Wall this side' : `Wall this side · ${FLIP_KEY} flips`}
        </text>
      </g>
    )
  }

  /** The opening that a click would add, with how far it sits from each end of the wall. */
  const openingHover = (w: Wall, at: number, kind: Opening['kind']) => {
    // Kept clear of the walls that turn off its ends, and narrowed to fit, exactly as the click will place it (addOpening; draw-14).
    const run = wallClear(walls, w)
    const width = Math.min(openingDefaults[kind].width, run.to - run.from)
    if (width < MIN_OPENING) return null
    const offset = Math.min(Math.max(at, run.from + width / 2), run.to - width / 2)
    return (
      <g>
        {openingSymbol({ id: 'hover', wall: w.id, kind, offset, ...openingDefaults[kind], width, flipHinge: false, flipSwing: false }, w, true)}
        {openingGapDims(walls, w, { offset, width }, liveDim, 'hover')}
      </g>
    )
  }

  // The roof a dormer is being placed on, by a click on one of its sides.
  const dormerPlacing = useDormerPlace(s => s.roof)

  // Setbacks while drawing or dragging walls (U4). Each click puts its wall on the plan, so what's
  // still a draft is the wall to the pointer.
  const guideOn = !viewOnly && survey.boundary.length >= 3 && (tool === 'wall' || dragKind === 'wall' || dragKind === 'joint' || dragKind === 'move' || dragKind === 'group')
  const guideDrawing = (() => {
    if (!guideOn || tool !== 'wall' || !chain.length || !cursor) return []
    const a = chain[chain.length - 1]
    const b = typedEnd(a, cursor.p)
    return b ? [{ a, b, half: wallStyle.thickness / 2 }] : []
  })()

  const previewWall = (() => {
    if ((tool !== 'wall' && tool !== 'retaining') || !chain.length || !cursor) return null
    const a = chain[chain.length - 1]
    const b = typedEnd(a, cursor.p)
    if (!b) return null
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    const d: Vec2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len]
    const half = (tool === 'retaining' ? retainingThickness : wallStyle.thickness) / 2
    const n: Vec2 = [-d[1] * half, d[0] * half]
    // Drawn by a face, the line drawn is that face and the wall lies wholly to one side of it.
    const side = byFace ? faceSide([...chain, b]) : 0
    const [lo, hi] = byFace ? (side > 0 ? [0, 2] : [-2, 0]) : [-1, 1]
    const poly: Vec2[] = [
      [a[0] + n[0] * lo, a[1] + n[1] * lo],
      [b[0] + n[0] * lo, b[1] + n[1] * lo],
      [b[0] + n[0] * hi, b[1] + n[1] * hi],
      [a[0] + n[0] * hi, a[1] + n[1] * hi],
    ]
    return (
      <g>
        <path className={`wall preview${tool === 'retaining' ? ' retaining' : ''}`} d={path(poly)} />
        {byFace && <path className="chain" d={path([a, b], false)} />}
        {byFace && chain.length === 1 && faceMarker(a, b, side)}
        {drawingTag(a, b, chain)}
      </g>
    )
  })()

  // An area or roof outline being drawn: its sides so far, and the side to the pointer.
  const outlinePreview = (() => {
    if ((tool !== 'area' && tool !== 'roof') || !areaPts.length) return null
    const a = areaPts[areaPts.length - 1]
    const b = cursor ? typedEnd(a, cursor.p) : null
    return (
      <g>
        <path className={tool === 'roof' ? 'roof-draft' : 'area drawing'} d={path(b ? [...areaPts, b] : areaPts, false)} />
        {areaPts.slice(1).map((p, i) => liveDim(areaPts[i], p, 0, `draft-${i}`))}
        {b && drawingTag(a, b, areaPts)}
      </g>
    )
  })()

  const lone = chain.length === 1 ? chain[0] : areaPts.length === 1 ? areaPts[0] : null
  const firstCorner = lone && (!cursor || near(cursor.p, lone)) ? lone : null

  /**
   * A stair's words: UP or DN whenever the stair is wide enough on screen to read it and, with
   * room, how many risers and the level it takes you to; and a flag on one that meets no floor.
   * They are drawn over the walls, so no wall cuts through them, and sit clear of the walls where
   * there is room (stairMarks, below; overlap-13).
   */
  const stairWords = (st: Stair, arriving = false) => {
    const key = `${st.id}${arriving ? '-arriving' : ''}`
    const m = stairMarks.get(key)
    const nowhere = !arriving && stairMeetsNoFloor(plan, st)
    if (!m && !nowhere) return null
    const walk = stairLayout(st).walk
    const [fx, fy] = S(walk[walk.length - 1])
    return (
      <g key={key} className="stair-words">
        {m && (
          <text className="stair-label" x={m.mark[0]} y={m.mark[1]} textAnchor="middle" dominantBaseline="middle">
            {arriving ? 'DN' : 'UP'}
          </text>
        )}
        {m?.note && (
          <text className="stair-dest" x={m.note[0]} y={m.note[1]} textAnchor="middle" dominantBaseline="middle">
            {m.tag}
          </text>
        )}
        {nowhere && (
          <text className="stair-flag" x={fx} y={fy - 10} textAnchor="middle">
            Meets no floor
          </text>
        )}
      </g>
    )
  }

  const stairPreview = (() => {
    if (tool !== 'stair' || !stairStart || !cursor) return null
    const angle = stairAngle(stairStart, cursor.p, cursor.kind === 'free')
    if (angle === null) return null
    const st: Stair = { ...newStair(plan, level, stairStart, angle, stairDefaults), id: 'preview' }
    // How far the stair runs, and how wide it is overall, measured square to its direction.
    const L = stairLayout(st)
    const t = (angle * Math.PI) / 180
    const along = L.outline.map(p => (p[0] - stairStart[0]) * Math.cos(t) + (p[1] - stairStart[1]) * Math.sin(t))
    const across = L.outline.map(p => -(p[0] - stairStart[0]) * Math.sin(t) + (p[1] - stairStart[1]) * Math.cos(t))
    const span = (v: number[]) => Math.max(...v) - Math.min(...v)
    return (
      <g>
        {stairSymbol(st, false, true)}
        {tag(cursor.p, [`${mm(span(along))} × ${mm(span(across))} mm  ${angle.toFixed(0)}°`, `${L.risers} risers`])}
      </g>
    )
  })()

  const northDeg = plan.placement.rotation - (rho * 180) / Math.PI

  // The tint keeps to the house and what's being drawn, fading out NEAR_HOUSE metres past them.
  // What's being drawn is its clicked corners, not the line to the pointer: the tint is part of the
  // plan's own drawing, and nothing in that changes while the pointer only moves (or rests).
  // (Worked out, and written out to compare, when one of those changes: not on every pointer move, lag-06.)
  const tinted = !!ground
  const nearHouse = useMemo(() => {
    if (!tinted) return null
    const drafts: Vec2[][] = tool === 'wall' ? [chain] : tool === 'area' || tool === 'roof' ? [areaPts] : []
    return nearShapes(plan, level, id => (id === level ? buildingOutline(faces).outlines : buildingOutline(planarFaces(plan.walls.filter(w => w.level === id))).outlines), drafts)
  }, [tinted, plan, level, faces, tool, chain, areaPts])
  const nearJson = useMemo(() => (nearHouse ? JSON.stringify(nearHouse) : ''), [nearHouse])
  // Each step of the fade, as rings in the plan frame: worked out again only when what the tint keeps near changes.
  const nearKey = useRestedWhile(nearJson, gesturing)
  const nearFade = useMemo(
    () => (nearKey ? nearRings(JSON.parse(nearKey) as NearShapes, NEAR_FADE.map(f => f.to * NEAR_HOUSE)) : null),
    [nearKey],
  )

  // The survey's contours and the tint's fade as path data: the same until the view or what they
  // are drawn from changes, so a drag or a pointer move doesn't write them out again.
  const contourPaths = useMemo(
    () => ({ minor: underlay.minor.map(s => path(s, false)).join(''), major: underlay.major.map(s => path(s, false)).join('') }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [underlay, viewSig],
  )
  const nearPaths = useMemo(
    () => nearFade && nearFade.map(rings => rings.map(r => path(r)).join('')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nearFade, viewSig],
  )

  // What the ground tint is handed, the same from one drawing to the next while the view, the
  // house and the block stay as they are, so the tint and its label aren't worked out again as
  // the pointer moves (lag-06). S reads only the view.
  const placement = plan.placement
  const origin = survey.origin
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tintToScreen = useCallback((p: Vec2) => S(fromSite(p, placement, origin)), [viewSig, placement, origin])
  const tintWithin = useCallback((p: Vec2) => !nearHouse || isNear(fromSite(p, placement, origin), nearHouse, NEAR_HOUSE * 0.8), [nearHouse, placement, origin])
  const tintAvoid = useCallback(
    (p: Vec2) => {
      const q = fromSite(p, placement, origin)
      return [...faces.filter(f => f.area > 0), ...plan.areas].some(f => pointInPolygon(q[0], q[1], f.pts))
    },
    [faces, plan.areas, placement, origin],
  )

  // Where each stair's UP or DN and its note sit: just off the step you start on, and clear of
  // this level's walls where that would put them on one (src/components/stairLabels.ts). Worked
  // out again only when the stairs, the walls or the view change, never as the pointer moves.
  const stairMarks = useMemo(() => {
    const out = new Map<string, { mark: Vec2; note: Vec2 | null; tag: string | null }>()
    // A label lies on a wall when any point of it does (looked at every few pixels).
    const blocked = (b: LabelBox) => {
      const nx = Math.max(1, Math.ceil(b.w / 6))
      for (let i = 0; i <= nx; i++)
        for (let j = 0; j <= 2; j++) {
          const p = W(b.x - b.w / 2 + (b.w * i) / nx, b.y - b.h / 2 + (b.h * j) / 2)
          if (wallOutlines.some(poly => pointInPolygon(p[0], p[1], poly))) return true
        }
      return false
    }
    const place = (st: Stair, arriving: boolean) => {
      if (st.width * k <= 14) return
      const L = stairLayout(st)
      const walk = arriving ? [...L.walk].reverse() : L.walk
      const a = S(walk[0])
      const b = S(walk[1])
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      const tag = st.width * k > 34 ? stairPlanTag(plan, st, arriving) : null
      out.set(`${st.id}${arriving ? '-arriving' : ''}`, { ...placeStairLabels(a, [(a[0] - b[0]) / l, (a[1] - b[1]) / l], STAIR_MARK_OFF * k, tag, blocked), tag })
    }
    for (const st of arrivingStairs) place(st, true)
    for (const st of stairs) place(st, false)
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stairs, arrivingStairs, wallOutlines, plan, viewSig])

  // How far the floor is above the ground at the corners being drawn or dragged: walls, and slabs and
  // decks being reshaped, from their own top. A new area's top comes from the ground once it's closed.
  const corners = ((): { pts: Vec2[]; closed: boolean; atPointer: boolean; rl: number } | null => {
    if (!groundOn) return null
    const built = (kind: string) => kind === 'slab' || kind === 'deck'
    const drawn = tool === 'wall' ? chain : []
    if (drawn.length) {
      const end = cursor && typedEnd(drawn[drawn.length - 1], cursor.p)
      return { pts: end ? [...drawn, end] : drawn, closed: false, atPointer: !!end, rl: levelRL }
    }
    if ((dragKind === 'wall' || dragKind === 'joint') && selWall) return { pts: [selWall.a, selWall.b], closed: false, atPointer: false, rl: levelRL }
    const a = dragKind === 'areaVertex' && !group && selection?.type === 'area' ? plan.areas.find(x => x.id === selection.id) : undefined
    return a && built(areaKind(a)) ? { pts: a.pts, closed: true, atPointer: false, rl: areaTopRL(plan, a) } : null
  })()
  const probe = cursor?.p ?? pointer
  const probeGround = probe ? groundAtPlan(probe, plan.placement, survey, terrain.grid) : null
  const pinGround = groundPin && viewOnly ? groundAtPlan(groundPin, plan.placement, survey, terrain.grid) : null
  const fitButton = (
    <button
      className="secondary"
      onClick={() => {
        setAround(null)
        setView(fitView())
        settle()
      }}
    >
      Fit to view
    </button>
  )

  return (
    <div className={`plan-editor${viewOnly ? ' view-only' : ''}${askingStreet && streetHover !== null ? ' street-hover' : ''}`}>
      <PlanWords plan={gesturing ? calmPlan : plan} level={level} changes={!viewOnly} earth={earthWords} />
      <svg
        ref={svgRef}
        {...PLAN_CANVAS}
        className={`plan-svg tool-${tool}${site.active ? ' site-tool' : ''}${flow.active || sections.active || (brush.active && !brush.painting) ? ' flow-picking' : ''}${brush.painting ? ' grade-brush' : ''}`}
        // A box in the card being typed in keeps its value before the press acts (panels-01), so
        // the value goes to what it was typed for, not to what the press picks, and a drag starts
        // from the plan with it: React draws that change before onPointerDown runs. A finger's waits
        // for its tap (fingerTap).
        onPointerDownCapture={e => {
          if (e.pointerType !== 'touch') endTyping()
        }}
        onPointerDown={press.onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={touch ? onPointerCancel : undefined}
        onPointerLeave={() => {
          flow.leave()
          if (!drag.current) setCursor(null)
          setHoverOpening(null)
          setPointer(null)
        }}
        onDoubleClick={onDoubleClick}
        onContextMenu={e => e.preventDefault()}
      >
        <defs>
          <pattern id="piers-hatch" patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(45)">
            <rect width="7" height="7" fill="#f4efe4" />
            <line x1="0" y1="0" x2="0" y2="7" stroke="#ddd2bd" strokeWidth="2" />
          </pattern>
          <pattern id="retaining-hatch" patternUnits="userSpaceOnUse" width="5" height="5" patternTransform="rotate(45)">
            <rect width="5" height="5" fill="#cbbfa8" />
            <line x1="0" y1="0" x2="0" y2="5" stroke="#8a7a62" strokeWidth="1.6" />
          </pattern>
        </defs>
        {/* Site: the block's fill goes under a drawing or the aerial photo laid on it, so they show inside the block, where they are traced (site-05) */}
        <path className="site-fill" d={path(underlay.boundary)} />
        {site.backdrop}
        <path className="site-boundary" d={path(underlay.boundary)} />
        {/* The street side, once it's set: "Street" outside the side that faces it. */}
        {!askingStreet && streetEdge !== undefined && <StreetMark pts={underlay.boundary.map(S)} edge={streetEdge} />}
        {askingStreet &&
          frame &&
          // A phone answers the street question in View (PH-15), so the side picked shows there too.
          (!viewOnly || touch?.phone) &&
          streetPicked !== null &&
          streetPicked !== undefined &&
          streetLine(streetPicked, true)}
        {planContourLines ? (
          <FinishedContourLayer contours={planContourLines} S={S} viewKey={viewSig} />
        ) : (
          <>
            <path className="contour-minor" d={contourPaths.minor} />
            <path className="contour-major" d={contourPaths.major} />
            {underlay.labels.map((l, i) => {
              const [x, y] = S(l.p)
              return (
                <text key={i} className="contour-label" x={x} y={y}>
                  {l.text}
                </text>
              )
            })}
          </>
        )}

        {site.under}
        {brush.under}

        {/* The house's shadows on 21 June, when the key's switch is on (src/sun) */}
        <ShadowPlanLayer plan={plan} survey={survey} terrain={terrain} earth={earth ?? null} toScreen={p => S(fromSite(p, plan.placement, survey.origin))} />

        {/* Best spot on the block: its heat map and the spot being shown (src/bestspot) */}
        {spotDrawn && <BestSpotLayer plan={plan} survey={survey} toScreen={p => S(fromSite(p, plan.placement, survey.origin))} />}

        {/* The site layer: retaining walls drawn on other levels */}
        <g className="site-layer">
          {siteLayer.walls.map(w => {
            const p = siteLayer.polys.get(w.id)
            return p ? (
              <path key={w.id} className="wall retaining other-level" d={path(p)}>
                <title>Retaining wall on {siteLayer.names.get(w.level)}: click to change it there</title>
              </path>
            ) : null
          })}
        </g>

        {/* Outdoor areas: on the ground, so the same whichever level is showing */}
        {plan.areas
          .map(a => {
            const sel = isSel('area', a.id)
            const c = cornerAverage(a.pts)
            const [x, y] = S(c)
            // An area under the house (a slab, a deck under a room) leaves its name to the rooms, until it's selected.
            const name = wrapWords(a.name, AREA_NAME_CHARS)
            const underRoom = !sel && faces.some(f => f.area > 0 && pointInPolygon(c[0], c[1], f.pts))
            return (
              <g key={a.id}>
                <path className={`area kind-${areaKind(a)}${sel ? ' selected' : ''}`} d={path(a.pts)} />
                {!underRoom && (
                  <g className="area-label">
                    <text className="room-name" x={x} y={y - 7 - (name.length - 1) * NAME_LINE_PX} textAnchor="middle">
                      {nameSpans(name, x)}
                    </text>
                    <text className="room-area" x={x} y={y + 9} textAnchor="middle">
                      {Math.abs(signedArea(a.pts)).toFixed(2)} m²
                    </text>
                  </g>
                )}
                {sel && !group && !viewOnly && tool === 'select' && a.pts.map((p, i) => <circle key={i} className="handle" cx={S(p)[0]} cy={S(p)[1]} r={5} />)}
              </g>
            )
          })}

        {/* Rooms */}
        {roomShapes.map(({ room, shape }) =>
          shape ? (
            <path key={room.id} className={`room-fill${onNaturalGround(plan, room) ? ' piers' : ''}`} d={path(shape.inner)} />
          ) : null,
        )}

        {/* Other levels, faint, for lining up and snapping to: over the rooms' fill, or only what lies outside the house would show (journey-18) */}
        {ghostLevels.map(g => (
          <g key={g.id} className="level-ghost" opacity={g.opacity}>
            {g.polys.map((p, i) => (
              <path key={i} className="wall ghost" d={path(p)} />
            ))}
          </g>
        ))}
        {ghostStairs.map((g, i) => (
          <g key={i} opacity={g.opacity}>
            {g.stairs.map(st => stairSymbol(st, true))}
          </g>
        ))}

        {/* A floor on piers' framing, when its level shows it: joists over bearers over piers, under everything else */}
        {subfloor && (
          <g className="subfloor" aria-hidden="true">
            {subfloor.piers.map((p, i) => (
              <path key={`p${i}`} className="sub-pier" d={path(pierFootprint(p))} />
            ))}
            {subfloor.bearers.map((m, i) => (
              <path key={`b${i}`} className="sub-bearer" d={path(memberFootprint(m))} />
            ))}
            {subfloor.joists.map((m, i) => (
              <path key={`j${i}`} className="sub-joist" d={path([m.a, m.b], false)} />
            ))}
          </g>
        )}

        {/* Stairs coming up through this floor: the hole in it, over the rooms' fill */}
        <g className="arriving-stairs">{arrivingStairs.map(st => stairSymbol(st, false, false, true))}</g>

        {works && <WorksTint overlay={works} toScreen={p => S(fromSite(p, plan.placement, survey.origin))} />}
        {ground && !works && (
          <GroundOverlay near={nearPaths} within={tintWithin} overlay={ground} toScreen={tintToScreen} size={size} subtle={!isLowest} avoid={tintAvoid} />
        )}

        {habits.under}
        {/* Garden beds and paths, on the ground */}
        {ld.under}
        {/* Sketch lines: thin and dashed, under everything built */}
        {sk.under}

        {/* Stairs */}
        {stairs.map(st => stairSymbol(st))}

        {/* Furniture */}
        {furniture.map(f => furnitureShape(f, isSel('furniture', f.id) ? ' selected' : ''))}

        {/* Walls */}
        {walls.map(w => {
          const p = polys.get(w.id)
          if (!p) return null
          const sel = isSel('wall', w.id)
          return <path key={w.id} className={`wall ${w.kind}${sel ? ' selected' : ''}`} d={path(p)} />
        })}

        {/* Openings */}
        {plan.openings.map(o => {
          const w = walls.find(x => x.id === o.wall)
          return w ? openingSymbol(o, w) : null
        })}
        {/* The selected door or window: how far it is from each corner of its wall, as its card's two boxes say */}
        {!group &&
          selection?.type === 'opening' &&
          plan.openings.filter(o => o.id === selection.id).map(o => {
            const w = walls.find(x => x.id === o.wall)
            return w ? <g key={`gaps-${o.id}`}>{openingGapDims(walls, w, o, liveDim, 'sel')}</g> : null
          })}

        {/* Roofs: under the plan's words, so a room's name or a wall's length breaks a roof line instead of being struck through by it (draw-06) */}
        {roofShapes.map(({ roof: r, g }) => (
          <g key={r.id} className={`roof${isSel('roof', r.id) ? ' selected' : ''}${g.error ? ' broken' : ''}`}>
            <path className="roof-outline" d={path(g.outline)} />
            <path className="roof-lines" d={g.lines.map(l => path(l, false)).join('')} />
          </g>
        ))}

        {/* Stairs' UP and DN, their notes and flags: over the walls, so no wall cuts through them */}
        {arrivingStairs.map(st => stairWords(st, true))}
        {stairs.map(st => stairWords(st))}

        {/* Wall lengths */}
        {walls.map(w => {
          // External wall lengths go on the outside of the building, internal ones on their left.
          const off = w.thickness / 2 + 12 / k
          const d = wallDir(w)
          const mid = pointOnWall(w, wallLength(w) / 2)
          const probe: Vec2 = [mid[0] - d[1] * off, mid[1] + d[0] * off]
          const inside = faces.some(f => f.area > 0 && pointInPolygon(probe[0], probe[1], f.pts))
          // Lengths are in mm (the scale bar says so); the selected wall's says it too.
          const text = isSel('wall', w.id) ? `${mm(wallLength(w))} mm` : mm(wallLength(w))
          return habits.dimLabel(w, dimLabel(w.a, w.b, w.kind === 'external' && inside ? -off : off, text, `dim-${w.id}`))
        })}

        {/* Room labels */}
        {roomShapes.map(({ room, shape, sameAs }) => {
          const sel = isSel('room', room.id)
          // A name is never wider than its room; the selected one is written whole, over the rest (PH-16, overlap-15).
          const { x, y, lines, whole } = roomNames.get(room.id)!
          const written = sel ? whole : lines
          return (
            <g key={`label-${room.id}`} className={`room-label${sel ? ' selected' : ''}`}>
              <text className="room-name" x={x} y={y - 7 - (written.length - 1) * NAME_LINE_PX} textAnchor="middle">
                {written.join(' ') !== room.name && <title>{room.name}</title>}
                {nameSpans(written, x)}
              </text>
              <text className={`room-area${shape && sameAs === undefined ? '' : ' open'}`} x={x} y={y + 9} textAnchor="middle">
                {sameAs !== undefined ? `same space as ${sameAs}` : shape ? `${shape.area.toFixed(2)} m²` : 'not enclosed'}
              </text>
              {roomFloorNote(plan, room) && (
                <text className="room-area" x={x} y={y + 23} textAnchor="middle">
                  {roomFloorNote(plan, room)}
                </text>
              )}
            </g>
          )
        })}

        {/* Side lengths of outdoor areas, while drawing them or when one is selected */}
        {plan.areas
          .filter(a => tool === 'area' || (!group && selection?.type === 'area' && selection.id === a.id))
          .map(a => (
            <g key={`${a.id}-dims`}>{outlineDims(a.pts, `${a.id}-dim`)}</g>
          ))}

        {/* The selected roof's side lengths, past its end markers where those show (below) */}
        {roofShapes.map(({ roof: r, g }) => {
          if (!isSel('roof', r.id) || g.outline.length <= 2) return null
          const marked = !viewOnly && tool === 'select' && !group && hasRoofMarkers(r)
          const markers = marked ? roofMarkers(r).flatMap((at, i) => (roofSide(r, i) === 'eaves' ? [{ at, r: hasLowSide(r) && r.lowEdge === i ? 13 : 9 }] : [])) : []
          return <g key={`${r.id}-dims`}>{outlineDims(g.outline, `${r.id}-dim`, markers)}</g>
        })}
        {roofs
          .filter(r => !viewOnly && tool === 'select' && !group && selection?.type === 'roof' && selection.id === r.id)
          .map(r => (
            <g key={`${r.id}-handles`}>
              {/* Placing a dormer: the sides it can stand on, to click (src/plan/dormers.ts). */}
              {dormerPlacing === r.id &&
                dormerSides(plan, r).map(d => {
                  const a = S(r.pts[d.id])
                  const b = S(r.pts[(d.id + 1) % r.pts.length])
                  return <path key={`ds-${d.id}`} className="dormer-side" d={`M${a[0]} ${a[1]}L${b[0]} ${b[1]}`} />
                })}
              {hasRoofMarkers(r) &&
                roofMarkers(r).map((m, i) => {
                  // A side against a storey has no end or low side to choose.
                  if (roofSide(r, i) !== 'eaves') return null
                  const [x, y] = S(m)
                  const low = hasLowSide(r)
                  const on = low ? r.lowEdge === i : !!r.gables[i]
                  const label = low ? (on ? 'low' : '') : on ? 'G' : 'H'
                  return (
                    <g key={i} className={`roof-marker${on ? ' on' : ''}`}>
                      <circle cx={x} cy={y} r={low && on ? 13 : 9} />
                      <text x={x} y={y} textAnchor="middle" dominantBaseline="central">
                        {label}
                      </text>
                    </g>
                  )
                })}
              {r.pts.map((p, i) => (
                <circle key={i} className="handle" cx={S(p)[0]} cy={S(p)[1]} r={5} />
              ))}
            </g>
          ))}

        {/* Setbacks: the house's distance to each side of the block */}
        {setbacks.length > 0 && <SetbackLines dims={setbacks} toScreen={p => S(fromSite(p, plan.placement, survey.origin))} />}

        {/* Distances from furniture to the walls, and the handle that turns it */}
        {!ghost && gapMarks(selFurniture)}
        {selFurniture && !ghost && !viewOnly && (tool === 'select' || tool === 'furniture') && (
          <g className="turn-handle">
            <path d={path([furnitureToPlan(selFurniture, [0, -selFurniture.depth / 2]), turnHandle(selFurniture)], false)} />
            <circle cx={S(turnHandle(selFurniture))[0]} cy={S(turnHandle(selFurniture))[1]} r={6} />
          </g>
        )}
        {(() => {
          const h = houseTurnHandle()
          if (!h) return null
          return (
            <g className="turn-handle house-turn">
              <path d={`M${h.at[0]} ${h.at[1]}L${h.handle[0]} ${h.handle[1]}`} />
              <circle cx={h.handle[0]} cy={h.handle[1]} r={7}>
                <title>{`Drag to turn the house: ${TURN_STEP}° steps, square to the block near a side, ${FREE_KEY} for any angle`}</title>
              </circle>
            </g>
          )
        })()}

        {/* Retaining walls: how much the selected or new one holds back, and a flag on tall ones */}
        <RetainingMarks
          plan={plan}
          walls={walls}
          origin={survey.origin}
          ground={earth?.result.grid ?? terrain.grid}
          show={selWall?.id ?? newRetaining}
          toScreen={S}
          k={k}
          tags={onRetainingTab}
          changed={wallChanged}
        />

        {/* Selected wall handles, which only Select drags */}
        {selWall &&
          !viewOnly &&
          tool === 'select' &&
          [selWall.a, selWall.b].map((p, i) => <circle key={i} className="handle" cx={S(p)[0]} cy={S(p)[1]} r={6} />)}
        {/* The end that moves when the selected wall's length is typed, while that box has focus */}
        {selWall && movingEnd?.wall === selWall.id && <circle className="moving-end" cx={S(selWall[movingEnd.end])[0]} cy={S(selWall[movingEnd.end])[1]} r={12} />}

        {site.over}
        {flow.over}
        {sections.over}
        {strip.over}
        {brush.over}
        {mn.over}
        {tm.over}
        {sk.over}
        {ld.over}
        <DrawingFlags plan={plan} level={level} survey={survey} terrain={terrain} earth={earth ?? null} S={S} />
        <ChecksPlanLayer plan={plan} level={level} survey={survey} terrain={terrain} earth={earth ?? null} S={S} k={k} />
        <DrainageLayer plan={plan} survey={survey} terrain={terrain} S={S} k={k} width={size.w} />
        <SweptPathLayer plan={plan} survey={survey} earth={earth ?? null} S={S} />
        <DrivewayArrows plan={plan} survey={survey} S={S} />

        {habits.over}
      </svg>
      {/*
        What follows the pointer (the wall being drawn, its length tag, guides, snap marks, the
        setback guide) is drawn on a layer of its own over the plan, so a pointer move redraws
        this layer and not the whole plan under it. It takes no clicks: they go to the plan.
      */}
      <PlanCanvas sheet="live" />
      <svg className={`plan-over tool-${tool}`} aria-hidden="true" focusable="false">
        {/* What a row of Costs or Checks under the pointer measures, the check's own pin lit (lag-11) */}
        <CostsPlanLayer plan={plan} level={level} survey={survey} terrain={terrain} earth={earth ?? null} S={S} k={k} />
        <ChecksPointedLayer plan={plan} level={level} survey={survey} terrain={terrain} earth={earth ?? null} S={S} k={k} />
        <RetainingHover walls={walls} id={wallHover} toScreen={S} />
        {/* While walls are drawn or dragged: each side's setback, and the walls that cross one (U4) */}
        {guideOn && <SetbackGuide plan={plan} level={level} survey={survey} drawing={guideDrawing} S={S} />}
        {ghost && cursor && tag(cursor.p, [`${furnitureName(ghost.item)}  ${mm(ghost.item.width)} × ${mm(ghost.item.depth)}`])}
        {ghost?.fit.touch && <SnapMarker p={S(ghost.fit.touch)} kind="wall" />}
        {box && <rect className="marquee" x={Math.min(box.a[0], box.b[0])} y={Math.min(box.a[1], box.b[1])} width={Math.abs(box.a[0] - box.b[0])} height={Math.abs(box.a[1] - box.b[1])} />}
        {dragKind === 'furnitureTurn' && selFurniture && cursor && tag(cursor.p, [`${normDeg(-selFurniture.rotation).toFixed(0)}°`])}
        {/* Drawing in progress */}
        {chain.length > 1 && <path className="chain" d={path(chain, false)} />}
        {previewWall}
        {/* The piece the Furniture tool would place, and how far it is from the walls round it */}
        {ghost && furnitureShape({ ...ghost.item, id: 'ghost' }, ' ghost')}
        {ghost && gapMarks(ghost.item)}
        {/* The door or window a click would add */}
        {hoverOpening && isOpeningTool(tool) && openingHover(hoverOpening.wall, hoverOpening.offset, tool)}
        {/* The side of the block under the pointer, while the street question is up */}
        {askingStreet && frame && (!viewOnly || touch?.phone) && streetHover !== null && streetHover !== undefined && streetHover !== streetPicked && streetLine(streetHover, false)}
        {site.live}
        {flow.live}
        {sections.live}
        {strip.live}
        {brush.live}
        {mn.live}
        {sk.live}
        {ld.live}
        {rectRoom.over}
        {outlinePreview}
        {stairPreview}
        {/* The first corner put down, until there's a line from it: a finger has no pointer for the line to follow (journey-27). */}
        {firstCorner && <circle className="stair-start" cx={S(firstCorner)[0]} cy={S(firstCorner)[1]} r={5} />}
        {/* The bottom step's middle, from the first click until the second. */}
        {tool === 'stair' && stairStart && <circle className="stair-start" cx={S(stairStart)[0]} cy={S(stairStart)[1]} r={5} />}
        {corners && (
          <CornerOffsets
            pts={corners.pts}
            offsets={cornerOffsets(corners.pts, corners.rl, plan.placement, survey, terrain.grid)}
            closed={corners.closed}
            atPointer={corners.atPointer}
            toScreen={S}
          />
        )}
        {cursor?.guides.map((g, i) => <path key={i} className="guide" d={path(g, false)} />)}
        {cursor &&
          cursor.kind !== 'free' &&
          (tool === 'wall' ||
            tool === 'retaining' ||
            tool === 'area' ||
            tool === 'roof' ||
            tool === 'sketch' ||
            dragKind === 'sketch' ||
            (tool === 'stair' && !stairStart) ||
            dragKind === 'joint' ||
            dragKind === 'areaVertex' ||
            dragKind === 'roofVertex' ||
            dragKind === 'furniture') && (
          <>
            <SnapMarker p={S(cursor.p)} kind={cursor.kind} faint={!!cursor.on} />
            {/* Another level's wall, before a line is being drawn (its tag says so then). */}
            {cursor.on && !previewWall && !outlinePreview && tag(cursor.p, [cursor.on])}
          </>
        )}
        {habits.live}
      </svg>
      {comments.pins}
      {habits.html}

      <div className="plan-compass" title="North">
        <div className="needle" style={{ ['--az' as string]: `${northDeg}deg` }}>
          <span>N</span>
        </div>
      </div>
      {groundPin && pinGround !== null && !tm.on && (
        <div className="plan-ground-pin" style={{ left: S(groundPin)[0], top: S(groundPin)[1] }}>
          <div className="ground-pin" role="status">
            <div className="ground-pin-tip">
              <b>Ground RL {pinGround.toFixed(2)}</b>
              {!noFloor && <span>{floorVsGround(pinGround, levelRL, isLowest)}</span>}
            </div>
            <i className="ground-pin-dot" aria-hidden="true" />
          </div>
        </div>
      )}
      {/* On a phone, and anywhere nothing can be drawn (a shared view), the chip picks the floor to look at. */}
      {noFloor ? null : touch?.phone || viewOnly ? (
        <PhoneLevelChip plan={plan} level={level} rl={levelRL} />
      ) : (
        <LevelMenu rows={levelMenu} action={viewOnly || !grounded.has(level) ? undefined : flow.chipAction} />
      )}
      <div className="plan-actions">
        {frame ? (
          // The frame has its own Fit and zoom buttons (src/shell/CanvasChrome.tsx).
          fitButton
        ) : (
          <div className="zoom-row">
            <ZoomButtons />
            {fitButton}
          </div>
        )}
        <KeyChip>
          <GroundKey on={showGround} onChange={onShowGroundChange} lowest={isLowest} floor={!noFloor && !houseless} works={worksTab && !!earth && earth.result.cut + earth.result.fill > 0.01}>
            {contours?.any && <ContoursKey on={finishedOn} onChange={changeFinished} interval={contours.minor} />}
            {survey.madeContours && <p className="small muted made-contours">{madeContoursText(survey)}</p>}
            {setbacksSwitch && <SetbacksKey on={setbacksSwitch.on} onChange={setbacksSwitch.onChange} />}
            {comments.key}
            {(!!plan.sketch?.length || tool === 'sketch') && <SketchKey on={sketchShown} onChange={setSketchShown} plan={plan} />}
            {/* A plan picture under the plan: fade, hide or line it up again where it's traced over (SITE-10). */}
            {!viewOnly && <DrawingsKey />}
            <ShadowsKey />
            {!houseless && !viewOnly && <BestSpotKey plan={plan} survey={survey} terrain={terrain} />}
            {!viewOnly && <SnapKey k={k} />}
          </GroundKey>
        </KeyChip>
      </div>
      <ScaleBar k={k} />
      {site.bar}
      {site.chips}
      {flow.html}
      {comments.html}
      {mn.html}
      {tm.html}
      {strip.html}
      {/* In the app's Design area, while things can be drawn: the next step, and the street question after an import. */}
      {frame && !viewOnly && !site.active && inDesign && !askingStreet && <PlanHints plan={plan} level={level} phone={!!touch?.phone} />}
      {/* A phone's View of a plan with nothing drawn: where drawing is easier, and the way to Edit (PH-28). */}
      {frame && viewOnly && touch?.phone && !site.active && inDesign && !askingStreet && <EmptyPlanCard plan={plan} />}
      <div className="readout plan-status">
        {probeGround !== null && <GroundReadout ground={probeGround} floor={noFloor ? null : levelRL} lowest={isLowest} />}
        {site.notice || notice ? (
          <span className={`notice${site.notice && site.noticeOk ? ' ok' : ''}`}>{site.notice || notice}</span>
        ) : (
          <FoldingHint
            text={viewOnly
              ? (readHint ?? VIEW_HINT[touch?.phone ? 'phone' : 'desk'])
              : forTouch(
                  (sections.hint ??
                    brush.hint ??
                    (site.active
                      ? site.hint
                      : guarded
                        ? (areaHint(area!, tabOpen, surveyed) ?? GUARDED_HINT)
                        : tool === 'roof'
                          ? ROOF_HINTS[roofMode]
                          : houseLocked && tool === 'select'
                            ? onPlaceTab
                              ? PLACE_SELECT_HINT
                              : EARTH_SELECT_HINT
                            : (rectRoom.hint ?? sk.hint ?? ld.hint ?? (tool === 'area' && groundTabs && areaDefault === 'driveway' ? DRIVEWAY_HINT : HINTS[tool])))) +
                    // A drag draws with this tool: say how the plan moves instead.
                    (!site.active && !brush.active && !flow.active && !guarded && dragDraws({ tool, wallMode, sketchMode, sectionLine: sections.active }) ? ` ${PAN_WHILE_DRAWING}` : ''),
                )}
          />
        )}
      </div>
    </div>
  )
}

