// What the plan editor goes by before anything is drawn: the plan and what is picked in it, the tool
// and its settings, and where in the app the plan is, which says what may be done to it here.

import { useContext, useEffect, useState } from 'react'
import { CanvasFrame } from '../components/canvasFrame'
import { useQuestionContext } from '../flow/questions'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { readsTheHouse } from '../nav/route'
import { useRouter } from '../nav/router'
import { useTouchCanvas } from '../phone/device'
import { tintIsWorks } from '../plan/groundOverlay'
import { isRetaining } from '../plan/model'
import { useMovingEnd } from '../plan/movingEnd'
import { useRetaining } from '../plan/retainingSession'
import { usePlan, type Selection } from '../plan/store'
import { frontEdgeOf } from '../plan/streetSide'
import type { Earth } from '../plan/useEarthworks'
import { useWallFace } from '../plan/wallFace'
import { useWallFocus } from '../plan/wallFocus'
import { useWallMode } from '../plan/wallMode'
import { useStripSpace } from '../sectionStrip/store'
import { useOnGround, useOnGroundTabs } from '../shell/parts'
import { useSiteStore } from '../site/store'
import { useSketch } from '../sketch/store'
import { useStreetAsk, useStreetAskOpen } from '../start/streetQuestion'

export interface PlanEditorProps {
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

export type PlanState = ReturnType<typeof usePlanState>

/** The earthworks to draw: the newest, but while something is dragged the ones the plan was drawn with, so its drawing is left alone. */
const heldWhileCarried = (kept: { earth: Earth | null }, earth: Earth | null) => {
  if (!usePlan.getState().moving) kept.earth = earth
  return kept.earth
}

export function usePlanState(props: PlanEditorProps) {
  const { survey, earth = null, viewKey = null, showSetbacks = false, earthworks = false, shared = false, surveyed = true } = props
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
  const [kept] = useState({ earth })
  const groundDrawn = heldWhileCarried(kept, earth)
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

  const askingStreet = useStreetAskOpen(plan, survey.boundary)
  // While it's asked, the side picked (none to start) shows on the block, and the one pointed at (LiveSheet.tsx).
  const streetPicked = useStreetAsk(s => s.chosen)
  const streetEdge = frontEdgeOf(plan, survey.boundary)
  const newRetaining = useRetaining(s => s.newWall)
  // Retaining walls tags every wall with its height, and its list lights the wall pointed at or zooms to it.
  const onRetainingTab = useOnGround('retaining')
  // Ground and Driveway tint the plan with the cut and fill itself, so orange and blue mean one thing there (FL-09).
  const worksTab = useRouter(s => s.route.kind === 'app' && tintIsWorks(s.route.area, s.route.tab))
  const onPlaceTab = useOnGround('place')
  const movingEnd = useMovingEnd(s => s.at)
  const wallChanged = useWallFocus(s => s.changed)
  const wallZoom = useWallFocus(s => s.zoom)
  const retainingThickness = useRetaining(s => s.thickness)

  const wallMode = useWallMode(s => s.mode)
  // Wall by wall, drawn by a face (src/plan/wallFace.ts): the points are that face, not the centreline.
  const wallFace = useWallFace(s => s.face)
  // What a press and drag does with the Sketch tool depends on what it draws (src/pointer/dragDraw.ts).
  const sketchMode = useSketch(s => s.mode)
  const faceFlipped = useWallFace(s => s.flipped)
  const byFace = tool === 'wall' && wallMode === 'line' && wallFace !== 'centre'
  const draftKey = `${tool === 'wall' ? `wall:${wallMode}:${wallFace}` : tool}|${level}`
  return {
    survey,
    terrain: props.terrain,
    earth,
    groundDrawn,
    up: props.up,
    onUpChange: props.onUpChange,
    showGround: props.showGround,
    viewKey,
    showSetbacks,
    earthworks,
    shared,
    surveyed,
    plan,
    tool,
    level,
    selection,
    extra,
    group,
    isSel,
    wallStyle,
    openingDefaults,
    roofDefaults,
    roofMode,
    stairDefaults,
    areaDefault,
    furnitureDefaults,
    fitToken,
    fitTarget,
    frame,
    touch,
    viewOnly,
    area,
    tabOpen,
    groundTabs,
    inDesign,
    guarded,
    houseLocked,
    readsHouse,
    noFloor,
    stripShows,
    insets,
    askingStreet,
    streetPicked,
    streetEdge,
    newRetaining,
    onRetainingTab,
    worksTab,
    onPlaceTab,
    movingEnd,
    wallChanged,
    wallZoom,
    retainingThickness,
    wallMode,
    wallFace,
    sketchMode,
    faceFlipped,
    byFace,
    draftKey,
  }
}
