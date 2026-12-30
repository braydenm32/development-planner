import { useSettledPlan } from '../plan/settled'
import { spanDone, spanStart } from '../speed/readout'
import { useCallback, useContext, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { flushSync } from 'react-dom'
import { pathLength, pointInPolygon, signedArea, type Vec2 } from '../lib/geom'
import { planTurn, upBearing } from '../lib/orientation'
import { labelsContour, madeContoursText } from '../lib/madeContours'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { buildingOutline, closestOnSegment, faceAround, planarFaces, roomShape, wallPolygons, type Face } from '../plan/geometry'
import { cornerOffsets, floorVsGround, groundAtPlan, groundOverlay, isNear, NEAR_FADE, NEAR_HOUSE, nearRings, nearShapes, tintIsWorks, worksOverlay, type NearShapes } from '../plan/groundOverlay'
import { fitFurniture, furnitureContains, furnitureName, furnitureSymbol, furnitureToPlan, isHanded, mirrorFurniture, newFurniture, normDeg, snapRotation, wallClearances } from '../plan/furniture'
import { newAreaFields } from '../plan/areaLevel'
import {
  areaKind,
  areaTopRL,
  floorRL,
  fromSite,
  houseWalls,
  isRetaining,
  levelById,
  pointOnWall,
  sortedLevels,
  wallDir,
  wallLength,
  type Area,
  type SketchItem,
  type Furniture,
  type Opening,
  type Plan,
  type Roof,
  type Room,
  type Stair,
  type Wall,
} from '../plan/model'
import {
  addArea,
  addFurniture,
  addOpening,
  addRoof,
  addRoom,
  addStair,
  drawWall,
  moveJoint,
  moveWall,
  wallAlreadyThere,
  wallStyleAt,
  newStair,
  houseBounds,
  planBounds,
  updateFurniture,
  updateOpening,
  updateRoof,
  updateStair,
} from '../plan/ops'
import { setbackDims } from '../plan/setbacks'
import { useSitePlan } from '../site/SitePlanLayer'
import { hasLowSide, hasRoofMarkers, roofGeometry, roofSide, toggleGable } from '../plan/roof'
import { moveRoofUp, roofCoveredBy, roofEavesRL, roofName, roofsOverLevel } from '../plan/roofline'
import { madeByRoofTool, reshapedByHand, roofTheHouse } from '../plan/roofHouse'
import { roofAtPoint } from '../plan/roofPick'
import { showToast } from '../safety/store'
import { setRoomType, suggestedRoomName } from '../plan/roomTypes'
import { extendRun, keepAskedHeights, newRetainingWall, placeRetainingWall, useRetaining, waitingForSide } from '../plan/retainingSession'
import { snap, typedLengthEnd, type Guides, type SnapResult } from '../plan/snap'
import { stairArrivesAt, stairContains, stairLayout, stairMeetsNoFloor, stairPlanTag } from '../plan/stairs'
import { levelFraming, memberFootprint, pierFootprint, subfloorFraming } from '../plan/framing'
import { deleteSelected, copySelected, cutSelected, duplicateSelected, nudgeSelected, pasteCopied, selectAllOnLevel, undoToastFor } from '../plan/editActions'
import { itemsWhere, selectedList, translateSelection } from '../plan/editing'
import { editsPlan, endTyping, modKey, shortcutAllowed, singleKeysOn } from '../nav/keys'
import { styleSymbol } from '../plan/openingStyles'
import { isOpeningTool, usePlan, type RoofMode, type Selection, type Tool } from '../plan/store'
import { CanvasFrame } from './canvasFrame'
import { revealShift, selectionPoints } from '../plan/reveal'
import { allInView, keepOnPage, type CanvasBox } from '../plan/holdStill'
import { coolGlide, GLIDE_REST_MS, GLIDE_WARM_MS, glideSpent, glideTransform, placeGlide, warmGlide } from '../plan/glide'
import type { Earth } from '../plan/useEarthworks'
import { contourText, finishedContours, finishedShown, planContours, readFinishedPref, saveFinishedPref } from '../plan/finishedContours'
import { ContoursKey, FinishedContourLayer } from './FinishedContours'
import { CornerOffsets, GroundKey, GroundOverlay, GroundReadout, WorksTint } from './GroundOverlay'
import { LevelMenu } from './LevelMenu'
import { askName, askNameIfUnnamed } from './nameFocus'
import { nextRoomName, roomsMadeNote, stillToName } from '../plan/autoRooms'
import { floorStack, menuPick, nextOnFloor } from '../plan/floorPick'
import { useWallMode } from '../plan/wallMode'
import { bodySide, faceRunStep, faceWord, flipWallSide, FLIP_KEY, startSide, useWallFace, type FaceRun, type Side } from '../plan/wallFace'
import { useRectRoom } from './RectRoom'
import { ghostOpacity, groundedLevels, levelRows, stepLevel, useGhosts } from '../plan/levelMenu'
import { FOCUS_WAIT_MS, usePlanFocus } from '../plan/planFocus'
import { RetainingHover, RetainingMarks } from './RetainingMarks'
import { clockwiseOf, floorToFirstWalls } from './placeActions'
import { sayKept } from './houseMove'
import { moveHouse, type HouseMove } from '../plan/moveHouse'
import { houseOutline, rotateHouse } from './planNumbers'
import { useWallFocus } from '../plan/wallFocus'
import { useMovingEnd } from '../plan/movingEnd'
import { nextInStack, pickFromStack, stackNotice, wallStackAt } from '../plan/wallStack'
import { garageDoorSymbol } from '../plan/garageDoor'
import { SetbackLines, SetbacksKey } from './SetbackLines'
import { SetbackGuide } from './SetbackGuide'
import { dormerAtClick, dormerFit, dormerMisfitText, dormerSides, placeDormer, useDormerPlace } from '../plan/dormers'
import { ShadowPlanLayer, ShadowsKey } from '../sun/ShadowPlan'
import { useSpotDrawn } from '../bestspot/drawn'
import { useHintHeight } from '../shell/hintHeight'
import { lazily } from '../shell/lazily'
import { useTouchCanvas } from '../phone/device'
import { forTouch } from '../phone/words'
import { FoldingHint } from './FoldingHint'
import { fingerPress, type SelectPress } from '../pointer/fingerPress'
import { HOLD_MS } from '../phone/holdDrag'
import { boundsOf, clampToBounds, clearOfSheet, DOUBLE_TAP_ZOOM, isDoubleTap, panBy, PHONE_FIT, pinchView, TAP_SLOP, TOUCH_PICK_PX, zoomAbout, zoomStep, type Pt, type Tap } from '../phone/gestures'
import { isPlace, loadPlanView, savePlanView, usePlanZoom, wheelZoom, zoomPlan } from '../plan/viewMemory'
import { boundaryClearances, centreWithBlockStill, draggedPlacement, ringsCentre, snapToBoundary, snapTurn, TURN_STEP } from '../plan/placement'
import { ZoomButtons } from './ZoomButtons'
import { KeyChip, PhoneLevelChip } from '../phone/PlanChips'
import { usePlanFlow } from '../flow/PlanFlow'
import { undoTarget } from '../shell/undoTarget'
import { pickToolByKey } from '../shell/toolHome'
import { ALSO_EARTHWORKS, areaHint } from './planHints'
import { goGround, useOnGround, useOnGroundTabs } from '../shell/parts'
import { useSiteStore } from '../site/store'
import { DrawingsKey } from '../site/DrawingsKey'
import { useSectionMarks } from '../sections/SectionMarks'
import { useSectionStrip } from '../sectionStrip/useSectionStrip'
import { useStripSpace } from '../sectionStrip/store'
import { useGradeBrush } from '../grading/GradeBrush'
import { useMeasureNotes } from '../measure/useMeasure'
import { useTapMeasure } from '../phone/tapMeasure'
import { selectionScreenY } from '../phone/selectionPeek'
import { useSketchGuides, useSketchLayer } from '../sketch/useSketchLayer'
import { useLandscapeLayer } from '../landscape/useLandscapeLayer'
import { groundOf } from '../landscape/calc'
import { useSketch } from '../sketch/store'
import { SketchKey } from '../sketch/SketchPanel'
import { roomMade, wallsPlaced } from '../flow/store'
import { useQuestionContext } from '../flow/questions'
import { PlanHints } from '../guide/PlanHints'
import { EmptyPlanCard } from '../phone/EmptyPlanCard'
import { NAME_LINE_PX, PHONE_LABELS_K, placeName, useLabelDeclutter, wrapWords } from './declutter'
import { placeStairLabels, type LabelBox } from './stairLabels'
import { navigate, useRouter } from '../nav/router'
import { readsTheHouse, tabRoute } from '../nav/route'
import { chooseStreetEdge, edgeNear, hoverStreetEdge, useStreetAsk, useStreetAskOpen } from '../start/streetQuestion'
import { onNaturalGround, roomFloorNote } from '../plan/floorTypes'
import { CostsPlanLayer } from '../costs/PlanHighlight'
import { ChecksPlanLayer, ChecksPointedLayer } from '../checks/ChecksPlanLayer'
import { DrawingFlags } from './DrawingFlags'
import { sayIfPlacedTwice } from '../plan/twiceActions'
import { useCommentsPlan } from '../comments/PlanComments'
import { DrainageLayer } from '../drainage/DrainageLayer'
import { DrivewayArrows } from './DrivewayArrows'
import { SweptPathLayer } from './SweptPathLayer'
import { costsUndoKey } from '../costs/store'
import { KEY_PAN, PLAN_CANVAS } from '../a11y/planCanvas'
import { PlanWords } from '../a11y/PlanWords'
import type { EarthWords } from '../a11y/summary'
import { retainingProfiles } from '../plan/retaining'
import { needsEngineer } from '../checks/engineer'
import { usePlanPointer } from '../pointer/usePlanPointer'
import { openPlanMenu } from '../pointer/planMenuStore'
import { SnapKey } from '../pointer/PlanGrid'
import { FREE_KEY, snapFree } from '../pointer/snapping'
import { typedKey, typedLabel, typedPoint } from '../pointer/typedEntry'
import { wheelPan } from '../pointer/wheel'
import { dragHint, isDragHint } from '../pointer/dragHint'
import { MIN_OPENING, wallClear } from '../plan/openingFit'
import { doorSwingAt } from '../plan/openingHit'
import { setDrawStep } from '../pointer/drawStep'
import { continuesRun, DRAW_SLOP, dragDraws, PAN_WHILE_DRAWING, pastSlop } from '../pointer/dragDraw'
import { startSectionLine, useSections } from '../sections/store'
import { faceGuides } from '../pointer/faceSnap'
import { openingGapDims } from '../pointer/openingGaps'
import { useRestedWhile } from './restedWhile'
import { frontEdgeOf } from '../plan/streetSide'
import { StreetMark } from './StreetMark'
import { mm } from '../shell/format'
import { PlanCanvas } from '../plancanvas/PlanLayer'

// Best spot on the block (src/bestspot) brings its search with it: fetched when the Key is first
// opened or a search has a result to draw (src/shell/lazily.tsx).
const BestSpotLayer = lazily(() => import('../bestspot/BestSpotPlan').then(m => m.BestSpotLayer), null)
const BestSpotKey = lazily(() => import('../bestspot/BestSpotPlan').then(m => m.BestSpotKey), null)

interface View {
  cx: number
  cy: number
  /** pixels per metre */
  k: number
  /** The fit request this view belongs to; a newer request re-fits. */
  token?: number
}

interface Draft {
  key: string
  chain: Vec2[]
  /** Corners of an area or roof outline being drawn. */
  areaPts: Vec2[]
  typed: string
  /** Bottom of a stair being placed. */
  stairStart: Vec2 | null
}

const emptyDraft = (key: string): Draft => ({ key, chain: [], areaPts: [], typed: '', stairStart: null })

type Drag =
  | { type: 'pan'; sx: number; sy: number; start: View }
  | { type: 'joint'; level: string; from: Vec2; anchor: Vec2 | null; exclude: Set<string> }
  /** `cycle`: the walls under the press, when the wall was already selected, so a click without a drag steps to the next. */
  | { type: 'wall'; id: string; start: Plan; startWorld: Vec2; dir: Vec2; cycle?: Wall[] }
  | { type: 'opening'; id: string; wall: Wall }
  | { type: 'room'; id: string; offset: Vec2 }
  | { type: 'areaVertex'; id: string; index: number }
  /** `rings`: the house's outline in its own frame, for the snap to the boundary; it doesn't change as the house moves. */
  | { type: 'move'; startWorld: Vec2; startPlacement: Plan['placement']; start: View; rings: Vec2[][]; plan: Plan }
  | { type: 'roofVertex'; id: string; index: number }
  /** The house turned by its handle (TI-12), about its middle at `at` on the screen, from a pointer at `a0` (radians); `sides`: the block's sides' directions, to square to. */
  | { type: 'houseTurn'; startPlacement: Plan['placement']; start: View; plan: Plan; at: Pt; a0: number; sides: number[] }
  | { type: 'stair'; id: string; offset: Vec2 }
  | { type: 'furniture'; item: Furniture; offset: Vec2 }
  | { type: 'furnitureTurn'; id: string }
  /** Several items moving together; a click that doesn't move picks just `solo`. */
  | { type: 'group'; start: Plan; startWorld: Vec2; sels: Selection[]; solo: Selection }
  /** A box on empty ground, from a corner, to pick what's inside (Shift or Ctrl/⌘ and drag). */
  | { type: 'box'; from: Vec2; fromPx: Pt; add: boolean }
  | { type: 'brush' }
  /** A rectangle room being dragged out, corner to corner (src/components/RectRoom.tsx keeps the corners). */
  | { type: 'rect' }
  /** A sketch line or kept measurement, or one of its points (src/sketch/useSketchLayer.tsx keeps which). */
  | { type: 'sketch' }
  /** A path, steps, bed or fence, or one of its points (src/landscape/useLandscapeLayer.tsx keeps which). */
  | { type: 'land' }
  /**
   * A press with a tool that draws point to point (src/pointer/dragDraw.ts): a click until it moves
   * past `slop`, then a drag that draws from `world` to the release. `pending`: the run under way
   * was ended, and the press point goes down on the next move; `placedFirst`: it went down.
   */
  | { type: 'draw'; sx: number; sy: number; world: Vec2; slop: number; started: boolean; pending: boolean; placedFirst: boolean }

/** How far off the step you start on a stair's UP or DN sits (m). */
const STAIR_MARK_OFF = 0.22

/** How near a side of the boundary the moved house snaps onto it (px). */
const MOVE_SNAP_PX = 8

/** The drags Esc puts back where they began; a pan has nothing to put back, and the brush and a drawing drag see to their own. */
const ESC_CANCELS = new Set<Drag['type']>(['joint', 'wall', 'opening', 'room', 'areaVertex', 'move', 'houseTurn', 'roofVertex', 'stair', 'furniture', 'furnitureTurn', 'group', 'box', 'sketch', 'land'])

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
/** The Area tool as Design › Driveway's (FL-15). */
const DRIVEWAY_HINT = 'Click the corners of the driveway, from the garage to the street. Type a length in mm and press Enter for an exact side. Click the first point or press Enter to close it.'
const GUARDED_HINT = 'Drag to pan, scroll to zoom. Click something to select it; once selected, it can be dragged.'
/** Said after the stair tool's first click. */
const STAIR_NEXT = 'Now click which way it goes up.'
/** Select in Earthworks: the house's shape stays as Design drew it (TI-04). */
const PLACE_SELECT_HINT = 'Drag the house to move it, whole (Shift keeps it straight, Esc puts it back). Drag empty ground to pan. The house’s shape is changed in Design › Plan.'
const EARTH_SELECT_HINT = 'Click to select. Retaining walls, slabs and pools can be dragged here; the house’s shape is changed in Design › Plan. Drag empty ground to pan.'

/** Where nothing can be drawn (the phone's View, a shared project): how to look. */
const VIEW_HINT = {
  desk: 'Click a room, wall or roof to read its numbers. Drag to pan, scroll to zoom.',
  phone: 'Tap a room, wall or roof to read its numbers. One finger pans, two zoom.',
}

const HINTS: Record<Tool, string> = {
  select: 'Click to select: a room by its floor, and again for its slab or roof. Where walls sit on one another, click again for the next. Drag a wall to move it, or its end handles to reshape. Delete removes; right-click for more. Drag empty space to pan.',
  wall: `Click to start a wall, click again for each corner. Type a length in mm and press Enter (3000<45 sets the angle too). Double-click or Esc to finish. Walls that close round a space make a room. Hold Shift to keep it square, ${FREE_KEY} to turn off snapping. For a whole room in one go, Shift+W. Or press and drag to draw a wall from end to end.`,
  retaining: "Click the retaining wall's start, then each corner (or type a length in mm and press Enter). Double-click or Esc to finish. Its panel asks once which side it holds back and how high.",
  door: 'Click on a wall to add a door.',
  window: 'Click on a wall to add a window.',
  opening: 'Click on a wall to add an opening with no door, such as an archway.',
  garage: 'Click on a wall to add a garage door.',
  room: 'Click inside a room to name it. A space the walls close round with no room yet gets one.',
  area: 'Click the corners of a slab, driveway, deck or garden. Type a length in mm and press Enter for an exact side. Click the first point or press Enter to close it.',
  roof: 'Click inside the walls to roof that building. Select a roof to set its type, pitch and gable ends.',
  stair: `Click where the stair starts, then click the direction it goes up. Hold ${FREE_KEY} for any angle.`,
  furniture:
    `Pick a piece from the list and click to place it, or drag it from the list. Its back snaps flush to a nearby wall. Q turns it 90° (Shift+Q the other way), or drag its round handle. Hold ${FREE_KEY} to turn off snapping.`,
  measure: `Click a point, then another to read the distance and height; keep clicking for a chain. It snaps to wall faces and corners. Double-click or Enter finishes. Shift keeps it square, ${FREE_KEY} turns off snapping. Esc ends the tool.`,
  sketch: 'Click to sketch. Sketch lines change nothing; everything snaps to them.',
  // The landscaping tools say their own (src/landscape/useLandscapeLayer.tsx).
  path: 'Click the start of the path, then each bend.',
  steps: 'Click one end of the steps, then the other.',
  bed: 'Click each corner of the garden bed.',
  fence: 'Click the start of the fence, then each corner.',
  note: 'Click the plan to add a note; click a note to change or delete it. Esc finishes.',
  move: `Drag to move the house on the block. Shift keeps it straight, ${FREE_KEY} stops it snapping to the boundary, Esc puts it back. Type exact distances to the boundary, rotation and floor level in Design › Ground › Place.`,
}

/** What the Roof tool does in each of its two ways. */
const ROOF_HINTS: Record<RoofMode, string> = {
  building: HINTS.roof,
  outline: 'Click the corners of the roof outline (type a length in mm and press Enter for an exact side). Click the first corner or press Enter to close it.',
}

/** Said when Enter is pressed on a typed length with no direction to draw it in (draw-16). */
const pointFirst = (what: 'wall' | 'side') => `Point the way the ${what} goes, then press Enter.`

/** Arrow keys as a step on the screen: x to the right, y down. */
const ARROW_KEYS: Record<string, Vec2> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

interface PlanEditorProps {
  survey: Survey
  terrain: Terrain
  /** What sits at the top of the page: square to the house, or a compass bearing. */
  up: 'house' | number
  onUpChange: (up: 'house' | number) => void
  /** Tint the plan where this level's floor is above or below the natural ground. */
  showGround: boolean
  onShowGroundChange: (on: boolean) => void
  /** Cut and fill, for the heights of retaining walls on the finished ground. */
  earth?: Earth | null
  /** The project whose zoom and pan to remember, one view for every floor (src/plan/viewMemory.ts); none, and it isn’t kept. */
  viewKey?: string | null
  /** Draw the house's distance to each side of the block (setbacks). */
  showSetbacks?: boolean
  /** The plan key's Setbacks switch; left out where setbacks always show (Design › Ground › Place). */
  setbacksSwitch?: { on: boolean; onChange: (on: boolean) => void }
  /** Shown from Earthworks, where the finished contours draw unless they've been switched off. */
  earthworks?: boolean
  /** A shared view: the sketch layer starts hidden, and its key's switch is its own. */
  shared?: boolean
  /** The block came from a survey: not one sketched, or made from the State's height data. */
  surveyed?: boolean
}

/** How long after the last wheel notch the view counts as settled, and is remembered (ms). */
const WHEEL_SETTLE_MS = 250

export function PlanEditor({ survey, terrain, up, onUpChange, showGround, onShowGroundChange, earth, viewKey = null, showSetbacks = false, setbacksSwitch, earthworks = false, shared = false, surveyed = true }: PlanEditorProps) {
  // Timed for the speed readout while it's on (src/speed/readout.ts).
  const drawStart = spanStart()
  useLayoutEffect(() => spanDone('Plan drawn', drawStart))
  const plan = usePlan(s => s.plan)!
  const tool = usePlan(s => s.tool)
  const level = usePlan(s => s.activeLevel)
  const selection = usePlan(s => s.selection)
  const extra = usePlan(s => s.extra)
  // Several items picked: they move and go together, and none shows its own handles.
  const group = extra.length > 0
  const isSel = (type: Selection['type'], id: string) => (selection?.type === type && selection.id === id) || extra.some(x => x.type === type && x.id === id)
  const wallStyle = usePlan(s => s.wallStyle)
  const openingDefaults = usePlan(s => s.openingDefaults)
  const roofDefaults = usePlan(s => s.roofDefaults)
  const roofMode = usePlan(s => s.roofMode)
  const stairDefaults = usePlan(s => s.stairDefaults)
  const areaDefault = usePlan(s => s.areaDefault)
  const furnitureDefaults = usePlan(s => s.furnitureDefaults)
  const notice = usePlan(s => s.notice)
  const fitToken = usePlan(s => s.fitToken)
  const fitTarget = usePlan(s => s.fitTarget)
  const frame = useContext(CanvasFrame)
  // The new layout's touch: pinch and double tap everywhere, and on a phone in View, pan and tap to read only.
  const touch = useTouchCanvas()
  const viewOnly = !!touch?.viewOnly
  const area = useRouter(s => (s.route.kind === 'app' ? s.route.area : null))
  const tabOpen = useRouter(s => (s.route.kind === 'app' ? s.route.tab : null))
  const groundTabs = useOnGroundTabs()
  const inDesign = area === 'design' && !groundTabs
  // In the app's frame, outside Design: a drag pans, and only a selected thing moves (AREA_HINTS).
  const guarded = !!frame && !viewOnly && area !== null && area !== 'design'
  // On Design's Ground and Driveway tabs the house's shape is fixed (TI-04): Select reads its walls, rooms,
  // doors and stairs but never reshapes them, and on Place a drag on the house moves the whole house.
  const houseLocked = !!frame && !viewOnly && groundTabs
  // Review and Share read the house (src/nav/route.ts): the frame makes the plan view-only there.
  const readsHouse = !!frame && viewOnly && area !== null && readsTheHouse(area)
  // Site is the block before the house, and tracing a feature is about the block too: no floor to
  // draw on, no ground-meets-floor line and no drawing hints there.
  const siteTool = useSiteStore(s => s.tool !== null)
  const noFloor = area === 'site' || siteTool
  // The live section strip under the plan, in Design (src/sectionStrip): fitting keeps the house above it.
  // A phone, short of room, waits for a wall to cut through before it gives the strip any (PH-14).
  const stripShows = !!frame && area === 'design' && !noFloor && !(touch?.phone && !plan.walls.some(w => !isRetaining(w)))
  const stripH = useStripSpace(stripShows, !!touch?.phone)
  // A phone's open question list covers the foot of the plan too (src/flow/QuestionTray.tsx).
  const questionsCover = useQuestionContext(q => q.covers)
  const insets = frame ? { ...frame.insets, b: Math.max(frame.insets.b + stripH, questionsCover) } : null
  // A drawing tool left out in Design is put down where the plan is only for looking at.
  const looking = guarded || (viewOnly && readsHouse)
  useEffect(() => {
    if (looking && tool !== 'select') usePlan.getState().setTool('select')
  }, [looking, tool])
  // Review and Share on a computer say the house is changed in Design, with the way there.
  const readHint =
    readsHouse && !touch?.phone ? (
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
  const askingStreet = useStreetAskOpen(plan, survey.boundary)
  // While it's asked, the side picked (none to start) and the one pointed at show on the block.
  const streetPicked = useStreetAsk(s => s.chosen)
  const streetHover = useStreetAsk(s => s.hover)
  const streetEdge = frontEdgeOf(plan, survey.boundary)
  /** A press on a side of the block while the street question is up: a click (not a drag) picks it. */
  const streetPress = useRef<number | null>(null)
  const newRetaining = useRetaining(s => s.newWall)
  // Retaining walls tags every wall with its height, and its list lights the wall pointed at or zooms to it.
  const onRetainingTab = useOnGround('retaining')
  // Ground and Driveway tint the plan with the cut and fill itself, so orange and blue mean one thing there (FL-09).
  const worksTab = useRouter(s => s.route.kind === 'app' && tintIsWorks(s.route.area, s.route.tab))
  const onPlaceTab = useOnGround('place')
  const wallHover = useWallFocus(s => s.hover)
  const movingEnd = useMovingEnd(s => s.at)
  const wallChanged = useWallFocus(s => s.changed)
  const wallZoom = useWallFocus(s => s.zoom)
  const retainingThickness = useRetaining(s => s.thickness)
  const { commit, preview, beginGesture, endGesture, select, toggleSelect, notify } = usePlan.getState()

  const svgRef = useRef<SVGSVGElement>(null)
  /** The canvas's box on the page. Not the drawing's own: a pan or zoom in flight moves that (src/plan/glide.ts). */
  const canvasRect = () => svgRef.current!.parentElement!.getBoundingClientRect()
  const [size, setSize] = useState({ w: 800, h: 600 })
  // Where the plan was left on this floor of this project, or a fit asked for there; nothing, and it fits as before.
  // Something a list asked to see, just before the plan opened (src/plan/planFocus.ts), wins over where it was left.
  const [focusOnOpen] = useState(() => {
    const f = usePlanFocus.getState()
    return f.n && Date.now() - f.at <= FOCUS_WAIT_MS ? f.pts : null
  })
  const [view, setView] = useState<View | null>(() => {
    const r = viewKey && !focusOnOpen ? loadPlanView(viewKey) : null
    return isPlace(r) ? { ...r, token: fitToken } : null
  })
  /** The view a pan or zoom has reached while the plan is still drawn at the one before (src/plan/glide.ts). */
  const glide = useRef<View | null>(null)
  const glideTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const warmTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** The view a pan or zoom last asked to be drawn at. */
  const landing = useRef<View | null>(null)
  const [fitAs, setFitAs] = useState<{ target: 'house' | 'block'; token: number } | null>(() => {
    const r = viewKey && !focusOnOpen ? loadPlanView(viewKey) : null
    return r && !isPlace(r) ? { target: r.fit, token: fitToken } : null
  })
  /** The view a fit came to, held as it was drawn: it isn't one the person moved to, so it isn't remembered as a place. */
  const heldFit = useRef<View | null>(null)
  /** Points to keep fitted (a drawing being lined up) in place of the plan, until the user moves the view. */
  const [around, setAround] = useState<{ pts: Vec2[]; token: number } | null>(() => (focusOnOpen ? { pts: focusOnOpen, token: fitToken } : null))
  /** When a list last asked for something to be framed. */
  const focusedAt = useRef(0)
  useEffect(() => {
    if (!wallZoom) return
    // A wall already in sight is pointed at where it is: the plan doesn't move (src/plan/holdStill.ts).
    if (showing(wallZoom.pts)) return
    setAround({ pts: wallZoom.pts, token: fitToken })
    setView(null)
    // Once for each wall asked for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallZoom?.token])
  const [cursor, setCursor] = useState<SnapResult | null>(null)
  const [pointer, setPointer] = useState<Vec2 | null>(null)
  /** A phone in View: the spot of ground last tapped, whose level shows on a pin (fingers can't hover, PH-29). */
  const [groundPin, setGroundPin] = useState<Vec2 | null>(null)
  // In-progress drawing belongs to one tool on one level; switching either drops it.
  // (The Wall tool's two ways of drawing count as two tools here.)
  const wallMode = useWallMode(s => s.mode)
  // Wall by wall, drawn by a face (src/plan/wallFace.ts): the points are that face, not the centreline.
  const wallFace = useWallFace(s => s.face)
  // What a press and drag does with the Sketch tool depends on what it draws (src/pointer/dragDraw.ts).
  const sketchMode = useSketch(s => s.mode)
  const faceFlipped = useWallFace(s => s.flipped)
  const byFace = tool === 'wall' && wallMode === 'line' && wallFace !== 'centre'
  const draftKey = `${tool === 'wall' ? `wall:${wallMode}:${wallFace}` : tool}|${level}`
  const [draftState, setDraft] = useState<Draft>(emptyDraft(draftKey))
  const draft = draftState.key === draftKey ? draftState : emptyDraft(draftKey)
  // Leaving the tool or the level drops what was being drawn for good: coming back to the tool
  // starts afresh, never from a corner left behind (journey-02).
  if (draftState.key !== draftKey) setDraft(draft)
  const { chain, areaPts, typed, stairStart } = draft
  const updateDraft = (fn: (d: Draft) => Partial<Draft>) =>
    setDraft(prev => {
      const cur = prev.key === draftKey ? prev : emptyDraft(draftKey)
      return { ...cur, ...fn(cur) }
    })
  const setChain = (c: Vec2[]) => updateDraft(() => ({ chain: c, typed: '' }))
  const setAreaPts = (a: Vec2[]) => updateDraft(() => ({ areaPts: a, typed: '' }))
  const setTyped = (fn: (t: string) => string) => updateDraft(d => ({ typed: fn(d.typed) }))
  const [hover, setHoverOpening] = useState<{ key: string; wall: Wall; offset: number } | null>(null)
  const hoverOpening = hover && hover.key === draftKey ? hover : null
  const [dragKind, setDragKind] = useState<Drag['type'] | null>(null)
  const [box, setBox] = useState<{ a: Pt; b: Pt } | null>(null)
  const drag = useRef<Drag | null>(null)
  const downAt = useRef<{ x: number; y: number } | null>(null)
  const shift = useRef(false)
  // Esc ended the drag under way: the release that follows is neither a click nor a drop.
  const escaped = useRef(false)
  /** Driveways the house move being dragged has left where they were (src/plan/moveHouse.ts), to say once it's let go. */
  const houseKept = useRef<HouseMove['kept']>([])
  // Fingers on the plan, a pinch in progress, and the last tap (for a double tap).
  const fingers = useRef(new Map<number, Pt>())
  // A finger's press with Select that waits to see if it is a tap, a drag (a pan) or a hold (AP-01).
  const fingerHold = useRef<{ world: Vec2; sx: number; sy: number; press: SelectPress; timer: ReturnType<typeof setTimeout> } | null>(null)
  // The hold's timer fires after a render or two: it picks with the plan as it is then.
  const selectPressNow = useRef<(world: Vec2, sx: number, sy: number, e: SelectPress) => void>(() => {})
  // A press that lands a wheel's pan or zoom goes on with the drawing it landed (onPointerDown).
  const pressNow = useRef<(e: ReactPointerEvent<SVGSVGElement>) => void>(() => {})
  useEffect(() => () => clearTimeout(fingerHold.current?.timer), [])
  const pinch = useRef<{ start: View; from: [Pt, Pt] } | null>(null)
  const afterPinch = useRef(false)
  const lastTap = useRef<Tap | null>(null)
  const zoomFrame = useRef(0)

  // A drag in progress: what only reads the plan (the live section, the words for screen readers,
  // the tint's edge, the labels' sorting out) follows when the pointer rests, not on every move.
  // Best spot's layer is fetched once a search has something to draw.
  const spotDrawn = useSpotDrawn(s => s.any)
  const gesturing = usePlan(s => s.gestureStart !== null)
  const calmPlan = useSettledPlan(plan)
  // On the ground's tabs the plan's name for a screen reader says what it shows of the ground (AP-14):
  // the earthworks on show, with the plan they belong to.
  const earthWords = useMemo<EarthWords | null>(() => {
    if (!groundTabs || !earth) return null
    const r = earth.result
    const walls = retainingProfiles(calmPlan, survey.origin, r.grid).map(w => ({ height: w.maxHeight, engineer: needsEngineer(w.maxHeight) }))
    return { cut: r.cut, fill: r.fill, maxCut: r.maxCut, maxFill: r.maxFill, boundarySides: r.boundaryEdges.length, walls }
  }, [groundTabs, earth, calmPlan, survey.origin])
  const walls = useMemo(() => plan.walls.filter(w => w.level === level), [plan.walls, level])
  // The level's subfloor framing, when it's set to show (src/plan/framing.ts).
  const subfloor = useMemo(() => (levelFraming(plan, level).show ? subfloorFraming(plan, level) : null), [plan, level])
  const polys = useMemo(() => wallPolygons(walls), [walls])
  const faces = useMemo(() => planarFaces(walls), [walls])
  // The levels as the level menu lists them, and which of them show faintly under this one.
  const ghostsOff = useGhosts(s => s.off)
  const grounded = useMemo(() => groundedLevels(plan, survey, terrain.grid), [plan, survey, terrain])
  const levelMenu = useMemo(() => levelRows(plan, level, new Set(ghostsOff), grounded), [plan, level, ghostsOff, grounded])
  // Every other level's walls, faint, fainter the further away: to line up with, and to snap to.
  const ghostLevels = useMemo(
    () =>
      levelMenu
        .filter(r => r.ghost)
        .map(r => {
          const ws = houseWalls(plan.walls.filter(w => w.level === r.id))
          return { id: r.id, opacity: ghostOpacity(r.steps), walls: ws, polys: [...wallPolygons(ws).values()] }
        }),
    [plan.walls, levelMenu],
  )
  // Retaining walls are on the site, not a floor: those drawn on other levels show on this one too,
  // greyed with their level's name, and a click goes to them there. Outdoor areas are on the ground
  // too, and show and change the same on every level (drawn with the rest below).
  const siteLayer = useMemo(() => {
    const names = new Map(plan.levels.map(l => [l.id, l.name]))
    const ws = plan.walls.filter(w => w.level !== level && isRetaining(w))
    return { names, walls: ws, polys: wallPolygons(ws) }
  }, [plan.walls, plan.levels, level])
  // What drawing snaps to: this level's walls and the site layer's walls; and, more weakly and
  // saying so ("Courtyard level wall"), the ghosts showing (src/plan/snap.ts).
  const snapWalls = useMemo(() => [...walls, ...siteLayer.walls], [walls, siteLayer])
  const faintWalls = useMemo(
    () => ghostLevels.map(g => ({ walls: g.walls, label: `${plan.levels.find(l => l.id === g.id)?.name ?? 'Another level'} wall` })),
    [ghostLevels, plan.levels],
  )
  // The sketch layer (src/sketch): on every level while it shows. A shared view keeps its own switch, off to start.
  const sketchPref = useSketch(s => s.shown)
  const [sharedSketch, setSharedSketch] = useState(false)
  const sketchShown = shared ? sharedSketch : sketchPref
  const setSketchShown = shared ? setSharedSketch : useSketch.getState().setShown
  const guides = useSketchGuides(plan, sketchShown)
  // Its own roofs, and any over a level whose ceiling lines up with this one's (one roof over both).
  const roofs = useMemo(() => roofsOverLevel(plan, level), [plan, level])
  const roofShapes = useMemo(() => roofs.map(roof => ({ roof, g: roofGeometry(roof) })), [roofs])
  const stairs = useMemo(() => plan.stairs.filter(s => s.level === level), [plan.stairs, level])
  // Stairs that come up through this floor are drawn as the hole they climb into, over the rooms;
  // the level below's other stairs show faintly under them, for lining up.
  const arrivingStairs = useMemo(() => plan.stairs.filter(s => s.level !== level && stairArrivesAt(plan, s, level)), [plan, level])
  const ghostStairs = useMemo(
    () => ghostLevels.map(g => ({ opacity: g.opacity, stairs: plan.stairs.filter(s => s.level === g.id && !arrivingStairs.includes(s)) })),
    [plan.stairs, ghostLevels, arrivingStairs],
  )
  const isLowest = sortedLevels(plan)[0]?.id === level
  // This floor against the natural ground: worked out again only when the floor level or the survey changes.
  const levelRL = floorRL(plan, level)
  // Before the house has a wall there's no floor to compare the ground with: the block shows as surveyed,
  // not tinted in the cut and fill colours as if all of it were to be dug or filled (NU-21).
  const houseless = !plan.walls.some(w => !isRetaining(w))
  const groundOn = showGround && !noFloor && !houseless
  // In Earthworks the tint is the cut and fill itself, only where the earth is moved, in place of
  // the floor against the ground over the whole block (which reads as cut far past the batters).
  const worksOn = !!(worksTab && showGround && earth && earth.result.cut + earth.result.fill > 0.01)
  // The floor's tint is only worked out where it's drawn: not under the cut and fill's own.
  const ground = useMemo(() => (groundOn && !worksOn ? groundOverlay(terrain.grid, survey.boundary, levelRL) : null), [groundOn, worksOn, terrain, survey, levelRL])
  const furniture = useMemo(() => plan.furniture.filter(f => f.level === level), [plan.furniture, level])
  const wallOutlines = useMemo(() => [...polys.values()], [polys])
  // What Measure and Sketch snap to besides: the faces of the walls and their corners (src/pointer/faceSnap.ts).
  const faceSnaps = useMemo(() => faceGuides(wallOutlines, guides), [wallOutlines, guides])
  const selFurniture = !group && selection?.type === 'furniture' ? furniture.find(f => f.id === selection.id) : undefined

  // Setbacks: how far the house is from each side of the block, while moving the house and wherever they're switched on.
  // From every level's outline, as Design › Ground › Place measures them: a split level can be the nearest.
  const setbacks = useMemo(() => {
    if (tool !== 'move' && dragKind !== 'move' && !showSetbacks) return []
    return setbackDims(houseOutline(plan).rings, plan.placement, survey, { over: true })
  }, [tool, dragKind, showSetbacks, plan, survey])

  // The Move tool's turn handle (TI-12): the house's outline, to put a handle above it.
  const moveRings = useMemo(() => (tool === 'move' && !viewOnly && !touch?.phone ? houseOutline(plan).rings : null), [tool, viewOnly, touch?.phone, plan])

  // Site boundary and contours in the house's frame.
  const underlay = useMemo(() => {
    const pl = plan.placement
    const tf = (p: Vec2) => fromSite(p, pl, survey.origin)
    const boundary = survey.boundary.map(tf)
    const minor: [Vec2, Vec2][] = []
    const major: [Vec2, Vec2][] = []
    const labels: { p: Vec2; text: string }[] = []
    for (const c of survey.contours) {
      let labelled = !labelsContour(survey, c)
      for (let i = 0; i + 1 < c.pts.length; i++) {
        const a = c.pts[i]
        const b = c.pts[i + 1]
        if (!pointInPolygon((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, survey.boundary)) continue
        const seg: [Vec2, Vec2] = [tf([a[0], a[1]]), tf([b[0], b[1]])]
        ;(c.major ? major : minor).push(seg)
        if (!labelled && i > c.pts.length / 3) {
          labels.push({ p: seg[0], text: contourText(c.z) })
          labelled = true
        }
      }
    }
    return { boundary, minor, major, labels }
  }, [survey, plan.placement])

  // A finger can pan as far as the block (or the house, if it sits off the block) and no further.
  const panBounds = useMemo(() => {
    const b = planBounds(plan)
    const house: Vec2[] = b
      ? [
          [b.minX, b.minY],
          [b.maxX, b.maxY],
        ]
      : []
    return boundsOf([...underlay.boundary, ...house])
  }, [underlay.boundary, plan])

  // Once the ground is cut or filled: the finished ground's contours, worked out once for each earthworks result.
  const contours = useMemo(
    () => (earth && earth.result.cut + earth.result.fill > 0.01 ? finishedContours(survey, terrain.grid, earth.result.grid, earth.strips) : null),
    [earth, survey, terrain],
  )
  const works = useMemo(() => (worksOn && earth ? worksOverlay(earth.prep.natural, earth.result.grid, survey.boundary) : null), [worksOn, earth, survey])
  // Drawn as the user last chose; until then only in Earthworks, where the ground is the subject.
  const [finishedPref, setFinishedPref] = useState(readFinishedPref)
  const finishedOn = finishedShown(finishedPref, earthworks)
  const changeFinished = (on: boolean) => {
    setFinishedPref(on)
    saveFinishedPref(on)
  }
  const planContourLines = useMemo(
    () => (finishedOn && contours?.any ? planContours(contours, plan.placement, survey.origin, underlay.labels) : null),
    [finishedOn, contours, plan.placement, survey.origin, underlay.labels],
  )

  // The canvas changing size or place (a panel beside it opening or closing, the window resized)
  // leaves every point of the plan under the same pixel of the page (src/plan/holdStill.ts).
  // Until it has been measured once, the plan fits; from then on a fit is held as it was drawn.
  const [sized, setSized] = useState(false)
  const canvasBox = useRef<CanvasBox | null>(null)
  useLayoutEffect(() => {
    const stage = svgRef.current?.parentElement
    if (!stage) return
    const ro = new ResizeObserver(() => {
      const r = canvasRect()
      // The canvas, not the drawing: a pan or zoom in flight makes the drawing bigger than it.
      const to: CanvasBox = { l: r.left, t: r.top, w: stage.clientWidth, h: stage.clientHeight }
      const from = canvasBox.current
      canvasBox.current = to
      setSize({ w: to.w, h: to.h })
      setSized(true)
      if (!from || !to.w || !to.h || !from.w || !from.h) return
      setView(prev => {
        if (!prev || prev.token !== live.current.fitToken) return prev
        const next = keepOnPage(prev, rhoRef.current, from, to)
        if (prev === heldFit.current) heldFit.current = next
        return next
      })
    })
    ro.observe(stage)
    return () => ro.disconnect()
  }, [])

  // The page is turned by `rho` (anticlockwise) from the house's own frame.
  const rho = planTurn(up, plan.placement.rotation)
  const rc = Math.cos(rho)
  const rs = Math.sin(rho)
  const rhoRef = useRef(rho)
  useEffect(() => {
    rhoRef.current = rho
  })

  /** Frame the house (or the block, when there is no house yet), the whole block, or some points (a drawing being lined up). */
  const fitView = (target: 'house' | 'block' | Vec2[] = 'house', of: Plan = plan, under = 0): View => {
    const b = target === 'house' ? houseBounds(of) : null
    const pts: Vec2[] = Array.isArray(target) && target.length
      ? target
      : b
      ? [
          [b.minX, b.minY],
          [b.maxX, b.minY],
          [b.maxX, b.maxY],
          [b.minX, b.maxY],
        ]
      : underlay.boundary
    // Fit in the turned frame, then bring the centre back to the house frame.
    const xs = pts.map(p => p[0] * rc - p[1] * rs)
    const ys = pts.map(p => p[0] * rs + p[1] * rc)
    const minX = Math.min(...xs)
    const maxX = Math.max(...xs)
    const minY = Math.min(...ys)
    const maxY = Math.max(...ys)
    // Keep clear of anything floating over the canvas's edges.
    // (`under`: more room to leave at the foot, for the section strip about to open.)
    const edge = insets ?? { l: 0, r: 0, t: 0, b: 0 }
    const ins = { ...edge, b: edge.b + under }
    const w = frame ? Math.max(size.w - ins.l - ins.r, 100) : size.w
    const h = frame ? Math.max(size.h - ins.t - ins.b, 100) : size.h
    // A phone's insets already keep the house clear of its buttons, so it takes more of what's left (PH-16).
    const k = Math.min(Math.max(Math.min(w / Math.max(maxX - minX, 1), h / Math.max(maxY - minY, 1)) * (touch?.phone ? PHONE_FIT : 0.75), 5), 400)
    const mx = (minX + maxX) / 2 - (ins.l - ins.r) / 2 / k
    const my = (minY + maxY) / 2 + (ins.t - ins.b) / 2 / k
    return { cx: mx * rc + my * rs, cy: -mx * rs + my * rc, k, token: fitToken }
  }

  // A fit asked for (or the plan opening) frames the drawing; once drawn at the canvas's measured
  // size it is held, so nothing the person didn't ask for moves the plan: a card, panel or toast
  // opening, the live section, the first walls closing, a delete, undo or redo.
  const fitting = !view || view.token !== fitToken
  const v: View = fitting ? fitView(around?.token === fitToken ? around.pts : fitAs?.token === fitToken ? fitAs.target : fitTarget) : view
  const vRef = useRef(v)
  // Kept as the plan is drawn, as the glide's refs are (below): a wheel step taken before the
  // passive effects run must start from the view just drawn, not the one before it.
  useLayoutEffect(() => {
    vRef.current = v
  })

  // ---- Panning and zooming without redrawing (src/plan/glide.ts) ----
  // While the plan is panned or zoomed, the plan as drawn is moved and scaled as a picture, which
  // costs the same however much is on it; it is drawn afresh at the new view when the move stops
  // (or has gone far enough to run out of picture).
  const drawnAt = useRef({ v, rho, size })
  /** The view now: where a pan or zoom has got to, else the one drawn. */
  const viewNow = (): View => glide.current ?? vRef.current
  const showGlide = () => {
    const stage = svgRef.current?.parentElement
    if (!stage) return
    const to = glide.current
    const d = drawnAt.current
    placeGlide(stage, to && to.token === d.v.token ? glideTransform(d.v, to, d.rho, d.size) : null)
  }
  /** Draw the plan at the view a pan or zoom has reached. */
  const landGlide = () => {
    clearTimeout(glideTimer.current)
    const to = glide.current
    if (to) {
      landing.current = to
      setView(to)
    } else showGlide()
  }
  /** Pan or zoom to a view: the drawn plan moves there at once, and is redrawn `rest` ms after the last move (never, until asked, without it). */
  const glideTo = (to: View, rest?: number) => {
    const d = drawnAt.current
    clearTimeout(glideTimer.current)
    if (to.token !== d.v.token) {
      glide.current = null
        setView(to)
      return
    }
    glide.current = to
    if (glideSpent(glideTransform(d.v, to, d.rho, d.size), d.size)) {
      // Too far, or too much bigger or smaller, for the picture: draw it now and carry on from there.
      landing.current = to
      setView(to)
      return
    }
    showGlide()
    if (rest !== undefined) glideTimer.current = setTimeout(landGlide, rest)
  }
  /** For the handlers set up once (the wheel). */
  const glideToRef = useRef(glideTo)
  useLayoutEffect(() => {
    const same = (a: View | null, b: View) => !!a && a.cx === b.cx && a.cy === b.cy && a.k === b.k && a.token === b.token
    const was = drawnAt.current
    drawnAt.current = { v, rho, size }
    glideToRef.current = glideTo
    const stage = svgRef.current?.parentElement
    const g = glide.current
    const ours = same(g, v) || same(landing.current, v)
    if (g && same(g, v)) glide.current = null
    else if (g && !same(was.v, v) && !ours) {
      // The view was set some other way (a fit, a key, a button) part way through: that stands.
      glide.current = null
      clearTimeout(glideTimer.current)
    }
    if (stage && (was.size.w !== size.w || was.size.h !== size.h || was.rho !== rho || (!same(was.v, v) && !ours))) {
      // A view that changed without a picture (the house moved, a zoom button, a fit, the canvas
      // resized) may change again next frame: without its margin the drawing paints faster. It
      // gets it back once the view has stayed put.
      coolGlide(stage)
      clearTimeout(warmTimer.current)
      warmTimer.current = setTimeout(warmSoon, GLIDE_WARM_MS)
    }
    showGlide()
  })
  /** Put the margin on once nothing is being dragged; while something is, look again shortly. */
  const warmSoon = () => {
    const stage = svgRef.current?.parentElement
    if (!stage) return
    if (drag.current || pinch.current) warmTimer.current = setTimeout(warmSoon, GLIDE_WARM_MS)
    else warmGlide(stage)
  }
  useEffect(() => {
    warmTimer.current = setTimeout(warmSoon, GLIDE_WARM_MS)
    return () => clearTimeout(warmTimer.current)
    // Once, as the plan opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => () => clearTimeout(glideTimer.current), [])
  useLayoutEffect(() => {
    if (!fitting || !sized) return
    heldFit.current = v
    setView(v)
  }, [fitting, sized, v])

  // ---- Remembering the view (src/plan/viewMemory.ts) ----
  // What the handlers outside React need: where to remember, and the view and screen now.
  const live = useRef({ key: viewKey, view, fitToken, size, insets })
  useLayoutEffect(() => {
    live.current = { key: viewKey, view, fitToken, size, insets }
  })
  /** Whether these points (house frame) are in sight already, clear of what floats over the plan. */
  const showing = (pts: Vec2[]) => !fittingNow() && allInView(vRef.current, rhoRef.current, live.current.size, live.current.insets, pts)
  const fittingNow = () => !live.current.view || live.current.view.token !== live.current.fitToken
  // The selection's card opens over the right of the plan. Something picked from elsewhere (a list,
  // a key, search) that lies under it slides out by just enough to see it (src/plan/reveal.ts).
  // Something picked on the plan itself was where the person pointed: the plan holds still, so
  // the next click lands where they mean it to.
  const coveredRight = insets?.r ?? 0
  const selId = selection?.id
  const pressedAt = useRef(-Infinity)
  // The card's width settling just after the pick counts with it; widening later doesn't move the plan.
  const pickedAt = useRef({ id: selId, at: -Infinity })
  if (pickedAt.current.id !== selId) pickedAt.current = { id: selId, at: performance.now() }
  useEffect(() => {
    if (!frame || !selId) return
    const now = performance.now()
    if (drag.current || now - pressedAt.current < 1500 || now - pickedAt.current.at > 1000) return
    const slide = () => {
      const st = usePlan.getState()
      const cur = vRef.current
      const { size: sz, insets: ins } = live.current
      if (!st.plan || !st.selection || !ins) return
      const xs = selectionPoints(st.plan, st.selection).map(p => ((p[0] - cur.cx) * rc - (p[1] - cur.cy) * rs) * cur.k + sz.w / 2)
      const d = revealShift(xs, sz.w, ins) / cur.k
      if (d > 0) setView({ ...cur, cx: cur.cx + d * rc, cy: cur.cy - d * rs, token: live.current.fitToken })
    }
    slide()
    // Only as the selection or the card's width changes: panning afterwards is the person's own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selId, coveredRight])

  /** Remember the view, when it's one the person moved to (not a fit, which remembers itself). */
  const saveView = () => {
    const m = live.current
    if (m.key && m.view && m.view.token === m.fitToken && m.view !== heldFit.current) savePlanView(m.key, { cx: m.view.cx, cy: m.view.cy, k: m.view.k })
  }
  // A gesture or the wheel has ended: remember the view once it has drawn, so it's the latest.
  const [settled, setSettled] = useState(0)
  const settle = () => setSettled(n => n + 1)
  useEffect(() => {
    if (settled) saveView()
  }, [settled])
  // The house moved without a drag (a typed distance, Centre on block, an undo) while the view is
  // one the person set: the block stays where it is on screen and the house moves, as in a drag.
  const sat = useRef({ at: plan.placement, view, key: viewKey, survey })
  useLayoutEffect(() => {
    const was = sat.current
    sat.current = { at: plan.placement, view, key: viewKey, survey }
    const to = plan.placement
    if (was.view !== view || was.key !== viewKey || was.survey !== survey || !view || view.token !== fitToken) return
    if (was.at.e === to.e && was.at.n === to.n && was.at.rotation === to.rotation) return
    const [cx, cy] = centreWithBlockStill([view.cx, view.cy], was.at, to)
    setView({ ...view, cx, cy })
    settle()
  }, [plan.placement, view, viewKey, survey, fitToken])
  // Leaving (Back, the 3D view) or the page going away keeps it too, so a wheel that hasn't
  // settled yet isn't lost.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') saveView()
    }
    window.addEventListener('pagehide', saveView)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.removeEventListener('pagehide', saveView)
      document.removeEventListener('visibilitychange', onHide)
      saveView()
    }
  }, [])
  // Another project: back to where it was left there; a project not opened before fits, as it
  // always has. Another floor keeps the view as it is: one view serves the whole drawing.
  const shownFor = useRef(viewKey)
  useLayoutEffect(() => {
    if (shownFor.current === viewKey) return
    shownFor.current = viewKey
    // Just framed for a list's row: that's what to see now.
    if (!viewKey || Date.now() - focusedAt.current < 1000) return
    const r = loadPlanView(viewKey)
    if (isPlace(r)) {
      setView({ ...r, token: fitToken })
      setFitAs(null)
    } else {
      setView(null)
      setFitAs(r ? { target: r.fit, token: fitToken } : null)
    }
  }, [viewKey, fitToken])
  // A phone's sheet opens over the lower half of the plan, often on top of what was just tapped:
  // the plan slides up (at the same zoom) so the thing shows in the part left clear (PH-12).
  const lastDown = useRef<{ x: number; y: number; t: number } | null>(null)
  const sheet = touch?.phone ? (frame?.sheet ?? 0) : 0
  const lastSheet = useRef({ sheet, sel: selection?.id })
  useEffect(() => {
    const was = lastSheet.current
    lastSheet.current = { sheet, sel: selection?.id }
    const d = lastDown.current
    const tapped = !!d && performance.now() - d.t <= 1500
    // The one-line peek opening into the full card: the selection itself is what must show (src/phone/SelectionPeek.tsx).
    const opened = !tapped && !!selection && was.sel === selection.id && sheet > was.sheet
    const y = tapped ? d!.y : opened ? selectionScreenY(plan, selection!, vRef.current, rhoRef.current, size) : null
    if (!sheet || !selection || y === null) return
    lastDown.current = null
    const now = vRef.current
    const to = clearOfSheet(y, size.h, frame?.insets.t ?? 0, sheet)
    if (!to) return
    // Slide the page by `to` pixels: what was at the tap ends up in the middle of the clear part.
    const qy = to / now.k
    setView({ ...now, cx: now.cx - qy * Math.sin(rhoRef.current), cy: now.cy - qy * Math.cos(rhoRef.current), token: fitToken })
    // Once for each tap that a sheet then covers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet, selection])

  // A list's row asks for something to be framed (src/plan/planFocus.ts), often on another level:
  // the level's own view (above) gives way to it.
  useEffect(
    () =>
      usePlanFocus.subscribe(f => {
        focusedAt.current = Date.now()
        // Already in sight (on whichever level): the plan stays where it is.
        if (showing(f.of)) return
        setView(null)
        setFitAs(null)
        setAround({ pts: f.pts, token: live.current.fitToken })
      }),
    [],
  )

  // The + and − buttons, their keys and ⌘K: zoom about the middle of the part of the plan nothing covers.
  useEffect(() => {
    let seen = usePlanZoom.getState().n
    return usePlanZoom.subscribe(z => {
      if (z.n === seen) return
      seen = z.n
      const { size: sz, insets } = live.current
      const ins = insets ?? { l: 0, r: 0, t: 0, b: 0 }
      const mid: Pt = [(ins.l + sz.w - ins.r) / 2, (ins.t + sz.h - ins.b) / 2]
      cancelAnimationFrame(zoomFrame.current)
      setView(zoomAbout(vRef.current, rhoRef.current, sz, mid, z.factor))
      settle()
    })
  }, [])
  const S = (p: Vec2): Vec2 => {
    const x = p[0] - v.cx
    const y = p[1] - v.cy
    return [(x * rc - y * rs) * v.k + size.w / 2, -(x * rs + y * rc) * v.k + size.h / 2]
  }
  const W = (sx: number, sy: number): Vec2 => {
    const qx = (sx - size.w / 2) / v.k
    const qy = -(sy - size.h / 2) / v.k
    return [qx * rc + qy * rs + v.cx, -qx * rs + qy * rc + v.cy]
  }
  // Site features: drawings under the plan, features on it, and their tools, which take over clicks and keys while picked.
  const site = useSitePlan({
    survey,
    placement: plan.placement,
    S,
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
    pickAt: (world, sx, sy) => pickAt(world, sx, sy, true, false) as Exclude<Hit, { type: 'sketch' }> | null,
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
    W,
    k: v.k,
    size,
    edits: !viewOnly,
    lengths: tool === 'select' && !viewOnly && !guarded && !site.active && !flow.active && !sections.active && !brush.active,
    cursor,
    snaps: dragKind ? ['joint', 'areaVertex', 'roofVertex', 'furniture', 'sketch'].includes(dragKind) : ['wall', 'retaining', 'area', 'roof', 'stair', 'furniture', 'sketch', 'path', 'steps', 'bed', 'fence'].includes(tool),
  })
  const path = (pts: Vec2[], close = true) =>
    pts.length ? `M${pts.map(p => S(p).map(n => n.toFixed(1)).join(' ')).join('L')}${close ? 'Z' : ''}` : ''
  const tol = 10 / v.k
  // Furniture snaps to a wall when its edge comes within a few pixels, but never from far off.
  const furnTol = Math.min(14 / v.k, 0.25)
  /** The round handle in front of a selected piece of furniture that turns it. */
  const turnHandle = (f: Furniture) => furnitureToPlan(f, [0, -f.depth / 2 - 22 / v.k])

  // The piece the Furniture tool would place, following the pointer (not over the selected piece, which drags instead).
  const ghost = (() => {
    if (tool !== 'furniture' || !cursor || dragKind) return null
    if (selFurniture && furnitureContains(selFurniture, cursor.p)) return null
    const f = newFurniture(furnitureDefaults.kind, level, cursor.p, furnitureDefaults.rotation)
    if (!f) return null
    const fit = fitFurniture(f, cursor.p, walls, { tol: furnTol, free: cursor.kind === 'free' })
    return { item: { ...f, at: fit.at, rotation: fit.rotation }, fit }
  })()

  // The plan before the run of walls being drawn now, so the floor type question waits until the
  // run ends (closed, double-clicked or Esc) rather than popping up over the drawing mid-run.
  const chainStart = useRef<{ plan: Plan; level: string } | null>(null)
  const askAfterChain = () => {
    const c = chainStart.current
    chainStart.current = null
    if (!c) return
    // A house's first walls: its floor starts at the mean ground under them (src/plan/levelGround.ts).
    floorToFirstWalls(c.plan, survey, terrain.grid)
    wallsPlaced(c.plan, c.level)
  }
  // Switching tool or level drops the run, and leaving the plan ends it: ask then.
  useEffect(() => askAfterChain, [draftKey])
  /** The walls of a run drawn by a face so far, so each corner can meet the next wall. */
  const faceRun = useRef<FaceRun>({ ids: [] })
  /**
   * The run of walls being drawn, wall by wall: the plan before and after each, and the run's
   * corners once it was in (`at`: how many of them stand now). Undo and Redo part way through a
   * run take the run's corners with its walls, so the next wall starts from a corner that is
   * still there (draw-04).
   */
  const runSteps = useRef<{ at: number; steps: { before: Plan; after: Plan; chain: Vec2[]; face: FaceRun }[] }>({ at: 0, steps: [] })
  const forgetRun = () => {
    runSteps.current = { at: 0, steps: [] }
  }
  useEffect(() => forgetRun, [draftKey])
  /** A corner of the run went down, from the plan as it was `before`: with its wall, or (one already there) without. */
  const noteRunStep = (before: Plan, corners: Vec2[]) => {
    const r = runSteps.current
    const after = usePlan.getState().plan!
    // No wall was added: Undo takes this corner off on its own (looseCorner, below).
    if (after === before) return
    r.steps = [...r.steps.slice(0, r.at), { before, after, chain: corners, face: faceRun.current }]
    r.at = r.steps.length
  }
  /** The plan changed under a run: when Undo or Redo took it to before or after one of the run's walls, the run's corners follow. */
  const followRun = useEffectEvent((now: Plan) => {
    const r = runSteps.current
    if (!r.at && !r.steps.length) return
    if (r.at > 0 && now === r.steps[0].before) {
      // Every wall of the run is undone: only its first corner is left, and nothing to ask about.
      r.at = 0
      chainStart.current = null
      faceRun.current = { ids: [] }
      const first = r.steps[0].chain.slice(0, 1)
      updateDraft(() => ({ chain: first, typed: '' }))
      return
    }
    const i = r.steps.findIndex(s => s.after === now)
    if (i < 0 || i + 1 === r.at) return
    r.at = i + 1
    chainStart.current ??= { plan: r.steps[0].before, level }
    faceRun.current = r.steps[i].face
    const corners = r.steps[i].chain
    updateDraft(() => ({ chain: corners, typed: '' }))
  })
  useEffect(
    () =>
      usePlan.subscribe((s, prev) => {
        if (s.plan && s.plan !== prev.plan) followRun(s.plan)
      }),
    [],
  )
  /** Whether the run's last corner is down with no wall of its own in the plan: its first corner, or one put on a wall already there. */
  const looseCorner = () => {
    const r = runSteps.current
    return chain.length > (r.at > 0 ? r.steps[r.at - 1].chain.length : 0)
  }
  const finishChain = () => {
    forgetRun()
    updateDraft(() => ({ chain: [], typed: '' }))
    askAfterChain()
  }

  /**
   * Where the side being drawn from `a` ends: at the pointer, or where what's typed puts it (src/pointer/typedEntry.ts).
   * A plain length runs square to the nearest step (snap.ts typedLengthEnd) unless snapping is held off; a typed angle or offset is exact.
   */
  function typedEnd(a: Vec2, toward: Vec2): Vec2 | null {
    if (!typed) return Math.hypot(toward[0] - a[0], toward[1] - a[1]) > 1e-6 ? toward : null
    const p = typedPoint(a, toward, typed)
    if (!p || typed.includes('<') || typed.startsWith('@')) return p
    return typedLengthEnd(a, toward, Math.hypot(p[0] - a[0], p[1] - a[1]), cursor?.kind === 'free')
  }

  /** Which side a wall drawn by a face goes from the face points so far: the run's turn, else the marker. */
  const faceSide = (pts: Vec2[]): Side => {
    // The house frame's side that looks right on screen (the plan is drawn with its y axis flipped).
    const o = S([0, 0])
    const x = S([1, 0])
    const y = S([0, 1])
    const screenRight: Side = (x[0] - o[0]) * (y[1] - o[1]) - (x[1] - o[1]) * (y[0] - o[0]) > 0 ? 1 : -1
    return bodySide(wallFace, pts, startSide(wallFace, screenRight, faceFlipped))
  }

  const placeWallPoint = (p: Vec2) => {
    if (chain.length === 0) {
      faceRun.current = { ids: [] }
      forgetRun()
      setChain([p])
      return
    }
    const last = chain[chain.length - 1]
    // The second click of the double-click that finishes a run lands on the corner just put down: nothing to draw, nothing to say (draw-15).
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) < SAME_CORNER) return
    const first = chain[0]
    const closes = chain.length > 1 && Math.hypot(p[0] - first[0], p[1] - first[1]) < 0.002
    let end: Vec2 = closes ? first : p
    chainStart.current ??= { plan: usePlan.getState().plan!, level }
    const now = usePlan.getState().plan!
    // Drawn by a face: the run's walls so far take the new corner, and the new wall goes in, as one step.
    const pts = [...chain, end]
    const step = byFace ? faceRunStep(now, level, faceRun.current, pts, closes, faceSide(pts), wallStyle) : null
    if (step ? !step.added : wallAlreadyThere(now, level, last, end, wallStyle.kind)) {
      // Nothing is added, and the run carries on from here.
      notify('There’s already a wall there, so no new one was drawn.')
    } else {
      // A wall wholly inside the house is an inside wall, whatever outside type the tool is set to.
      const style = step ? step.style : wallStyleAt(now, level, last, end, wallStyle)
      if (step) {
        commit(() => step.plan)
        faceRun.current = step.run
      } else {
        const to = end
        commit(pl => drawWall(pl, level, last, to, style))
        // An end that stopped just short of a wall was joined to it: the run carries on from where the wall now ends.
        const made = usePlan.getState().plan!.walls.at(-1)
        if (!closes && made && !now.walls.some(w => w.id === made.id) && Math.hypot(made.b[0] - to[0], made.b[1] - to[1]) < 0.5) end = made.b
      }
      // A wall that closed round a space made its room in the same step (src/plan/autoRooms.ts): say so.
      const room = roomsMadeNote(now, usePlan.getState().plan!)
      notify(style === wallStyle ? room : `Inside the house, so it’s an internal wall (${Math.round(style.thickness * 1000)} mm). Its Kind can be changed.${room ? ` ${room}` : ''}`)
      sayIfPlacedTwice(now)
    }
    // Walls that close round a space make a room: its floor type, or a retaining wall, is asked
    // about when the run ends (finishChain).
    if (closes) finishChain()
    else {
      const corners = [...chain, end]
      noteRunStep(now, corners)
      updateDraft(() => ({ chain: corners, typed: '' }))
    }
  }

  /**
   * The Retaining wall tool, as the Wall tool does: click its start, then each corner; double-click
   * or Esc ends the run. The first piece opens its panel, which asks once (which side, how high) for
   * the whole run; each piece after it carries on from the last, holding back the same side.
   */
  const placeRetainingPoint = (p: Vec2) => {
    // While the wall just drawn asks for its earth side by a click, that click answers it and starts nothing.
    if (waitingForSide()) return
    if (chain.length === 0) {
      forgetRun()
      setChain([p])
      return
    }
    const a = chain[chain.length - 1]
    if (Math.hypot(p[0] - a[0], p[1] - a[1]) < 0.05) return
    const before = usePlan.getState().plan!
    const w = newRetainingWall(plan, level, a, p, retainingThickness, survey.origin, terrain.grid)
    if (chain.length < 2 || !extendRun(w, survey.origin, terrain.grid)) placeRetainingWall(w)
    // An end that stopped just short of another wall's end was joined to it: the run carries on from the corner.
    const made = usePlan.getState().plan?.walls.find(x => x.id === w.id)
    const at = made && Math.hypot(made.b[0] - p[0], made.b[1] - p[1]) < 0.6 ? made.b : p
    const corners = [...chain, at]
    noteRunStep(before, corners)
    updateDraft(() => ({ chain: corners, typed: '' }))
    notify(null)
  }

  /** The second click of the double-click that closes an outline, on the corner its first click put down. */
  const onLastCorner = (p: Vec2) => {
    const last = areaPts.at(-1)
    return !!last && Math.hypot(p[0] - last[0], p[1] - last[1]) < SAME_CORNER
  }

  const AREA_NAMES = { slab: 'Concrete slab', driveway: 'Driveway', deck: 'Deck', garden: 'Garden' } as const
  /**
   * An area from its corners: it goes with the site, or the level whose walls it touches, and its
   * top starts from the natural ground under it, or a step below the floor it touches (src/plan/areaLevel.ts).
   */
  const closeArea = (drawn: Vec2[]) => {
    const pts = withoutRepeats(drawn)
    if (pts.length >= 3) {
      const ccw = signedArea(pts) < 0 ? [...pts].reverse() : pts
      const kind = areaDefault
      const place = newAreaFields(plan, kind, ccw, level, survey.origin, terrain.grid)
      commit(pl => addArea(pl, level, ccw, AREA_NAMES[kind], kind, place))
      const created = usePlan.getState().plan!.areas.at(-1)
      if (created) select({ type: 'area', id: created.id })
      if (place.said) notify(place.said)
    }
    setAreaPts([])
  }

  const closeRoof = (pts: Vec2[]) => {
    if (pts.length >= 3) {
      const before = usePlan.getState().plan!.roofs.length
      commit(pl => addRoof(pl, level, pts, roofDefaults))
      const after = usePlan.getState().plan!.roofs
      if (after.length > before) {
        const made = after.at(-1)!
        select({ type: 'roof', id: made.id })
        // An outline drawn wholly under the storey above: say so where it's made, with the way out.
        const over = roofCoveredBy(usePlan.getState().plan!, made)
        if (over)
          showToast({
            text: `${over.name} is built over all of this roof, so it would be inside that level.`,
            link: {
              label: `Move it up to ${over.name}`,
              go: () => {
                const st = usePlan.getState()
                // Already moved or deleted since (from its card, say): nothing to do.
                const still = st.plan?.roofs.find(r => r.id === made.id)
                if (!still || !roofCoveredBy(st.plan!, still)) return
                st.commit(pl => moveRoofUp(pl, made.id))
                st.setActiveLevel(over.id)
                st.select({ type: 'roof', id: made.id })
              },
            },
          })
      }
    }
    setAreaPts([])
  }

  /**
   * Roof one building: a click inside the walls roofs every level of the building clicked, each
   * over the part with no other level built over it (roofTheHouse), as one undo step. The roof
   * under the click is picked; when that's on a storey built over these walls, that storey shows
   * and a toast says so with Undo. Run again, it replaces the roofs it made before.
   */
  const roofThisBuilding = (at: Vec2) => {
    const st = usePlan.getState()
    const before = st.plan!
    const next = roofTheHouse(before, roofDefaults, { level, at })
    // The roof over the click: on this level, else the highest one over it.
    const over = (p: Plan) =>
      roofAtPoint(roofsOverLevel(p, level), at, 0) ??
      [...p.roofs].filter(r => r.pts.length >= 3 && pointInPolygon(at[0], at[1], r.pts)).sort((x, y) => roofEavesRL(p, y) - roofEavesRL(p, x))[0]
    if (next === before) {
      const there = over(before)
      if (!there) {
        notify('Click inside a building’s walls to roof it. To draw a roof of any shape, choose Draw a roof outline.')
        return
      }
      if (there.level !== level) st.setActiveLevel(there.level)
      st.select({ type: 'roof', id: there.id })
      notify(`This building is roofed already, so ${roofName(before, there)} is selected. Change it in its settings.`)
      return
    }
    commit(() => next)
    const made = next.roofs.filter(r => !before.roofs.some(b => b.id === r.id))
    const replaced = before.roofs.some(b => !next.roofs.some(r => r.id === b.id))
    const names = made.map(r => roofName(next, r))
    const said = `${names.length > 1 ? `Roofed: ${names.join('; ')}.` : ''}${replaced ? ' The roofs it made here before are replaced; roofs you drew are kept.' : ''}`.trim()
    // The roof under the click on this level, else one just made on it (a lower roof beside the
    // storey above), else the one over the click on the storey above.
    const here = roofsOverLevel(next, level)
    const under = over(next)
    const there = under && here.some(r => r.id === under.id) ? under : (made.find(r => here.some(h => h.id === r.id)) ?? under)
    if (!there) {
      notify(said || null)
      return
    }
    st.select({ type: 'roof', id: there.id })
    if (here.some(r => r.id === there.id)) {
      notify(said || null)
      return
    }
    const name = levelById(next, there.level)?.name ?? 'The level above'
    st.setActiveLevel(there.level)
    notify(said || null)
    undoToastFor(`${name} is built over these walls, so the roof is on ${name}, which is showing now.`, () => usePlan.getState().setActiveLevel(level))
  }

  /** Direction from the stair's start towards the cursor: square to the house unless snapping is off. */
  const stairAngle = (from: Vec2, to: Vec2, free: boolean): number | null => {
    const dx = to[0] - from[0]
    const dy = to[1] - from[1]
    if (Math.hypot(dx, dy) < 0.05) return null
    const a = (Math.atan2(dy, dx) * 180) / Math.PI
    return free ? Math.round(a) : ((Math.round(a / 90) * 90) % 360 + 360) % 360
  }

  /** Where each roof edge's marker sits: the middle of the edge, out in the overhang. */
  const roofMarkers = (r: Roof): Vec2[] =>
    r.pts.map((p, i) => {
      const q = r.pts[(i + 1) % r.pts.length]
      const d: Vec2 = [q[0] - p[0], q[1] - p[1]]
      const l = Math.hypot(d[0], d[1]) || 1
      const out = Math.max(r.overhang / 2, 14 / v.k)
      return [(p[0] + q[0]) / 2 + (d[1] / l) * out, (p[1] + q[1]) / 2 - (d[0] / l) * out] as Vec2
    })

  const nearestWall = (p: Vec2): { wall: Wall; offset: number } | null => {
    let best: { wall: Wall; offset: number } | null = null
    let bestD = Infinity
    // Doors and windows go in the house's walls, not retaining walls.
    for (const w of houseWalls(walls)) {
      const c = closestOnSegment(p, w.a, w.b)
      if (c.dist < w.thickness / 2 + tol && c.dist < bestD) {
        bestD = c.dist
        best = { wall: w, offset: Math.round(c.t * wallLength(w) * 100) / 100 }
      }
    }
    return best
  }

  const openingHit = (p: Vec2): Opening | null => {
    for (const o of plan.openings) {
      const w = walls.find(x => x.id === o.wall)
      if (!w) continue
      const c = closestOnSegment(p, w.a, w.b)
      const s = c.t * wallLength(w)
      if (c.dist < w.thickness / 2 + 4 / v.k && Math.abs(s - o.offset) < o.width / 2) return o
    }
    return null
  }

  /** Where a pointer is on the plan, in pixels from its top left. */
  const local = (e: ReactPointerEvent<SVGSVGElement>): Pt => {
    const rect = canvasRect()
    return [e.clientX - rect.left, e.clientY - rect.top]
  }

  /** Drop what a finger started (a drag, or a drag's changes) when a second finger turns it into a pinch. */
  const cancelDrag = () => {
    landGlide()
    clearTimeout(fingerHold.current?.timer)
    fingerHold.current = null
    const d = drag.current
    drag.current = null
    downAt.current = null
    setDragKind(null)
    // A drag that was drawing: the first point it put down goes again.
    if (d?.type === 'draw' && d.placedFirst) drawRun().drop()
    // The sketch and landscape layers let go of what they were dragging; the plan goes back below.
    if (d?.type === 'sketch') sk.release()
    if (d?.type === 'land') ld.release()
    if (d?.type === 'brush') brush.cancel()
    else if (d && d.type !== 'pan') {
      const start = usePlan.getState().gestureStart
      if (start) usePlan.setState({ plan: start, gestureStart: null })
      setCursor(null)
    }
  }

  /**
   * Esc while a drag is under way puts things back where the drag began (TI-03), as the grading
   * brush drops its stroke: the house, a wall, a corner, a piece, a group. True when it did.
   */
  const escapeDrag = (): boolean => {
    const d = drag.current
    if (!d || !ESC_CANCELS.has(d.type)) return false
    if (d.type === 'move' || d.type === 'houseTurn') setView(d.start)
    if (d.type === 'box') setBox(null)
    cancelDrag()
    escaped.current = true
    notify('Put back where it was.')
    return true
  }

  const stopZoom = () => cancelAnimationFrame(zoomFrame.current)

  /** A double tap: zoom in about the finger, quickly and smoothly. */
  const zoomInAt = (s: Pt) => {
    stopZoom()
    const start = v
    let t0 = -1
    const step = (now: number) => {
      if (t0 < 0) t0 = now
      const t = Math.min((now - t0) / 220, 1)
      setView(clampToBounds(zoomStep(start, rho, size, s, DOUBLE_TAP_ZOOM, t), panBounds))
      if (t < 1) zoomFrame.current = requestAnimationFrame(step)
      else settle()
    }
    zoomFrame.current = requestAnimationFrame(step)
  }
  useEffect(() => () => cancelAnimationFrame(zoomFrame.current), [])

  /** A tap that didn't move: true when it was the second of a double tap, and zoomed. */
  const doubleTapped = (e: ReactPointerEvent<SVGSVGElement>, s: Pt): boolean => {
    const tap = { t: e.timeStamp, x: s[0], y: s[1] }
    if (isDoubleTap(lastTap.current, tap)) {
      lastTap.current = null
      zoomInAt(s)
      return true
    }
    lastTap.current = tap
    return false
  }

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    // A wheel pan or zoom not yet drawn is drawn now, and the press is read from that drawing
    // (editor-02): where it lands, what is under it and how near counts all go by the plan as it
    // is seen. Only the drawing that would follow the press anyway, brought forward.
    if (glide.current && !fingers.current.size) {
      flushSync(landGlide)
      pressNow.current(e)
    } else press(e)
  }
  /** A press on the plan, read with this drawing's view. */
  const press = (e: ReactPointerEvent<SVGSVGElement>) => {
    const [downX, downY] = local(e)
    lastDown.current = { x: downX, y: downY, t: performance.now() }
    pressedAt.current = performance.now()
    flow.leave()
    if (touch && e.pointerType === 'touch') {
      fingers.current.set(e.pointerId, local(e))
      if (fingers.current.size >= 2) {
        // A second finger: whatever the first one started becomes a pinch.
        svgRef.current!.setPointerCapture(e.pointerId)
        cancelDrag()
        stopZoom()
        const [a, b] = [...fingers.current.values()]
        pinch.current = { start: viewNow(), from: [a, b] }
        afterPinch.current = true
        if (!view || view.token !== fitToken) setView(v)
        return
      }
    }
    if (viewOnly) {
      // View: a finger only pans, and a tap reads (on the way up).
      const [sx, sy] = local(e)
      downAt.current = { x: sx, y: sy }
      svgRef.current!.setPointerCapture(e.pointerId)
      stopZoom()
      if (!view || view.token !== fitToken) setView(v)
      drag.current = { type: 'pan', sx, sy, start: viewNow() }
      return
    }
    stopZoom()
    startPointer(e)
    setDragKind(drag.current?.type ?? null)
  }
  pressNow.current = press

  // The line about walls on one another stays while the wall it names is selected.
  const stackNote = useRef<{ text: string; id: string } | null>(null)
  const noteStack = (stack: Wall[], id: string) => {
    const text = stackNotice(stack, id)
    stackNote.current = text ? { text, id } : null
    notify(text)
  }
  useEffect(() => {
    const note = stackNote.current
    if (!note || (selection?.type === 'wall' && selection.id === note.id)) return
    stackNote.current = null
    if (usePlan.getState().notice === note.text) notify(null)
  }, [selection, notify])

  type Hit =
    | { type: 'opening'; item: Opening }
    | { type: 'room'; item: Room }
    | { type: 'furniture'; item: Furniture }
    | { type: 'stair'; item: Stair }
    | { type: 'wall'; item: Wall; stack: Wall[] }
    | { type: 'area'; item: Area }
    | { type: 'roof'; item: Roof }
    | { type: 'sketch'; item: SketchItem }

  /**
   * What a click at a point picks, in order: a door or window, a room's name, furniture, a
   * stair, a wall, an area, a roof. `insideRooms` also picks a room by a tap anywhere in it,
   * as a finger on a phone expects. Where walls sit on one another it picks the selected one,
   * else the top one, with the whole stack so a second click can step to the next.
   */
  const pickAt = (world: Vec2, sx: number, sy: number, insideRooms = false, sketch = true): Hit | null => {
    const op = openingHit(world)
    if (op) return { type: 'opening', item: op }
    const room = plan.rooms.find(r => r.level === level && Math.abs(S(r.at)[0] - sx) < 40 && Math.abs(S(r.at)[1] - sy) < 16)
    if (room) return { type: 'room', item: room }
    const piece = [...furniture].reverse().find(f => furnitureContains(f, world))
    if (piece) return { type: 'furniture', item: piece }
    const stair = [...stairs].reverse().find(st => stairContains(st, world))
    if (stair) return { type: 'stair', item: stair }
    const stack = wallStackAt(walls, w => {
      const poly = polys.get(w.id)
      return (poly && pointInPolygon(world[0], world[1], poly)) || closestOnSegment(world, w.a, w.b).dist < w.thickness / 2 + (touch?.phone ? TOUCH_PICK_PX : 3) / v.k
    })
    const wall = pickFromStack(stack, selection?.type === 'wall' ? selection.id : undefined)
    if (wall) return { type: 'wall', item: wall, stack }
    // Sketch lines and kept measurements: on their line, before the area or roof they're drawn over.
    const sketchItem = sketch ? sk.hit(world) : null
    if (sketchItem) return { type: 'sketch', item: sketchItem }
    // A door's leaf and swing arc, out past its wall (an outward door's lie over bare ground): src/plan/openingHit.ts.
    const swing = doorSwingAt(plan.openings, walls, world, 4 / v.k)
    if (swing) return { type: 'opening', item: swing }
    const area = plan.areas.find(a => pointInPolygon(world[0], world[1], a.pts))
    if (area) return { type: 'area', item: area }
    if (insideRooms) {
      const shape = roomShape({ id: 'probe', level, name: '', at: world }, faces)
      const inRoom = shape && plan.rooms.find(r => r.level === level && pointInPolygon(r.at[0], r.at[1], shape.centre))
      if (inRoom) return { type: 'room', item: inRoom }
    }
    // Roofs: anywhere inside one (the rest come first, above), or on its edge.
    const roof = roofAtPoint(roofs, world, 6 / v.k)
    if (roof) return { type: 'roof', item: roof }
    return null
  }

  /** What lies flat under a point (src/plan/floorPick.ts): the next of them to pick if this press turns out a click, and when a floor was last pressed. */
  const floorNext = useRef<Selection | null>(null)
  const lastFloorPress = useRef(0)

  /**
   * What every drawing tool snaps a point to: the walls it can see and the sketch layer; for Measure and
   * Sketch, wall faces too. Shift (kept in `shift` as the pointer moves) holds the line square.
   * `o.guides` takes the sketch's place: a sketch point being dragged snaps to the rest of it.
   */
  const snapHere = (raw: Vec2, o: { anchor?: Vec2 | null; points?: Vec2[]; free: boolean; guides?: Guides }) =>
    snap(raw, { walls: snapWalls, faint: faintWalls, guides: tool === 'measure' || tool === 'sketch' || byFace ? faceSnaps : guides, tol, ortho: shift.current, ...o })

  /** The run a drag would draw on from, with the tool out now: its last point, ending it, and dropping a lone first point. */
  const drawRun = (): { last: Vec2 | null; end: () => void; drop: () => void } => {
    if (sections.active) return { last: useSections.getState().drawing?.a ?? null, end: startSectionLine, drop: startSectionLine }
    if (tool === 'measure') return { last: mn.last, end: () => void mn.dblclick(), drop: mn.drop }
    if (tool === 'sketch') return { last: sk.last, end: sk.end, drop: sk.end }
    const clearStair = () => updateDraft(() => ({ stairStart: null }))
    if (tool === 'stair') return { last: stairStart, end: clearStair, drop: clearStair }
    return { last: chain.at(-1) ?? null, end: finishChain, drop: finishChain }
  }

  /**
   * A drawing press moving: once past its slop it's a drag, and the press point goes down as a
   * click would put it (unless the press was on the run's last point, which it carries on from).
   * Pressed away from a run under way, the run ends first and the point goes down on the next move,
   * once the plan has caught up.
   */
  const moveDrawDrag = (d: Extract<Drag, { type: 'draw' }>, sx: number, sy: number, free: boolean, shiftKey: boolean) => {
    if (d.pending) {
      d.pending = false
      d.placedFirst = true
      clickAt(d.world, free, shiftKey)
      return
    }
    if (d.started || !pastSlop({ x: d.sx, y: d.sy }, { x: sx, y: sy }, d.slop)) return
    d.started = true
    const run = drawRun()
    if (run.last && continuesRun({ x: d.sx, y: d.sy }, { x: S(run.last)[0], y: S(run.last)[1] })) return
    if (run.last) {
      run.end()
      d.pending = true
      return
    }
    d.placedFirst = true
    clickAt(d.world, free, shiftKey)
  }

  /** The release of a drag that drew: the next click, at the release (a typed length still sets a wall's length). */
  const endDrawDrag = (d: Extract<Drag, { type: 'draw' }>, world: Vec2, free: boolean, shiftKey: boolean) => {
    shift.current = shiftKey
    if (d.pending) {
      // Let go before the plan caught up: the press point starts the next run.
      clickAt(d.world, free, shiftKey)
      return
    }
    const from = chain.at(-1)
    if ((tool === 'wall' || tool === 'retaining') && typed && from) {
      const end = typedEnd(from, snapHere(world, { anchor: from, points: chain.slice(0, 1), free }).p)
      if (end) {
        if (tool === 'wall') placeWallPoint(end)
        else placeRetainingPoint(end)
        return
      }
    }
    clickAt(world, free, shiftKey)
  }

  const startPointer = (e: ReactPointerEvent<SVGSVGElement>) => {
    const rect = canvasRect()
    const sx = e.clientX - rect.left
    const sy = e.clientY - rect.top
    const world = W(sx, sy)
    downAt.current = { x: sx, y: sy }
    shift.current = e.shiftKey
    escaped.current = false
    floorNext.current = null
    svgRef.current!.setPointerCapture(e.pointerId)
    if (!view || view.token !== fitToken) setView(v) // freeze the fitted view once the user interacts

    // The street question: a side of the block clicked is its answer (on pointer-up); a drag still pans.
    streetPress.current = askingStreet && frame && !viewOnly ? streetEdgeAt(sx, sy) : null
    if (streetPress.current !== null) {
      drag.current = { type: 'pan', sx, sy, start: viewNow() }
      return
    }
    const spaceHeld = e.button !== 1 && e.button !== 2 && habits.space.grab()
    // A press and drag with a tool that draws point to point draws, from here to the release (src/pointer/dragDraw.ts).
    const drawDrag =
      e.button === 0 && !spaceHeld && !site.active && !flow.active && !brush.active && dragDraws({ tool, wallMode, sketchMode, sectionLine: sections.active })
    if (drawDrag) {
      const slop = touch && e.pointerType === 'touch' ? TAP_SLOP : DRAW_SLOP
      drag.current = { type: 'draw', sx, sy, world, slop, started: false, pending: false, placedFirst: false }
      return
    }
    if (e.button === 1 || e.button === 2 || spaceHeld || site.active || flow.active || sections.active || (brush.active && !brush.painting)) {
      // With a site tool (or picking a contour or an earth side), a click acts on pointer-up and a drag pans.
      drag.current = { type: 'pan', sx, sy, start: viewNow() }
      return
    }

    if (brush.down(world)) {
      drag.current = { type: 'brush' }
      return
    }

    if (tool === 'move' && grabHouseTurn(sx, sy)) return
    if (tool === 'move') {
      beginGesture()
      drag.current = { type: 'move', startWorld: world, startPlacement: plan.placement, start: v, rings: houseOutline(plan).rings, plan }
      return
    }

    if (tool === 'furniture' && (grabTurnHandle(sx, sy) || grabFurniture(world, true))) return

    // The Rectangle room: a press and drag goes from one corner to the opposite one.
    if (rectRoom.down(world, e)) {
      drag.current = { type: 'rect' }
      return
    }

    if (tool !== 'select') {
      // Drawing tools act on click (pointer up); dragging pans.
      drag.current = { type: 'pan', sx, sy, start: viewNow() }
      return
    }

    // A finger (AP-01): only what is already selected moves at once. Anywhere else a drag pans, a tap
    // picks what is there (on the way up), and a press held still picks it up to drag (src/pointer/fingerPress.ts).
    if (touch && e.pointerType === 'touch' && fingerPress({ onSelection: grabsSelection(world, sx, sy), dist: 0, ms: 0, lifted: false }) === 'waiting') {
      const press: SelectPress = { button: 0, clientX: e.clientX, clientY: e.clientY, shiftKey: false, ctrlKey: false, metaKey: false, timeStamp: e.timeStamp }
      const pan: Drag = { type: 'pan', sx, sy, start: viewNow() }
      drag.current = pan
      clearTimeout(fingerHold.current?.timer)
      fingerHold.current = {
        world,
        sx,
        sy,
        press,
        timer: setTimeout(() => {
          const f = fingerHold.current
          if (!f || drag.current !== pan) return
          fingerHold.current = null
          selectPressNow.current(f.world, f.sx, f.sy, f.press)
          // Picked up: a little buzz says the finger now carries it.
          const now = drag.current as Drag | null
          if (now && now.type !== 'pan') {
            navigator.vibrate?.(10)
            setDragKind(now.type)
          }
        }, HOLD_MS),
      }
      return
    }
    selectPress(world, sx, sy, e)
  }

  /** A press on one of the selected roof's end markers (G, H or the skillion's low side) switches that end. */
  const roofMarkerPress = (r: Roof, sx: number, sy: number): boolean => {
    const m = hasRoofMarkers(r) ? roofMarkers(r).findIndex((p, i) => roofSide(r, i) === 'eaves' && Math.hypot(S(p)[0] - sx, S(p)[1] - sy) < 11) : -1
    if (m < 0) return false
    if (hasLowSide(r)) commit(p => updateRoof(p, r.id, { lowEdge: m }))
    else {
      // Two gable ends can't share a corner: a new gable hips its neighbours, and says so.
      const { gables, hipped } = toggleGable(r.gables, r.pts.length, m)
      commit(p => updateRoof(p, r.id, { gables }))
      notify(hipped ? `Two gable ends can’t share a corner, so the ${hipped > 1 ? 'ends either side are' : 'end next to it is'} hipped now.` : null)
    }
    return true
  }

  /** A press on the plan with Select, and what it picks or starts to drag: a mouse's at once, a finger's on a tap or a hold. */
  const selectPress = (world: Vec2, sx: number, sy: number, e: SelectPress) => {
    // The selected roof's end markers sit over the walls' length labels: a press on one is the marker's, not the label's.
    if (!group && selection?.type === 'roof' && !modKey(e) && !e.shiftKey && !guarded && useDormerPlace.getState().roof !== selection.id) {
      const r = plan.roofs.find(x => x.id === selection.id)
      if (r && roofMarkerPress(r, sx, sy)) return
    }
    // A press on a wall's length types it, there (src/pointer/useDimLabels.tsx).
    if (habits.dimPress(e)) return
    // Ctrl/⌘ and a click adds an item to the group, or takes it out.
    const mod = modKey(e)
    if (mod || e.shiftKey) {
      const hit = mod ? pickAt(world, sx, sy) : null
      if (hit) {
        toggleSelect({ type: hit.type, id: hit.item.id })
        drag.current = { type: 'pan', sx, sy, start: viewNow() }
        return
      }
      // On empty ground, Shift or Ctrl/⌘ and a drag draws a box (a plain drag still pans).
      if (!pickAt(world, sx, sy)) {
        drag.current = { type: 'box', from: world, fromPx: [sx, sy], add: mod }
        return
      }
    }
    // Outside Design and Earthworks a press only selects (and a drag pans); what is already selected can be dragged.
    if (guarded && !grabsSelection(world, sx, sy)) {
      const hit = pickAt(world, sx, sy)
      if (!hit || !isSel(hit.type, hit.item.id)) select(hit ? { type: hit.type, id: hit.item.id } : null)
      drag.current = { type: 'pan', sx, sy, start: viewNow() }
      return
    }
    // Handles on the selected wall or area first.
    if (!group && selection?.type === 'wall') {
      const w = walls.find(x => x.id === selection.id)
      if (w && !(houseLocked && !isRetaining(w))) {
        for (const [end, other] of [
          [w.a, w.b],
          [w.b, w.a],
        ] as [Vec2, Vec2][]) {
          const [hx, hy] = S(end)
          if (Math.hypot(hx - sx, hy - sy) < 9) {
            const attached = walls.filter(x => near(x.a, end) || near(x.b, end))
            beginGesture()
            drag.current = {
              type: 'joint',
              level,
              from: end,
              anchor: attached.length === 1 ? other : null,
              exclude: new Set(attached.map(x => x.id)),
            }
            return
          }
        }
      }
    }
    if (!group && selection?.type === 'area') {
      const a = plan.areas.find(x => x.id === selection.id)
      const i = a ? a.pts.findIndex(p => Math.hypot(S(p)[0] - sx, S(p)[1] - sy) < 9) : -1
      if (a && i >= 0) {
        beginGesture()
        drag.current = { type: 'areaVertex', id: a.id, index: i }
        return
      }
    }
    if (!group && selection?.type === 'roof') {
      const r = plan.roofs.find(x => x.id === selection.id)
      if (r) {
        // Placing a dormer from the roof's card: this click puts it on the side nearest, where along it the click was.
        if (useDormerPlace.getState().roof === r.id) {
          const dm = dormerAtClick(plan, r, world, 14 / v.k)
          if (dm) {
            commit(p => updateRoof(p, r.id, { dormers: [...(r.dormers ?? []), dm] }))
            placeDormer(null)
            // On a roof too shallow for it, it's kept but not built: said plainly, with the pitch it needs.
            const fit = dormerFit(r, dm)
            if (fit.fits) notify('Dormer added. Its size and pitch are in the roof’s card.')
            else {
              notify(null)
              showToast({ text: `Dormer added, but not built. ${dormerMisfitText(r, fit, 'It')}`, error: true, ms: 9000 })
            }
          } else notify(forTouch('Click one of the roof’s sides (not a gable end) to put the dormer there.'))
          return
        }
        const i = r.pts.findIndex(p => Math.hypot(S(p)[0] - sx, S(p)[1] - sy) < 9)
        if (i >= 0) {
          beginGesture()
          drag.current = { type: 'roofVertex', id: r.id, index: i }
          return
        }
        if (roofMarkerPress(r, sx, sy)) return
      }
    }
    if (grabTurnHandle(sx, sy)) return
    if (!group && sk.grabHandle(sx, sy)) {
      drag.current = { type: 'sketch' }
      return
    }
    if (!group && ld.grabHandle(sx, sy)) {
      drag.current = { type: 'land' }
      return
    }
    const hit = pickAt(world, sx, sy)
    // Landscaping lies on the ground, over an outdoor area or under a roof's eaves: picked before those.
    if (!group && (!hit || hit.type === 'area' || hit.type === 'roof') && ld.pick(world)) {
      drag.current = { type: 'land' }
      return
    }
    // A click on one of several picked items moves them all.
    if (group && hit && isSel(hit.type, hit.item.id)) {
      beginGesture()
      drag.current = { type: 'group', start: plan, startWorld: world, sels: selectedList(usePlan.getState()), solo: { type: hit.type, id: hit.item.id } }
      return
    }
    // Earthworks: a press on the house (a wall, door, window, room or stair; on Place its floor too) never reshapes it.
    if (houseLocked && !group) {
      const onHouse =
        hit && (hit.type === 'opening' || hit.type === 'room' || hit.type === 'stair' || (hit.type === 'wall' && !isRetaining(hit.item)))
          ? true
          : !hit && onPlaceTab && floorStack(plan, level, faces, roofs, world, 6 / v.k).some(u => u.type === 'room')
      if (onHouse) {
        if (onPlaceTab) {
          beginGesture()
          drag.current = { type: 'move', startWorld: world, startPlacement: plan.placement, start: v, rings: houseOutline(plan).rings, plan }
          return
        }
        if (hit) select({ type: hit.type, id: hit.item.id } as Selection)
        drag.current = { type: 'pan', sx, sy, start: viewNow() }
        return
      }
    }
    // On a floor (no wall, door, furniture or label there): the room it's in is picked, then on
    // another click what lies with it, a slab under it or the roof over it. A drag still pans.
    if (!hit || hit.type === 'area' || hit.type === 'roof') {
      const under = floorStack(plan, level, faces, roofs, world, 6 / v.k)
      if (under.length) {
        if (group || !under.some(u => isSel(u.type, u.id))) select(under[0])
        // Not the second click of a double-click, which is for the room's name.
        else if (under.length > 1 && e.timeStamp - lastFloorPress.current > 500) floorNext.current = nextOnFloor(under, u => isSel(u.type, u.id))
        lastFloorPress.current = e.timeStamp
        drag.current = { type: 'pan', sx, sy, start: viewNow() }
        return
      }
    }
    switch (hit?.type) {
      case 'opening': {
        const op = hit.item
        select({ type: 'opening', id: op.id })
        beginGesture()
        drag.current = { type: 'opening', id: op.id, wall: walls.find(x => x.id === op.wall)! }
        return
      }
      case 'room': {
        const room = hit.item
        select({ type: 'room', id: room.id })
        beginGesture()
        drag.current = { type: 'room', id: room.id, offset: [room.at[0] - world[0], room.at[1] - world[1]] }
        return
      }
      case 'furniture':
        grabFurniture(world, false)
        return
      case 'stair': {
        const stair = hit.item
        select({ type: 'stair', id: stair.id })
        beginGesture()
        drag.current = { type: 'stair', id: stair.id, offset: [stair.at[0] - world[0], stair.at[1] - world[1]] }
        return
      }
      case 'wall': {
        const wall = hit.item
        const again = hit.stack.length > 1 && isSel('wall', wall.id)
        select({ type: 'wall', id: wall.id })
        if (!again) noteStack(hit.stack, wall.id)
        beginGesture()
        const d = wallDir(wall)
        drag.current = { type: 'wall', id: wall.id, start: plan, startWorld: world, dir: d, cycle: again ? hit.stack : undefined }
        return
      }
      case 'area':
        select({ type: 'area', id: hit.item.id })
        return
      case 'roof':
        select({ type: 'roof', id: hit.item.id })
        // A drag from inside a roof still pans.
        drag.current = { type: 'pan', sx, sy, start: viewNow() }
        return
      case 'sketch':
        select({ type: 'sketch', id: hit.item.id })
        sk.grabItem(hit.item.id, world)
        drag.current = { type: 'sketch' }
        return
    }
    drag.current = { type: 'pan', sx, sy, start: viewNow() }
    if (pickOtherLevelSite(world)) return
    // Painted ground under nothing else, on Design › Ground: picked, so Delete takes it away (TI-11).
    if (!group && brush.pick(world)) return
    select(null)
  }
  selectPressNow.current = selectPress

  /** A finger's tap that was waiting (see startPointer): pick there now, as a mouse's press and release would. */
  const fingerTap = (f: NonNullable<typeof fingerHold.current>, free: boolean) => {
    // A box in the card being typed in keeps its value first, for the thing it was typed for (panels-01).
    // Not as the finger lands: that would close the phone's keyboard on every pan or pinch.
    endTyping()
    selectPress(f.world, f.sx, f.sy, f.press)
    const d = drag.current
    drag.current = null
    setDragKind(null)
    if (d?.type === 'sketch') sk.release()
    if (d?.type === 'land') ld.release()
    if (d && d.type !== 'pan') {
      endGesture()
      setCursor(null)
      return
    }
    clickAt(f.world, free, false)
  }

  /** A retaining wall drawn on another level, under a point: the site layer. */
  const siteItemAt = (world: Vec2): { level: string; sel: Selection } | null => {
    const w = siteLayer.walls.find(x => {
      const poly = siteLayer.polys.get(x.id)
      return (poly && pointInPolygon(world[0], world[1], poly)) || closestOnSegment(world, x.a, x.b).dist < x.thickness / 2 + 3 / v.k
    })
    return w ? { level: w.level, sel: { type: 'wall', id: w.id } } : null
  }

  /** Go to the site item under a point on its own level, and pick it there. */
  const pickOtherLevelSite = (world: Vec2): boolean => {
    const hit = siteItemAt(world)
    if (!hit) return false
    const st = usePlan.getState()
    st.setActiveLevel(hit.level)
    st.select(hit.sel)
    return true
  }

  /** The side of the block under a point on the screen (by its boundary index), for the street question. */
  const streetEdgeAt = (sx: number, sy: number): number | null =>
    edgeNear(
      underlay.boundary.map(p => S(p) as [number, number]),
      sx,
      sy,
      touch?.phone ? 22 : 10,
    )

  /** Whether a press is on what's selected now, or one of its handles: the only things a press can move outside Design and Earthworks. */
  const grabsSelection = (world: Vec2, sx: number, sy: number): boolean => {
    if (!selection) return false
    const at = (p: Vec2, r = 9) => Math.hypot(S(p)[0] - sx, S(p)[1] - sy) < r
    if (!group && selection.type === 'wall') {
      const w = walls.find(x => x.id === selection.id)
      if (w && (at(w.a) || at(w.b))) return true
    }
    if (!group && selection.type === 'area' && plan.areas.find(x => x.id === selection.id)?.pts.some(p => at(p))) return true
    if (!group && selection.type === 'roof' && plan.roofs.find(x => x.id === selection.id)?.pts.some(p => at(p, 11))) return true
    if (selFurniture && at(turnHandle(selFurniture))) return true
    if (sk.onHandle(sx, sy)) return true
    if (ld.onHandle(sx, sy)) return true
    const hit = pickAt(world, sx, sy)
    return !!hit && isSel(hit.type, hit.item.id)
  }

  /** The roof under a point on this level: the top one whose outline holds it, or whose edge it's on. */
  const roofAt = (world: Vec2): Roof | undefined => roofAtPoint(roofs, world, 6 / v.k)

  /** The house's turn handle and middle on the screen, while the Move tool is out. */
  const houseTurnHandle = (): { at: Pt; handle: Pt } | null => {
    if (!moveRings?.length) return null
    const mid = ringsCentre(moveRings)
    if (!mid) return null
    const at = S(mid)
    const top = Math.min(...moveRings.flat().map(p => S(p)[1]))
    return { at, handle: [at[0], top - 28] }
  }

  /** A press on the house's turn handle starts turning it, the block staying still on the screen. */
  const grabHouseTurn = (sx: number, sy: number): boolean => {
    const h = houseTurnHandle()
    if (!h || Math.hypot(h.handle[0] - sx, h.handle[1] - sy) > 10) return false
    // A plan kept square to the house would turn the block instead: hold the block where it is.
    if (up === 'house') onUpChange(upBearing('house', plan.placement.rotation))
    beginGesture()
    const sides = boundaryClearances(moveRings ?? [], plan.placement, survey).map(c => c.angle)
    drag.current = { type: 'houseTurn', startPlacement: plan.placement, start: v, plan, at: h.at, a0: Math.atan2(sy - h.at[1], sx - h.at[0]), sides }
    return true
  }

  const grabTurnHandle = (sx: number, sy: number): boolean => {
    if (!selFurniture) return false
    const [hx, hy] = S(turnHandle(selFurniture))
    if (Math.hypot(hx - sx, hy - sy) >= 9) return false
    beginGesture()
    drag.current = { type: 'furnitureTurn', id: selFurniture.id }
    return true
  }

  /** Start dragging the piece of furniture under the pointer (or only the selected one). */
  const grabFurniture = (world: Vec2, onlySelected: boolean): boolean => {
    const hit = onlySelected
      ? selFurniture && furnitureContains(selFurniture, world)
        ? selFurniture
        : undefined
      : [...furniture].reverse().find(f => furnitureContains(f, world))
    if (!hit) return false
    select({ type: 'furniture', id: hit.id })
    beginGesture()
    drag.current = { type: 'furniture', item: hit, offset: [hit.at[0] - world[0], hit.at[1] - world[1]] }
    return true
  }

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (touch && e.pointerType === 'touch' && fingers.current.has(e.pointerId)) {
      fingers.current.set(e.pointerId, local(e))
      const p = pinch.current
      if (p) {
        const [a, b] = [...fingers.current.values()]
        if (b) glideTo(clampToBounds(pinchView(p.start, rho, size, p.from, [a, b]), panBounds))
        return
      }
      // One finger left after a pinch does nothing until it lifts.
      if (afterPinch.current) return
    }
    // The pointer moving over a plan the wheel has just moved: draw it where it is, so what's under the pointer is what's seen.
    if (glide.current && drag.current?.type !== 'pan') landGlide()
    const rect = canvasRect()
    const sx = e.clientX - rect.left
    const sy = e.clientY - rect.top
    const d = drag.current
    // A pan moves the plan as a picture (src/plan/glide.ts), and nothing drawn follows the pointer
    // meanwhile (the point of the plan under it stays the same one): the plan isn't drawn again
    // until the pan ends (lag-05).
    if (d?.type === 'pan') {
      shift.current = e.shiftKey
      const f = fingerHold.current
      if (f && fingerPress({ onSelection: false, dist: Math.hypot(sx - f.sx, sy - f.sy), ms: 0, lifted: false }) === 'pan') {
        // The finger moved off: it's a pan, not a tap or a hold.
        clearTimeout(f.timer)
        fingerHold.current = null
      }
      if (Math.hypot(sx - d.sx, sy - d.sy) < (e.pointerType === 'touch' ? TAP_SLOP : 4)) return
      const dx = sx - d.sx
      const dy = sy - d.sy
      const next = { ...d.start, cx: d.start.cx - (dx * rc - dy * rs) / d.start.k, cy: d.start.cy + (dx * rs + dy * rc) / d.start.k }
      // A finger in the new layout stays over the block; the mouse pans as it always has.
      glideTo(touch && e.pointerType === 'touch' ? clampToBounds(next, panBounds) : next)
      return
    }
    const world = W(sx, sy)
    setPointer(world)
    // Alt (or the Key's Snapping switch, off) turns snapping off; Shift keeps a line square (src/pointer/snapping.ts).
    const free = snapFree(e)
    shift.current = e.shiftKey
    if (askingStreet && frame && !viewOnly && !d) hoverStreetEdge(streetEdgeAt(sx, sy))
    flow.move(world, sx, sy, { dragging: !!d || dragKind !== null || brush.active, pointerType: e.pointerType, buttons: e.buttons })
    sections.move(world, free, e.shiftKey)
    brush.move(world)
    if (d?.type === 'brush') return
    if (d?.type === 'draw') moveDrawDrag(d, sx, sy, free, e.shiftKey)
    if (viewOnly) return
    if (flow.active || sections.active) return
    if (site.active) {
      site.move(world, free)
      return
    }
    if (mn.active) {
      mn.move(world, free)
      return
    }
    if (d?.type === 'sketch') {
      setCursor(sk.drag(world, free))
      return
    }
    if (sk.active) {
      setCursor(sk.move(world, free))
      return
    }
    if (d?.type === 'land') {
      setCursor(ld.drag(world, free))
      return
    }
    if (ld.active) {
      setCursor(ld.move(world, free))
      return
    }
    if (d?.type === 'box') {
      if (Math.hypot(sx - d.fromPx[0], sy - d.fromPx[1]) > 4) setBox({ a: d.fromPx, b: [sx, sy] })
      return
    }
    if (d?.type === 'group') {
      // Snapping off here too: free, or in 10 mm steps.
      const raw: Vec2 = [world[0] - d.startWorld[0], world[1] - d.startWorld[1]]
      const delta: Vec2 = free ? raw : [Math.round(raw[0] * 100) / 100, Math.round(raw[1] * 100) / 100]
      preview(() => keepAskedHeights(d.start, translateSelection(d.start, d.sels, delta), survey.origin, earth?.result.grid ?? terrain.grid))
      return
    }
    if (d?.type === 'joint') {
      const s = snap(world, { walls: walls.filter(w => !d.exclude.has(w.id)), anchor: d.anchor, tol, free, guides, ortho: e.shiftKey })
      setCursor(s)
      const start = usePlan.getState().gestureStart!
      preview(() => keepAskedHeights(start, moveJoint(start, d.level, d.from, s.p), survey.origin, earth?.result.grid ?? terrain.grid))
      return
    }
    if (d?.type === 'wall') {
      if (d.cycle) {
        // A press on walls that sit on one another: still a click until it moves past the slop.
        if (downAt.current && Math.hypot(sx - downAt.current.x, sy - downAt.current.y) <= (e.pointerType === 'touch' ? TAP_SLOP : 4)) return
        d.cycle = undefined
      }
      let delta: Vec2 = [world[0] - d.startWorld[0], world[1] - d.startWorld[1]]
      if (!free) {
        // Walls move square to themselves, in 10 mm steps.
        const n: Vec2 = [-d.dir[1], d.dir[0]]
        const along = Math.round((delta[0] * n[0] + delta[1] * n[1]) * 100) / 100
        delta = [n[0] * along, n[1] * along]
      }
      // A retaining wall asked a height keeps holding it where it goes (TI-05).
      preview(() => keepAskedHeights(d.start, moveWall(d.start, d.id, delta, d.start), survey.origin, earth?.result.grid ?? terrain.grid))
      return
    }
    if (d?.type === 'opening') {
      const w = d.wall
      const c = closestOnSegment(world, w.a, w.b)
      const offset = Math.round(c.t * wallLength(w) * 100) / 100
      preview(p => updateOpening(p, d.id, { offset }))
      return
    }
    if (d?.type === 'room') {
      preview(p => ({ ...p, rooms: p.rooms.map(r => (r.id === d.id ? { ...r, at: [world[0] + d.offset[0], world[1] + d.offset[1]] } : r)) }))
      return
    }
    if (d?.type === 'areaVertex') {
      const area = plan.areas.find(a => a.id === d.id)
      const others = area ? area.pts.filter((_, i) => i !== d.index) : []
      const s = snap(world, { walls, points: others, tol, free, guides })
      setCursor(s)
      preview(p => ({
        ...p,
        areas: p.areas.map(a => (a.id === d.id ? { ...a, pts: a.pts.map((q, i) => (i === d.index ? s.p : q)) } : a)),
      }))
      return
    }
    if (d?.type === 'roofVertex') {
      const r = plan.roofs.find(x => x.id === d.id)
      const others = r ? r.pts.filter((_, i) => i !== d.index) : []
      const s = snap(world, { walls, points: others, tol, free, guides })
      setCursor(s)
      preview(p => ({
        ...p,
        roofs: p.roofs.map(x => (x.id === d.id ? reshapedByHand(x, x.pts.map((q, i) => (i === d.index ? s.p : q))) : x)),
      }))
      return
    }
    if (d?.type === 'stair') {
      const at: Vec2 = [world[0] + d.offset[0], world[1] + d.offset[1]]
      const snapped: Vec2 = free ? at : [Math.round(at[0] * 100) / 100, Math.round(at[1] * 100) / 100]
      preview(p => updateStair(p, d.id, { at: snapped }))
      return
    }
    if (d?.type === 'furniture') {
      const fit = fitFurniture(d.item, [world[0] + d.offset[0], world[1] + d.offset[1]], walls, { tol: furnTol, free })
      setCursor(fit.touch ? { p: fit.touch, kind: 'wall', guides: [] } : null)
      preview(p => updateFurniture(p, d.item.id, { at: fit.at, rotation: fit.rotation }))
      return
    }
    if (d?.type === 'furnitureTurn') {
      const f = plan.furniture.find(x => x.id === d.id)
      if (!f || Math.hypot(world[0] - f.at[0], world[1] - f.at[1]) * v.k < 8) return
      // The handle sits in front of the piece, so point its front at the pointer.
      const rotation = snapRotation((Math.atan2(world[0] - f.at[0], -(world[1] - f.at[1])) * 180) / Math.PI, free)
      setCursor({ p: world, kind: 'free', guides: [] })
      preview(p => updateFurniture(p, d.id, { rotation }))
      return
    }
    if (d?.type === 'houseTurn') {
      // Clockwise on the screen is clockwise on the block; the house turns, the block stays (TI-12).
      const turned = ((Math.atan2(sy - d.at[1], sx - d.at[0]) - d.a0) * 180) / Math.PI
      const snapped = snapTurn(d.startPlacement.rotation - turned, d.sides, snapFree(e))
      const to = rotateHouse(d.plan, snapped.rotation)
      const [cx, cy] = centreWithBlockStill([d.start.cx, d.start.cy], d.startPlacement, to)
      // What belongs with the house turns with it; the driveway keeps its street end (src/plan/moveHouse.ts).
      const m = moveHouse(d.plan, to, survey)
      houseKept.current = m.kept
      preview(() => m.plan)
      setView({ ...d.start, cx, cy })
      notify(`Turned ${clockwiseOf(snapped.rotation)}° clockwise${snapped.squared ? ', square to a side of the block' : ''}. ${FREE_KEY} for any angle, Esc to put it back.`)
      return
    }
    if (d?.type === 'move') {
      const pl = d.startPlacement
      // The house follows the pointer and the block stays where it is on screen. The view moves as
      // the house does, so the pointer's travel is measured in the view the drag began in.
      let by: Vec2 = [world[0] - v.cx + d.start.cx - d.startWorld[0], world[1] - v.cy + d.start.cy - d.startWorld[1]]
      // Shift keeps the move straight, along one of the house's own sides (TI-13).
      if (e.shiftKey) by = Math.abs(by[0]) >= Math.abs(by[1]) ? [by[0], 0] : [0, by[1]]
      // A side of the house that comes within a few pixels of the boundary sits on it; Alt/Option turns that off.
      // (Not while Shift holds it straight: sitting it on a side could take it off its line.)
      const to = snapFree(e) || e.shiftKey ? draggedPlacement(pl, by) : snapToBoundary(d.rings, draggedPlacement(pl, by), survey, MOVE_SNAP_PX / v.k)
      const [cx, cy] = centreWithBlockStill([d.start.cx, d.start.cy], pl, to)
      const m = moveHouse(d.plan, to, survey)
      houseKept.current = m.kept
      preview(() => m.plan)
      setView({ ...d.start, cx, cy })
      return
    }

    // Hover feedback for drawing tools
    if (tool === 'wall' || tool === 'retaining') {
      const anchor = chain.at(-1) ?? null
      setCursor(snapHere(world, { anchor, points: chain.slice(0, 1), free }))
    } else if (tool === 'area' || tool === 'roof') {
      setCursor(snapHere(world, { anchor: areaPts.at(-1) ?? null, points: areaPts, free }))
    } else if (tool === 'stair') {
      // once the start is down, 'free' vs 'angle' records whether snapping is off
      setCursor(stairStart ? { p: world, kind: free ? 'free' : 'angle', guides: [] } : snapHere(world, { free }))
    } else if (isOpeningTool(tool)) {
      const h = nearestWall(world)
      setHoverOpening(h ? { ...h, key: draftKey } : null)
      setCursor(null)
    } else if (tool === 'furniture') {
      // 'free' records that snapping is off
      setCursor({ p: world, kind: free ? 'free' : 'grid', guides: [] })
    } else {
      setCursor({ p: world, kind: 'free', guides: [] })
    }
  }

  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    // The pan or pinch has ended (for a pinch, with its last finger): draw the plan where it got to.
    if (!(touch && e.pointerType === 'touch' && fingers.current.size > 1)) landGlide()
    // Esc already put the drag back: letting go does nothing more.
    if (escaped.current) {
      escaped.current = false
      drag.current = null
      downAt.current = null
      setCursor(null)
      habits.space.release()
      return
    }
    if (touch && e.pointerType === 'touch') {
      fingers.current.delete(e.pointerId)
      if (pinch.current || afterPinch.current) {
        // The end of a pinch is never a tap; wait for the last finger to lift.
        if (fingers.current.size < 2) pinch.current = null
        if (fingers.current.size === 0) {
          afterPinch.current = false
          settle()
        }
        drag.current = null
        downAt.current = null
        return
      }
    }
    if (viewOnly) {
      // View: a tap shows what's there and its numbers; a second tap zooms in.
      drag.current = null
      const s = local(e)
      const moved = downAt.current ? Math.hypot(s[0] - downAt.current.x, s[1] - downAt.current.y) : Infinity
      downAt.current = null
      if (moved > TAP_SLOP) settle()
      if (moved <= TAP_SLOP && tm.tap(W(s[0], s[1]), snapFree(e))) return
      if (moved <= TAP_SLOP && comments.click(W(s[0], s[1]))) return
      if (moved > TAP_SLOP || doubleTapped(e, s)) return
      // While the street question is open, a tap on a side of the block picks it, as a click does in Edit.
      const side = askingStreet && frame ? streetEdgeAt(s[0], s[1]) : null
      if (side !== null) {
        chooseStreetEdge(side)
        return
      }
      const hit = pickAt(W(s[0], s[1]), s[0], s[1], true)
      if (hit?.type === 'wall' && hit.stack.length > 1) {
        // Walls on one another: a tap on the selected one steps to the next.
        const pick = isSel('wall', hit.item.id) ? (nextInStack(hit.stack, hit.item.id) ?? hit.item) : hit.item
        select({ type: 'wall', id: pick.id })
        noteStack(hit.stack, pick.id)
        return
      }
      if (!hit && pickOtherLevelSite(W(s[0], s[1]))) return
      // On empty ground a tap reads its level, as it does in 3D; a tap on the pin's own spot or on anything else takes it away.
      setGroundPin(!hit && touch?.phone && !selection ? W(s[0], s[1]) : null)
      select(hit ? { type: hit.type, id: hit.item.id } : null)
      return
    }
    // Edit, with a finger and Select: a double tap on empty ground zooms in too.
    if (touch && e.pointerType === 'touch' && tool === 'select' && drag.current?.type === 'pan' && downAt.current) {
      const s = local(e)
      if (Math.hypot(s[0] - downAt.current.x, s[1] - downAt.current.y) <= TAP_SLOP && doubleTapped(e, s)) {
        drag.current = null
        downAt.current = null
        return
      }
    }
    const waiting = fingerHold.current
    if (waiting) {
      clearTimeout(waiting.timer)
      fingerHold.current = null
      const s = local(e)
      const tapped = drag.current?.type === 'pan' && fingerPress({ onSelection: false, dist: Math.hypot(s[0] - waiting.sx, s[1] - waiting.sy), ms: 0, lifted: true }) === 'tap'
      if (tapped) {
        downAt.current = null
        fingerTap(waiting, snapFree(e))
        return
      }
    }
    const pressed = drag.current
    // A drawing press that never moved past the draw slop is a click, as any press that doesn't move
    // is: a shaky hand doesn't draw a wall. The click goes where it was pressed.
    const shaky = pressed?.type === 'draw' && !pressed.started ? pressed : null
    const d: Drag | null = shaky ? { type: 'pan', sx: shaky.sx, sy: shaky.sy, start: v } : pressed
    drag.current = null
    setDragKind(null)
    setBox(null)
    const edge = streetPress.current
    streetPress.current = null
    if (edge !== null && d?.type === 'pan') {
      const [sx, sy] = local(e)
      if (Math.hypot(sx - d.sx, sy - d.sy) <= (e.pointerType === 'touch' ? TAP_SLOP : 4)) {
        downAt.current = null
        chooseStreetEdge(edge)
        return
      }
    }
    if (d?.type === 'brush') {
      downAt.current = null
      brush.up()
      return
    }
    if (d?.type === 'rect') {
      const [sx, sy] = local(e)
      const dragged = !!downAt.current && Math.hypot(sx - downAt.current.x, sy - downAt.current.y) > 4
      downAt.current = null
      rectRoom.up(W(sx, sy), dragged, snapFree(e))
      return
    }
    if (d?.type === 'draw' && d.started) {
      const [sx, sy] = local(e)
      downAt.current = null
      habits.space.release()
      endDrawDrag(d, W(sx, sy), snapFree(e), e.shiftKey)
      return
    }
    if (d?.type === 'box') {
      downAt.current = null
      const [sx, sy] = local(e)
      if (Math.hypot(sx - d.fromPx[0], sy - d.fromPx[1]) <= 4) {
        // No box was drawn: it's a click on empty ground.
        if (!d.add) select(null)
        return
      }
      const x0 = Math.min(sx, d.fromPx[0])
      const x1 = Math.max(sx, d.fromPx[0])
      const y0 = Math.min(sy, d.fromPx[1])
      const y1 = Math.max(sy, d.fromPx[1])
      // The box is on the screen, so it stays square to the picture when the plan is turned.
      const found = itemsWhere(
        plan,
        level,
        p => {
          const [px, py] = S(p)
          return px >= x0 && px <= x1 && py >= y0 && py <= y1
        },
        { sketch: sketchShown },
      )
      const st = usePlan.getState()
      const have = d.add ? selectedList(st) : []
      st.selectMany([...have, ...found.filter(f => !have.some(h => h.id === f.id))])
      return
    }
    if (d && d.type !== 'pan') endGesture()
    // A driveway that couldn't follow the house stayed where it was: say so, with Undo.
    if (d?.type === 'move' || d?.type === 'houseTurn') {
      if (usePlan.getState().plan !== d.plan) sayKept(houseKept.current)
      houseKept.current = []
    }
    if (d?.type === 'group') {
      const [gx, gy] = local(e)
      if (downAt.current && Math.hypot(gx - downAt.current.x, gy - downAt.current.y) <= 4) select(d.solo)
    }
    if (d?.type === 'sketch') sk.release()
    if (d?.type === 'land') ld.release()
    if (d?.type === 'joint' || d?.type === 'areaVertex' || d?.type === 'roofVertex' || d?.type === 'furniture' || d?.type === 'furnitureTurn' || d?.type === 'sketch' || d?.type === 'land') setCursor(null)
    const rect = canvasRect()
    const sx = e.clientX - rect.left
    const sy = e.clientY - rect.top
    const moved = shaky ? 0 : downAt.current ? Math.hypot(sx - downAt.current.x, sy - downAt.current.y) : 0
    downAt.current = null
    if ((d?.type === 'pan' || d?.type === 'move' || d?.type === 'houseTurn') && moved > 4) settle()
    // Space and drag only ever pans: nothing is clicked, even if Space lifted first.
    if (habits.space.release()) return
    if (d?.type === 'wall' && d.cycle && e.button === 0) {
      // A click on a selected wall with others under it: the next one in the stack.
      const next = nextInStack(d.cycle, d.id)
      if (next) {
        select({ type: 'wall', id: next.id })
        noteStack(d.cycle, next.id)
      }
      return
    }
    // A right-click that didn't move: the menu for what's under it (a right-drag pans).
    if (e.button === 2 && moved <= 4 && d?.type === 'pan' && !site.active && !flow.active && !sections.active && !brush.active) {
      const at = W(sx, sy)
      const hit = tool === 'select' ? pickAt(at, sx, sy) : null
      // On a floor, the room a left click would pick (src/plan/floorPick.ts).
      const pick = tool === 'select' ? menuPick(hit && { type: hit.type, id: hit.item.id }, floorStack(plan, level, faces, roofs, at, 6 / v.k), u => isSel(u.type, u.id)) : null
      openPlanMenu(pick, [sx, sy], at)
      return
    }
    // A press and drag with a tool that draws click by click moved the plan: say how the tool draws.
    if (e.button === 0 && moved > 4 && d?.type === 'pan' && !site.active && !flow.active && !sections.active && !brush.active) {
      const say = dragHint(tool, { started: chain.length > 0 || areaPts.length > 0 || !!stairStart || sk.drawing || mn.drawing || ld.drawing, roofOutline: roofMode === 'outline' })
      if (say) notify(say)
    }
    if (e.button !== 0 || moved > 4 || (d && d.type !== 'pan')) return
    clickAt(shaky ? shaky.world : W(sx, sy), snapFree(e), e.shiftKey)
  }

  /** A click on the plan at a point (or the press and the release of a drag that draws), with snapping held off or not. */
  const clickAt = (world: Vec2, free: boolean, shiftKey: boolean) => {
    shift.current = shiftKey
    if (isDragHint(notice)) notify(null)
    if (flow.click(world)) return
    if (sections.click(world, free, shiftKey)) return
    if (brush.click(world)) return
    if (site.active) {
      site.click(world, free)
      return
    }
    site.deselect()
    if (mn.click(world, free)) return
    if (sk.click(world, free)) return
    if (ld.click(world, free)) return
    if (rectRoom.click(world, free)) return
    if (tool === 'select' && floorNext.current) {
      // A click on the floor of what's already picked: the next thing under it (the room, a slab, the roof).
      select(floorNext.current)
      return
    }
    if (tool === 'wall') {
      const s = snapHere(world, { anchor: chain.at(-1) ?? null, points: chain.slice(0, 1), free })
      placeWallPoint(s.p)
    } else if (tool === 'retaining') {
      const s = snapHere(world, { anchor: chain.at(-1) ?? null, points: chain.slice(0, 1), free })
      placeRetainingPoint(s.p)
    } else if (tool === 'area') {
      const s = snapHere(world, { anchor: areaPts.at(-1) ?? null, points: areaPts, free })
      if (areaPts.length >= 3 && near(s.p, areaPts[0])) closeArea(areaPts)
      else if (!onLastCorner(s.p)) setAreaPts([...areaPts, s.p])
    } else if (tool === 'roof' && roofMode === 'building') {
      // Roof one building: a click inside the walls roofs them, and nothing else.
      // A roof drawn by hand is picked; one Roof one building made is made again (and picked if nothing changed).
      const existing = roofAt(world)
      if (existing && !madeByRoofTool(plan, existing)) {
        select({ type: 'roof', id: existing.id })
        notify('This part already has a roof, so it is selected. Change it in its settings.')
        return
      }
      // Every level of the building: each roofed where no other level is built over it, at its own
      // ceiling, the walls of levels whose ceilings line up under one roof.
      roofThisBuilding(world)
    } else if (tool === 'roof') {
      // Draw a roof outline: every click is a corner.
      const s = snapHere(world, { anchor: areaPts.at(-1) ?? null, points: areaPts, free })
      if (areaPts.length >= 3 && near(s.p, areaPts[0])) closeRoof(areaPts)
      else if (!onLastCorner(s.p)) setAreaPts([...areaPts, s.p])
    } else if (tool === 'stair') {
      const s = snapHere(world, { free })
      if (!stairStart) {
        updateDraft(() => ({ stairStart: s.p }))
        // The start shows at once, and what to do next (the preview follows the pointer once it moves).
        notify(STAIR_NEXT)
        return
      }
      const angle = stairAngle(stairStart, world, free)
      if (angle === null) return
      const st = newStair(plan, level, stairStart, angle, stairDefaults)
      const before = usePlan.getState().plan!
      commit(p => addStair(p, st))
      select({ type: 'stair', id: st.id })
      updateDraft(() => ({ stairStart: null }))
      notify(null)
      // Placed on top of another: said, not refused (src/plan/drawnTwice.ts).
      sayIfPlacedTwice(before)
    } else if (isOpeningTool(tool)) {
      const h = nearestWall(world)
      if (!h) {
        notify('Click on a wall to place it.')
        return
      }
      const before = usePlan.getState().plan!
      commit(p => addOpening(p, h.wall, tool, h.offset, openingDefaults[tool]))
      const created = usePlan.getState().plan!.openings.at(-1)
      if (created && created.wall === h.wall.id) select({ type: 'opening', id: created.id })
      notify(null)
      sayIfPlacedTwice(before)
    } else if (tool === 'furniture') {
      const f = newFurniture(furnitureDefaults.kind, level, world, furnitureDefaults.rotation)
      if (!f) return
      const fit = fitFurniture(f, world, walls, { tol: furnTol, free })
      const placed = { ...f, at: fit.at, rotation: fit.rotation }
      commit(p => addFurniture(p, placed))
      select({ type: 'furniture', id: placed.id })
      notify(null)
    } else if (tool === 'room') {
      const probe = { id: 'probe', level, name: '', at: world }
      const shape = roomShape(probe, faces)
      if (!shape) {
        notify("That spot isn't enclosed by walls yet. Close the walls around it first, or use Area for outdoor spaces.")
        return
      }
      const existing = plan.rooms.find(r => r.level === level && pointInPolygon(r.at[0], r.at[1], shape.centre))
      // The type picked on the Room tool's card names the room; with none it's "Room 3" until one is picked.
      const type = usePlan.getState().roomTypeDefault
      if (existing) {
        // Rooms make themselves when walls close (src/plan/autoRooms.ts), so the Room tool mostly names
        // them: one nobody has named yet takes the card's type, and what is typed next is its name.
        if (type && stillToName(existing)) commit(p => setRoomType(p, existing.id, type))
        select({ type: 'room', id: existing.id })
        // Only a room still to be named takes the cursor; a named one keeps the keyboard for shortcuts.
        askNameIfUnnamed(usePlan.getState().plan!.rooms.find(r => r.id === existing.id), !!touch?.phone)
        notify(null)
        return
      }
      commit(p => (type ? addRoom(p, level, world, suggestedRoomName(p, type), type) : addRoom(p, level, world, nextRoomName(p))))
      const created = usePlan.getState().plan!.rooms.at(-1)
      if (created) select({ type: 'room', id: created.id })
      // What is typed next names one still called "Room 3"; one the card's type named keeps the keyboard.
      askNameIfUnnamed(created, !!touch?.phone)
      notify(null)
      // A new room asks its level's floor type once, or offers a retaining wall where it cuts or fills.
      if (created) roomMade(created.id)
    }
  }

  const onDoubleClick = () => {
    if (site.active) {
      site.dblclick()
      return
    }
    if (mn.dblclick() || sk.dblclick() || ld.dblclick()) return
    // A double-click on a room goes to its name.
    if (tool === 'select' && selection?.type === 'room' && !group && !viewOnly) askName(selection.id)
    if (tool === 'wall' || tool === 'retaining') finishChain()
    if (tool === 'area') closeArea(areaPts)
    if (tool === 'roof') closeRoof(areaPts)
  }

  // Wheel zoom about the cursor (non-passive so the page doesn't scroll), at most one 12% step
  // an event however far the wheel says it turned; remembered once the wheel stops.
  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let pannedAt = -Infinity
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      // Two fingers on a trackpad move the plan; a wheel, or a pinch, zooms (src/pointer/wheel.ts).
      const by = wheelPan(e, e.timeStamp - pannedAt)
      if (by) {
        pannedAt = e.timeStamp
        glideToRef.current(panBy(glide.current ?? vRef.current, rhoRef.current, by), GLIDE_REST_MS)
        clearTimeout(timer)
        timer = setTimeout(settle, WHEEL_SETTLE_MS)
        return
      }
      const factor = wheelZoom(e.deltaY, e.deltaMode, el.parentElement!.clientHeight)
      if (factor === 1) return
      const rect = canvasRect()
      // The point under the cursor stays still.
      glideToRef.current(zoomAbout(glide.current ?? vRef.current, rhoRef.current, { w: rect.width, h: rect.height }, [e.clientX - rect.left, e.clientY - rect.top], factor), GLIDE_REST_MS)
      clearTimeout(timer)
      timer = setTimeout(settle, WHEEL_SETTLE_MS)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      el.removeEventListener('wheel', onWheel)
      clearTimeout(timer)
    }
  }, [])

  // Keyboard: shortcuts, typed lengths, undo/redo, delete. One listener for the life of the plan, which
  // reads what's on screen now: added afresh after every drawing of the plan, a key pressed while the
  // pointer was moving could land in the gap between the old one coming off and the new one going on.
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    // The one rule every key handler shares: not behind a dialog or menu, not while typing (src/nav/keys.ts).
    if (!shortcutAllowed(e)) return
    // While Costs is open, Undo and Redo work on costs.
    if (costsUndoKey(e)) {
      e.preventDefault()
      return
    }
    if (e.key === 'Escape' && escapeDrag()) {
      e.preventDefault()
      return
    }
    // Esc during a press and drag that draws: the run ends below, as it would anyway, and letting go starts no new one.
    if (e.key === 'Escape' && drag.current?.type === 'draw') {
      drag.current = null
      setDragKind(null)
      escaped.current = true
    }
    // A drag holding the plan keeps it: an edit key's change would be lost on the next move, and the undo history scrambled.
    if (usePlan.getState().gestureStart && editsPlan(e)) {
      e.preventDefault()
      return
    }
    if (site.key(e)) {
      e.preventDefault()
      return
    }
    if (rectRoom.key(e)) {
      e.preventDefault()
      return
    }
    if (flow.key(e)) {
      e.preventDefault()
      return
    }
    if (sections.key(e)) {
      e.preventDefault()
      return
    }
    if (brush.key(e)) {
      e.preventDefault()
      return
    }
    if (mn.key(e)) {
      e.preventDefault()
      return
    }
    if (sk.key(e)) {
      e.preventDefault()
      return
    }
    if (ld.key(e)) {
      e.preventDefault()
      return
    }
    const st = usePlan.getState()
    const mod = e.ctrlKey || e.metaKey
    if ((e.key === 'PageUp' || e.key === 'PageDown') && !mod && !e.altKey && st.plan) {
      e.preventDefault()
      const next = stepLevel(st.plan, st.activeLevel, e.key === 'PageUp' ? 1 : -1)
      if (next) st.setActiveLevel(next)
      return
    }
    // The history the top bar's Undo works on (src/shell/undoTarget.ts): a tree marked for removal from Checks is the site's.
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      if (e.shiftKey) undoTarget('redo').redo()
      else undoTarget('undo').undo()
      return
    }
    if (mod && e.key.toLowerCase() === 'y') {
      e.preventDefault()
      undoTarget('redo').redo()
      return
    }
    if (mod) {
      // Select all, copy, cut, paste and duplicate; any other Ctrl/⌘ key goes on to the browser or the app (Ctrl+S saves).
      const k = e.key.toLowerCase()
      if (e.altKey || viewOnly) return
      const handled = k === 'a' ? selectAllOnLevel() : k === 'c' ? copySelected() : k === 'x' ? cutSelected() : k === 'v' ? pasteCopied(e.shiftKey) : k === 'd' ? duplicateSelected() : false
      if (handled) e.preventDefault()
      return
    }
    // + and − zoom, as the buttons do (in View on a phone too: they change nothing).
    if (e.key === '+' || e.key === '=') {
      e.preventDefault()
      zoomPlan(1)
      return
    }
    // (A minus sign in an angle being typed, 3000<-30, is part of it.)
    if ((e.key === '-' || e.key === '_') && typedKey(typed, e.key) === null) {
      e.preventDefault()
      zoomPlan(-1)
      return
    }
    // Arrows with nothing picked (or nothing that can move, where the plan is read) move the view,
    // Shift further, so the plan can be looked over without a pointer (WCAG 2.1.1).
    const pan = ARROW_KEYS[e.key]
    if (pan && (!st.selection || viewOnly) && !chain.length && !areaPts.length) {
      e.preventDefault()
      const step = e.shiftKey ? KEY_PAN.big : KEY_PAN.step
      setView(clampToBounds(panBy(v, rho, [-pan[0] * step, -pan[1] * step]), panBounds))
      settle()
      return
    }
    // View on a phone changes nothing; Esc still clears the selection.
    if (viewOnly && e.key !== 'Escape') return
    // Drawing by a face, H flips the side the wall goes (until the run's turn decides it).
    if (byFace && e.key.toUpperCase() === FLIP_KEY && !e.altKey && !typed) {
      e.preventDefault()
      flipWallSide()
      return
    }
    // A typed length sets the next wall or outline side, towards the pointer, kept square (snap.ts typedLengthEnd).
    const drawnFrom = tool === 'wall' || tool === 'retaining' ? chain.at(-1) : tool === 'area' || tool === 'roof' ? areaPts.at(-1) : undefined
    if (drawnFrom) {
      // A length, and with it an angle (3000<45) or metres (4.5m): src/pointer/typedEntry.ts.
      const next = typedKey(typed, e.key)
      if (next !== null) {
        e.preventDefault()
        setTyped(() => next)
        return
      }
      if (e.key === 'Backspace' && typed) {
        setTyped(s => s.slice(0, -1))
        return
      }
      // Mid-number, a stray letter is a slip of the finger, never a change of tool or a fit.
      if (typed && e.key.length === 1) return
      if (e.key === 'Enter' && typed) {
        const end = typedEnd(drawnFrom, cursor?.p ?? drawnFrom)
        // Off the plan (or still on the last corner) the pointer gives no direction: the number is kept, and what it waits for is said.
        if (!end) return typedEnd(drawnFrom, [drawnFrom[0] + 1, drawnFrom[1]]) ? st.notify(pointFirst(chain.length ? 'wall' : 'side')) : undefined
        st.notify(null)
        if (tool === 'wall') placeWallPoint(end)
        else if (tool === 'retaining') placeRetainingPoint(end)
        else setAreaPts([...areaPts, end])
        return
      }
    }
    // Before the first point a typed length has nothing to run from: the tool keeps the digits (0
    // isn't Fit while it's out) and says to click first. Rectangle room keeps its own (RectRoom.tsx).
    if (!drawnFrom && /^[0-9.]$/.test(e.key) && (tool === 'wall' || tool === 'retaining' || tool === 'area' || (tool === 'roof' && roofMode === 'outline'))) {
      e.preventDefault()
      st.notify(tool === 'area' || tool === 'roof' ? 'Click the first corner, then type each side’s length.' : 'Click where the wall starts, then type its length.')
      return
    }
    if (e.key === 'Escape') {
      if (chain.length) finishChain()
      else if (areaPts.length) setAreaPts([])
      else if (stairStart) {
        updateDraft(() => ({ stairStart: null }))
        if (notice === STAIR_NEXT) notify(null)
      }
      // With nothing under way, Esc goes back to Select from any tool; from Select it clears the selection.
      else if (tool !== 'select') st.setTool('select')
      else st.select(null)
      return
    }
    if (e.key === 'Enter' && (tool === 'area' || tool === 'roof') && areaPts.length >= 3) {
      if (tool === 'area') closeArea(areaPts)
      else closeRoof(areaPts)
      return
    }
    if (e.key.toLowerCase() === 'q') {
      // Turn the piece about to be placed, or the selected one, a quarter turn: clockwise, as its card counts it.
      const turn = e.shiftKey ? 90 : -90
      const sel = st.selection
      const f = sel?.type === 'furniture' ? st.plan?.furniture.find(x => x.id === sel.id) : undefined
      if (ghost) st.setFurnitureDefaults({ ...st.furnitureDefaults, rotation: normDeg(st.furnitureDefaults.rotation + turn) })
      else if (f) st.commit(p => updateFurniture(p, f.id, { rotation: normDeg(f.rotation + turn) }))
      return
    }
    // H mirrors a handed piece (a corner sofa, a bath) left to right.
    if (e.key.toLowerCase() === 'h' && !e.altKey && st.selection?.type === 'furniture') {
      const id = st.selection.id
      const f = st.plan?.furniture.find(x => x.id === id)
      if (f && isHanded(f)) st.commit(p => mirrorFurniture(p, id))
      return
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && st.selection) {
      deleteSelected()
      return
    }
    // Arrows nudge what is selected 10 mm (Shift: 100 mm), the way the screen points. Shift here
    // is "bigger", not "snapping off", since no drag is under way.
    const arrow = ARROW_KEYS[e.key]
    if (arrow && st.selection && !chain.length && !areaPts.length) {
      const o = W(0, 0)
      const t = W(arrow[0] * 100, arrow[1] * 100)
      const len = Math.hypot(t[0] - o[0], t[1] - o[1]) || 1
      const clean = (x: number) => (Math.abs(x) < 1e-9 ? 0 : x)
      e.preventDefault()
      nudgeSelected([clean((t[0] - o[0]) / len), clean((t[1] - o[1]) / len)], e.shiftKey)
      return
    }
    // 0 fits the house, Shift+0 the block (F is the roof tool).
    if ((e.code === 'Digit0' || e.code === 'Numpad0') && singleKeysOn()) {
      e.preventDefault()
      st.requestFit(e.shiftKey ? 'block' : 'house')
      return
    }
    const map: Record<string, Tool> = {
      v: 'select',
      w: 'wall',
      t: 'retaining',
      d: 'door',
      n: 'window',
      o: 'opening',
      g: 'garage',
      r: 'room',
      a: 'area',
      f: 'roof',
      s: 'stair',
      u: 'furniture',
      m: 'move',
      l: 'measure',
      e: 'note',
      // The phone has no Sketch tool to pick.
      ...(touch?.phone ? {} : { k: 'sketch' as const }),
      p: 'path',
      i: 'steps',
      y: 'bed',
      j: 'fence',
    }
    const next = map[e.key.toLowerCase()]
    // In Earthworks its own tools open their tab, and Design's go to Design (TI-19, FL-15).
    if (next) pickToolByKey(next)
  })
  useEffect(() => {
    const heard = (e: KeyboardEvent) => onKey(e)
    window.addEventListener('keydown', heard)
    return () => window.removeEventListener('keydown', heard)
  }, [])

  // ---- rendering ----
  const k = v.k
  /** The view as one word: what is worked out for the screen is worked out again only when it changes. */
  const viewSig = `${v.cx} ${v.cy} ${v.k} ${rho} ${size.w} ${size.h}`
  // Labels that would pile up hide the lower of each pair; a phone zoomed out drops the small numbers (C20).
  useLabelDeclutter(svgRef, !!touch?.phone && k < PHONE_LABELS_K, gesturing)
  const selWall = !group && selection?.type === 'wall' ? walls.find(w => w.id === selection.id) : undefined
  // A label in a space another label already names says so, in place of the same area twice.
  // Worked out when the rooms or the walls change, not on every pointer move (lag-06).
  const roomShapes = useMemo(() => {
    const firstIn = new Map<Face, string>()
    return plan.rooms
      .filter(r => r.level === level)
      .map(r => {
        const face = faceAround(r.at, faces)
        const sameAs = face ? firstIn.get(face) : undefined
        if (face && sameAs === undefined) firstIn.set(face, r.name)
        return { room: r, shape: roomShape(r, faces), sameAs }
      })
  }, [plan.rooms, level, faces])

  // Where each room's name goes and the lines it is written in, by the room's width on the screen.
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

  const dimLabel = (a: Vec2, b: Vec2, offset: number, text: string, key: string, cls = 'dim', minPx = 36) => {
    const d: Vec2 = [b[0] - a[0], b[1] - a[1]]
    const len = Math.hypot(d[0], d[1])
    if (len * k < minPx) return null
    const n: Vec2 = [-d[1] / len, d[0] / len]
    const m: Vec2 = [(a[0] + b[0]) / 2 + n[0] * offset, (a[1] + b[1]) / 2 + n[1] * offset]
    const [x, y] = S(m)
    const sa = S(a)
    const sb = S(b)
    let ang = (Math.atan2(sb[1] - sa[1], sb[0] - sa[0]) * 180) / Math.PI
    if (ang > 90) ang -= 180
    if (ang < -90) ang += 180
    return (
      <text key={key} className={cls} x={x} y={y} transform={`rotate(${ang} ${x} ${y})`} textAnchor="middle" dominantBaseline="middle">
        {text}
      </text>
    )
  }

  /** A length written along a line, on a halo so it reads over anything. */
  const liveDim = (a: Vec2, b: Vec2, offset: number, key: string) => dimLabel(a, b, offset, mm(Math.hypot(b[0] - a[0], b[1] - a[1])), key, 'live-dim', 26)

  /**
   * Side lengths of a closed outline, written just outside it; further out where one of `clear`
   * (a selected roof's end markers, `r` px round) sits there, so the length is never under it (overlap-12).
   */
  const outlineDims = (pts: Vec2[], key: string, clear: { at: Vec2; r: number }[] = []) => {
    const side = signedArea(pts) >= 0 ? -1 : 1
    return pts.map((p, i) => {
      const q = pts[(i + 1) % pts.length]
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1
      const along: Vec2 = [(q[0] - p[0]) / len, (q[1] - p[1]) / len]
      const outward: Vec2 = [-along[1] * side, along[0] * side]
      let out = 11 / k
      for (const c of clear) {
        const d: Vec2 = [c.at[0] - (p[0] + q[0]) / 2, c.at[1] - (p[1] + q[1]) / 2]
        const off = d[0] * outward[0] + d[1] * outward[1]
        // The length is some 40 px long and 12 high: a marker within its reach sends it past the marker.
        if (Math.abs(d[0] * along[0] + d[1] * along[1]) * k < c.r + 24 && Math.abs(off) * k < c.r + 26) out = Math.max(out, off + (c.r + 9) / k)
      }
      return liveDim(p, q, side * out, `${key}-${i}`)
    })
  }

  /** A dark label beside the pointer, one line per entry. */
  const tag = (at: Vec2, lines: string[]) => {
    const [x, y] = S(at)
    const w = Math.max(...lines.map(l => l.length)) * 6.3 + 12
    const h = 6 + lines.length * 14
    // Beside the pointer, flipped to the other side near the edge of the view.
    const tx = x + 14 + w > size.w ? x - 14 - w + 4 : x + 14
    const ty = y - 14 - 14 < 0 ? y + 28 : y - 14
    return (
      <g className="tag" transform={`translate(${tx} ${ty})`}>
        <rect x={-4} y={-14} width={w} height={h} rx={4} />
        {lines.map((l, i) => (
          <text key={i} x={2} y={i * 14}>
            {l}
          </text>
        ))}
      </g>
    )
  }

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

  const openingSymbol = (o: Opening, w: Wall, ghost = false) => {
    const d = wallDir(w)
    const n: Vec2 = [-d[1], d[0]]
    const c = pointOnWall(w, o.offset)
    const hw = o.width / 2
    const ht = w.thickness / 2 + 0.005
    const p0: Vec2 = [c[0] - d[0] * hw, c[1] - d[1] * hw]
    const p1: Vec2 = [c[0] + d[0] * hw, c[1] + d[1] * hw]
    const at = (p: Vec2, s: number): Vec2 => [p[0] + n[0] * s, p[1] + n[1] * s]
    const gap = [at(p0, -ht), at(p1, -ht), at(p1, ht), at(p0, ht)]
    const selected = isSel('opening', o.id)
    const cls = `opening${selected ? ' selected' : ''}${ghost ? ' ghost' : ''}`
    const parts = [<path key="gap" className="opening-gap" d={path(gap)} />]
    // A sliding, double or bifold door, or a window of a named kind, has its own symbol (src/plan/openingStyles.ts).
    const styled = styleSymbol(o, p0, p1, n, ht)
    if (styled) {
      parts.push(
        <path key="kind" className={`${cls} kind-${o.kind}`} d={styled.lines.map(l => path(l, false)).join('')} />,
        <path key="kind-light" className={`${cls} swing`} d={styled.light.map(l => path(l, false)).join('')} />,
      )
    } else if (o.kind === 'window') {
      parts.push(
        <path key="glass" className={cls} d={`${path([at(p0, -ht / 3), at(p1, -ht / 3)], false)}${path([at(p0, ht / 3), at(p1, ht / 3)], false)}`} />,
        <path key="jambs" className={cls} d={`${path([at(p0, -ht), at(p0, ht)], false)}${path([at(p1, -ht), at(p1, ht)], false)}`} />,
      )
    } else if (o.kind === 'door') {
      const hinge = o.flipHinge ? p1 : p0
      const other = o.flipHinge ? p0 : p1
      const side = o.flipSwing ? -1 : 1
      const hingeFace = at(hinge, side * ht)
      const leafEnd: Vec2 = [hingeFace[0] + n[0] * side * o.width, hingeFace[1] + n[1] * side * o.width]
      const closed = at(other, side * ht)
      const arc: Vec2[] = []
      const a0 = Math.atan2(leafEnd[1] - hingeFace[1], leafEnd[0] - hingeFace[0])
      let a1 = Math.atan2(closed[1] - hingeFace[1], closed[0] - hingeFace[0])
      while (a1 - a0 > Math.PI) a1 -= 2 * Math.PI
      while (a0 - a1 > Math.PI) a1 += 2 * Math.PI
      for (let i = 0; i <= 16; i++) {
        const t = a0 + ((a1 - a0) * i) / 16
        arc.push([hingeFace[0] + Math.cos(t) * o.width, hingeFace[1] + Math.sin(t) * o.width])
      }
      parts.push(
        <path key="leaf" className={cls} d={path([hingeFace, leafEnd], false)} />,
        <path key="arc" className={`${cls} swing`} d={path(arc, false)} />,
      )
    } else if (o.kind === 'garage') {
      const g = garageDoorSymbol(p0, p1, n, ht)
      parts.push(
        <path key="jambs" className={cls} d={g.jambs.map(l => path(l, false)).join('')} />,
        <path key="panel" className={`${cls} garage-panel`} d={path(g.panel, false)} />,
      )
    } else {
      parts.push(<path key="head" className={`${cls} head`} d={`${path([at(p0, -ht), at(p1, -ht)], false)}${path([at(p0, ht), at(p1, ht)], false)}`} />)
    }
    return <g key={o.id}>{parts}</g>
  }

  /** A piece of furniture as an architectural symbol: white parts with thin outlines, and its note (REF, DW). */
  const furnitureShape = (f: Furniture, cls = '') => {
    const { parts, code } = furnitureSymbol(f)
    const [x, y] = S(f.at)
    const o = S(furnitureToPlan(f, [1, 0]))
    let ang = (Math.atan2(o[1] - y, o[0] - x) * 180) / Math.PI
    if (ang > 90) ang -= 180
    if (ang < -90) ang += 180
    return (
      <g key={f.id} className={`furniture${cls}`}>
        <path className="furniture-fill" d={parts.filter(p => p.closed).map(p => path(p.pts)).join('')} />
        <path className="furniture-lines" d={parts.filter(p => !p.closed && !p.dashed).map(p => path(p.pts, false)).join('')} />
        {/* What's overhead (wall cupboards, a roof over), dashed as a plan shows it. */}
        {parts.some(p => p.dashed) && <path className="furniture-lines over" d={parts.filter(p => p.dashed).map(p => path(p.pts, false)).join('')} />}
        {code && Math.min(f.width, f.depth) * k > 24 && (
          <text className="furniture-code" x={x} y={y} transform={`rotate(${ang} ${x} ${y})`} textAnchor="middle" dominantBaseline="middle">
            {code}
          </text>
        )}
      </g>
    )
  }

  // The sketch layer: drawing it with the Sketch tool, its lines under the walls, kept measurements over them.
  const sk = useSketchLayer({ plan, level, tool, shown: sketchShown, S, k, snapAt: snapHere, cursor, viewOnly, tag, dim: dimLabel })
  // Landscaping (src/landscape): paths and beds under the walls, steps and fences over them, on the finished ground.
  const landGround = useMemo(() => groundOf(earth?.result.grid ?? terrain.grid, survey.origin), [earth, terrain, survey.origin])
  const ld = useLandscapeLayer({ plan, survey, ground: landGround, tool, S, k, snapAt: snapHere, cursor, viewOnly, tag })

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
    made: before => {
      chainStart.current = { plan: before, level }
      askAfterChain()
    },
  })

  // While something is being drawn, Undo takes its last corner off before anything finished
  // (journey-03). A wall of the run is a step of the plan's own, and takes its corner with it (above).
  const takeBack = useRef<(() => void) | null>(null)
  const dropStairStart = () => {
    updateDraft(() => ({ stairStart: null }))
    if (notice === STAIR_NEXT) notify(null)
  }
  useLayoutEffect(() => {
    const sectionFrom = sections.active && useSections.getState().drawing?.a
    const [label, back]: [string, (() => void) | null] = viewOnly
      ? ['', null]
      : site.drawing
        ? ['last point', site.back]
        : sectionFrom
          ? ['last point', startSectionLine]
          : mn.drawing
            ? ['last point', mn.back]
            : sk.loose
              ? ['last point', sk.back]
              : ld.drawing
                ? ['last point', ld.back]
                : rectRoom.drawing
                  ? ['first corner', rectRoom.back]
                  : stairStart
                    ? ['start of the stair', dropStairStart]
                    : areaPts.length
                      ? ['last corner', () => setAreaPts(areaPts.slice(0, -1))]
                      : looseCorner()
                        ? ['last corner', () => setChain(chain.slice(0, -1))]
                        : ['', null]
    takeBack.current = back
    setDrawStep(back ? { label, back: () => takeBack.current?.() } : null)
  })
  useEffect(() => () => setDrawStep(null), [])

  // How far the piece being placed, or the selected piece, is from the walls around it.
  const measured = ghost?.item ?? selFurniture
  const furnitureGaps = measured ? wallClearances(measured, wallOutlines).filter(c => c.dist > 0.005) : []

  // A side of the block, lit while the street question is up: the one picked, or the one under the pointer.
  const streetLine = (i: number, picked: boolean) => {
    const a = S(underlay.boundary[i])
    const b = S(underlay.boundary[(i + 1) % underlay.boundary.length])
    return <line className={`street-edge${picked ? ' picked' : ''}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
  }
  const gapMarks = furnitureGaps.map(c => (
    <g key={`gap-${c.side}`} className="clearance">
      <path d={path([c.from, c.to], false)} />
      {dimLabel(c.from, c.to, 0, mm(c.dist), `gap-label-${c.side}`, 'clearance-label', 18)}
    </g>
  ))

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
  // On a phone the first corner also says what to do next, as the stair's start does (journey-27).
  const nextTap = !touch?.phone || viewOnly ? null : lone || (ld.points === 1 && tool !== 'steps') ? 'Tap the next corner.' : rectRoom.drawing ? 'Tap the opposite corner.' : ld.points === 1 ? 'Tap the other end of the steps.' : null
  useEffect(() => {
    if (!nextTap) return
    notify(nextTap)
    return () => {
      if (usePlan.getState().notice === nextTap) notify(null)
    }
  }, [nextTap, notify])

  /**
   * A stair on the plan. On its own level it reads UP from its bottom step; on the floor it
   * arrives at (`arriving`) it's the hole it comes up into, reading DN from its top; `ghost` is
   * the level below's stair, faint, for lining up.
   */
  const stairSymbol = (st: Stair, ghost = false, isPreview = false, arriving = false) => {
    const L = stairLayout(st)
    const sel = !arriving && isSel('stair', st.id)
    const cls = `stair${sel ? ' selected' : ''}${ghost ? ' ghost' : ''}${isPreview ? ' preview' : ''}${arriving ? ' arriving' : ''}`
    // The arrow points the way you walk: up to the top, or down from it to the bottom step.
    const walk = arriving ? [...L.walk].reverse() : L.walk
    const end = walk[walk.length - 1]
    const before = walk[walk.length - 2]
    const ux = (end[0] - before[0]) / (Math.hypot(end[0] - before[0], end[1] - before[1]) || 1)
    const uy = (end[1] - before[1]) / (Math.hypot(end[0] - before[0], end[1] - before[1]) || 1)
    const h = Math.min(0.3, st.width * 0.3)
    const a1: Vec2 = [end[0] - ux * h - uy * h * 0.6, end[1] - uy * h + ux * h * 0.6]
    const a2: Vec2 = [end[0] - ux * h + uy * h * 0.6, end[1] - uy * h - ux * h * 0.6]
    // The stair being placed reads UP just off its bottom step; one on the plan has its words
    // drawn over the walls (stairWords, below).
    const start = walk[0]
    const sx = walk[1][0] - start[0]
    const sy = walk[1][1] - start[1]
    const sl = Math.hypot(sx, sy) || 1
    const [lx, ly] = S([start[0] - (sx / sl) * STAIR_MARK_OFF, start[1] - (sy / sl) * STAIR_MARK_OFF])
    return (
      <g key={`${st.id}${ghost ? '-ghost' : ''}${arriving ? '-arriving' : ''}`} className={cls}>
        <path className="stair-body" d={path(L.outline)} />
        {!ghost && <path className="stair-treads" d={L.treadLines.map(l => path(l, false)).join('')} />}
        {!ghost && <path className="stair-walk" d={path(walk, false) + path([a1, end, a2], false)} />}
        {isPreview && st.width * k > 14 && (
          <text className="stair-label" x={lx} y={ly} textAnchor="middle" dominantBaseline="middle">
            UP
          </text>
        )}
      </g>
    )
  }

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
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={
          touch
            ? e => {
                // The system took the touch (a call, a swipe home): drop it without acting on it.
                fingers.current.delete(e.pointerId)
                if (fingers.current.size < 2) pinch.current = null
                if (fingers.current.size === 0) afterPinch.current = false
                cancelDrag()
                settle()
              }
            : undefined
        }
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
        {!ghost && gapMarks}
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
        {ghost && gapMarks}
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

/** A click this close to the corner just put down (m) is the second click of a double-click, not a new corner. */
const SAME_CORNER = 0.005

/** An outline without corners put down twice in the same place, the last and the first included (draw-09). */
const withoutRepeats = (pts: Vec2[]) => pts.filter((p, i) => !near(p, pts[(i + pts.length - 1) % pts.length]))

const near = (a: Vec2, b: Vec2) => Math.abs(a[0] - b[0]) < 1e-3 && Math.abs(a[1] - b[1]) < 1e-3

/** An outdoor area's name, and a selected room's, goes on another line past this many letters. */
const AREA_NAME_CHARS = 24

/** A name in its lines, one under the other. */
const nameSpans = (lines: string[], x: number) =>
  lines.length === 1
    ? lines[0]
    : lines.map((l, i) => (
        <tspan key={i} x={x} dy={i ? NAME_LINE_PX : 0}>
          {i < lines.length - 1 ? `${l} ` : l}
        </tspan>
      ))

/** The average of the corners (not the area's centre, as lib/geom's centroidOf is). */
function cornerAverage(pts: Vec2[]): Vec2 {
  let x = 0
  let y = 0
  for (const p of pts) {
    x += p[0]
    y += p[1]
  }
  return [x / pts.length, y / pts.length]
}

/** Where the pointer snapped: a square on a corner, a diamond on a wall, dashed for another level's faint wall. */
function SnapMarker({ p, kind, faint = false }: { p: Vec2; kind: string; faint?: boolean }) {
  const [x, y] = p
  const cls = faint ? 'snap faint' : 'snap'
  if (kind === 'end') return <rect className={cls} x={x - 5} y={y - 5} width={10} height={10} />
  if (kind === 'wall') return <path className={cls} d={`M${x} ${y - 6}L${x + 6} ${y}L${x} ${y + 6}L${x - 6} ${y}Z`} />
  return <path className="snap cross" d={`M${x - 5} ${y}H${x + 5}M${x} ${y - 5}V${y + 5}`} />
}

function ScaleBar({ k }: { k: number }) {
  const steps = [0.5, 1, 2, 5, 10, 20, 50]
  const m = steps.find(s => s * k >= 60) ?? 50
  const ref = useHintHeight<HTMLDivElement>()
  return (
    <div ref={ref} className="scalebar">
      <div style={{ width: m * k }} />
      <span>{m} m</span>
      <span className="scalebar-units">· lengths in mm</span>
    </div>
  )
}
