// Everything the plan editor works out from the plan and the block, each part again only when what
// it comes from changes: the level's walls and rooms, the other levels under it, what drawing snaps
// to, the ground against the floor, and the block in the house's own frame. No screen here: that is
// useViewport.ts.

import { useMemo, useState } from 'react'
import type { EarthWords } from '../a11y/summary'
import { useSpotDrawn } from '../bestspot/drawn'
import { needsEngineer } from '../checks/engineer'
import { houseOutline } from '../components/planNumbers'
import { pointInPolygon, type Vec2 } from '../lib/geom'
import { labelsContour } from '../lib/madeContours'
import { boundsOf } from '../phone/gestures'
import { contourText, finishedContours, finishedShown, planContours, readFinishedPref, saveFinishedPref } from '../plan/finishedContours'
import { levelFraming, subfloorFraming } from '../plan/framing'
import { faceAround, planarFaces, roomShape, wallPolygons, type Face } from '../plan/geometry'
import { groundOverlay, worksOverlay } from '../plan/groundOverlay'
import { ghostOpacity, groundedLevels, levelRows, useGhosts } from '../plan/levelMenu'
import { floorRL, fromSite, houseWalls, isRetaining, sortedLevels } from '../plan/model'
import { planBounds } from '../plan/ops'
import { retainingProfiles } from '../plan/retaining'
import { roofGeometry } from '../plan/roof'
import { roofsOverLevel } from '../plan/roofline'
import { setbackDims } from '../plan/setbacks'
import { useSettledPlan } from '../plan/settled'
import { stairArrivesAt } from '../plan/stairs'
import { usePlan } from '../plan/store'
import type { Drag } from './types'
import type { PlanState } from './usePlanState'
import { faceGuides } from '../pointer/faceSnap'
import { useSketch } from '../sketch/store'
import { useSketchGuides } from '../sketch/useSketchLayer'

export type PlanScene = ReturnType<typeof usePlanScene>

/**
 * The house as it is drawn: the level's walls, rooms, doors, stairs, furniture and roofs, what is picked of
 * them, and how far the house stands from the block's sides. Worked out for the plan, and for a plan with
 * something in it being dragged (Carried.tsx).
 */
export function useHouseParts({ group, level, plan, selection, showSetbacks, survey, tool, touch, viewOnly }: PlanState, dragKind: Drag['type'] | null) {
  const walls = useMemo(() => plan.walls.filter(w => w.level === level), [plan.walls, level])
  // The level's subfloor framing, when it's set to show (src/plan/framing.ts).
  const subfloor = useMemo(() => (levelFraming(plan, level).show ? subfloorFraming(plan, level) : null), [plan, level])
  const polys = useMemo(() => wallPolygons(walls), [walls])
  const faces = useMemo(() => planarFaces(walls), [walls])
  // Retaining walls are on the site, not a floor: those drawn on other levels show on this one too,
  // greyed with their level's name, and a click goes to them there. Outdoor areas are on the ground
  // too, and show and change the same on every level (drawn with the rest below).
  const siteLayer = useMemo(() => {
    const names = new Map(plan.levels.map(l => [l.id, l.name]))
    const ws = plan.walls.filter(w => w.level !== level && isRetaining(w))
    return { names, walls: ws, polys: wallPolygons(ws) }
  }, [plan.walls, plan.levels, level])
  // Its own roofs, and any over a level whose ceiling lines up with this one's (one roof over both).
  const roofs = useMemo(() => roofsOverLevel(plan, level), [plan, level])
  const roofShapes = useMemo(() => roofs.map(roof => ({ roof, g: roofGeometry(roof) })), [roofs])
  const stairs = useMemo(() => plan.stairs.filter(s => s.level === level), [plan.stairs, level])
  // Stairs that come up through this floor are drawn as the hole they climb into, over the rooms;
  // the level below's other stairs show faintly under them, for lining up.
  const arrivingStairs = useMemo(() => plan.stairs.filter(s => s.level !== level && stairArrivesAt(plan, s, level)), [plan, level])
  const furniture = useMemo(() => plan.furniture.filter(f => f.level === level), [plan.furniture, level])
  const wallOutlines = useMemo(() => [...polys.values()], [polys])
  const selFurniture = !group && selection?.type === 'furniture' ? furniture.find(f => f.id === selection.id) : undefined

  // Setbacks: how far the house is from each side of the block, while moving the house and wherever they're switched on.
  // From every level's outline, as Design › Ground › Place measures them: a split level can be the nearest.
  const setbacks = useMemo(() => {
    if (tool !== 'move' && dragKind !== 'move' && !showSetbacks) return []
    return setbackDims(houseOutline(plan).rings, plan.placement, survey, { over: true })
  }, [tool, dragKind, showSetbacks, plan, survey])

  // The Move tool's turn handle (TI-12): the house's outline, to put a handle above it.
  const moveRings = useMemo(() => (tool === 'move' && !viewOnly && !touch?.phone ? houseOutline(plan).rings : null), [tool, viewOnly, touch?.phone, plan])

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

  return { walls, subfloor, polys, faces, siteLayer, roofs, roofShapes, stairs, arrivingStairs, furniture, wallOutlines, selFurniture, setbacks, moveRings, selWall, roomShapes }
}

/** What the plan draws of the earthworks: the finished ground's contours, and the cut and fill itself. Worked out once for each result of them. */
export function useGroundParts({ plan, survey, terrain }: PlanState, earth: PlanState['earth'], { worksOn, finishedOn, underlay }: { worksOn: boolean; finishedOn: boolean; underlay: { labels: { p: Vec2; text: string }[] } }) {
  // Once the ground is cut or filled: the finished ground's contours.
  const contours = useMemo(
    () => (earth && earth.result.cut + earth.result.fill > 0.01 ? finishedContours(survey, terrain.grid, earth.result.grid, earth.strips) : null),
    [earth, survey, terrain],
  )
  const works = useMemo(() => (worksOn && earth ? worksOverlay(earth.prep.natural, earth.result.grid, survey.boundary) : null), [worksOn, earth, survey])
  const planContourLines = useMemo(
    () => (finishedOn && contours?.any ? planContours(contours, plan.placement, survey.origin, underlay.labels) : null),
    [finishedOn, contours, plan.placement, survey.origin, underlay.labels],
  )
  return useMemo(() => ({ contours, works, planContourLines }), [contours, works, planContourLines])
}

export function usePlanScene(now: PlanState, dragKind: Drag['type'] | null) {
  const { earthworks, groundDrawn: earth, groundTabs, level, noFloor, plan, shared, showGround, survey, terrain, worksTab } = now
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
  const parts = useHouseParts(now, dragKind)
  const { arrivingStairs, siteLayer, wallOutlines, walls } = parts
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
  // What Measure and Sketch snap to besides: the faces of the walls and their corners (src/pointer/faceSnap.ts).
  const faceSnaps = useMemo(() => faceGuides(wallOutlines, guides), [wallOutlines, guides])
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

  // Drawn as the user last chose; until then only in Earthworks, where the ground is the subject.
  const [finishedPref, setFinishedPref] = useState(readFinishedPref)
  const finishedOn = finishedShown(finishedPref, earthworks)
  const changeFinished = (on: boolean) => {
    setFinishedPref(on)
    saveFinishedPref(on)
  }
  const { contours, works, planContourLines } = useGroundParts(now, earth, { worksOn, finishedOn, underlay })

  return {
    spotDrawn,
    gesturing,
    calmPlan,
    earthWords,
    ...parts,
    grounded,
    levelMenu,
    ghostLevels,
    snapWalls,
    faintWalls,
    sketchShown,
    setSketchShown,
    guides,
    ghostStairs,
    isLowest,
    levelRL,
    houseless,
    groundOn,
    worksOn,
    ground,
    faceSnaps,
    underlay,
    panBounds,
    contours,
    works,
    finishedOn,
    changeFinished,
    planContourLines,
  }
}
