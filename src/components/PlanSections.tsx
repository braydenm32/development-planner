// The plan's sections: tool settings, levels, areas, the selection, position on site and the
// plan file. Design, Earthworks and their More render them (src/shell/tabs), and
// the plan's floating card shows the selection (src/shell/CanvasChrome.tsx).

import { setWallMode } from '../plan/wallMode'
import { kindPatch } from '../plan/areaLevel'
import { AreaLevelFields } from './AreaFields'
import { useEffect, useMemo, useRef, useState } from 'react'
import { DRIVE_RUN, driveVerdict, gradeText, MAX_CROSS_FALL, MAX_DRIVE_GRADE } from '../lib/drape'
import { driveHeadline, type DriveCrossing } from '../checks/crossing'
import { moveHouseTo } from './houseMove'
import type { Vec2 } from '../lib/geom'
import type { Survey } from '../lib/survey'
import { bearingName, type Terrain } from '../lib/terrain'
import { driveEndPoints, driveLevelsOf, garageRL, gradeOf, streetRL } from '../plan/driveway'
import {
  AREA_KINDS,
  areaKind,
  earthworksOf,
  isRetaining,
  floorRL,
  levelById,
  sortedLevels,
  toSite,
  wallLength,
  WALL_KINDS,
  WALL_PRESETS,
  type Area,
  type AreaKind,
  type OpeningKind,
  type Plan,
  type RoofType,
  type Room,
  type Stair,
  type StairShape,
  type Wall,
} from '../plan/model'
import {
  levelAbove,
  setWallKind,
  setWallLength,
  updateArea,
  updateOpening,
  updateRoof,
  updateRoom,
  updateStair,
  updateWall,
} from '../plan/ops'
import { defaultGables, roofGeometry } from '../plan/roof'
import { hasLanding, MAX_RISERS, MIN_LANDING, mm1, stairArrivalLevel, stairCounts, stairFlights, stairJoins, stairLayout, stairMeetsNoFloor, stairRules, type StairRule } from '../plan/stairs'
import { stairLandingIssues, UNWALKABLE } from '../plan/stairLanding'
import { DrawnTwiceNote } from './DrawnTwiceNote'
import { openingOutlook } from '../plan/openingOutlook'
import { isOpeningTool, usePlan, type Tool } from '../plan/store'
import { placeAtClearance, signedClearance } from '../plan/placement'
import { overText } from '../plan/setbacks'
import { piersGroundNote } from '../plan/platforms'
import { onNaturalGround } from '../plan/floorTypes'
import { retainingProfiles, type RetainingProfile } from '../plan/retaining'
import { useRetaining } from '../plan/retainingSession'
import { earthAgainstWall, roomArea, roofAboveGround, sameSpaceAs, sideLabel, type PlacementInfo } from '../plan/keyNumbers'
import { MIN_OPENING, openingClear, wallClear, widestOpening } from '../plan/openingFit'
import { roomInside, roomSizeText } from '../plan/roomSize'
import { offsetForGap, openingGaps } from '../pointer/openingGaps'
import { showMovingEnd } from '../plan/movingEnd'
import { MIN_WALL, stillerEnd, wallLengthProblem, type WallEnd } from '../plan/wallJoins'
import type { Earth } from '../plan/useEarthworks'
import { copySelected, duplicateSelected } from '../plan/editActions'
import { selectionCounts } from '../plan/editing'
import { shortcutText } from '../nav/keys'
import { Num, Select, TextField } from './fields'
import { DormerFields, FallField, GabletField, RoofSidesNote, RoofWallsNote } from './RoofExtras'
import { refitRoof, wallOutlineFor } from '../plan/roofFollow'
import { RETAINING_TYPES } from './retainingWords'
import { focusLost } from '../a11y/rowFocus'
import { nameAsked, useNameAsk } from './nameFocus'
import { RoomFloorType } from './FloorTypeFields'
import { RoomGround } from './GroundOverlay'
import { RoomSun } from '../sun/RoomSun'
import { isRoomType, ROOM_TYPES, roomCountsAs, roomTypeInfo, setRoomType } from '../plan/roomTypes'
import { FurniturePicker, FurnitureSelection } from './FurniturePanel'
import { PieceGroundFields } from './PieceGroundFields'
import { LandSelection, LandToolOptions } from '../landscape/LandscapePanel'
import { isLandTool } from '../landscape/model'
import { GlassDoorField, OpeningKindField, ToolOpeningKind } from './OpeningKind'
import { rememberOpening } from './openingMemory'
import { openingStyle, pocketClash, setOpeningKind, slidesInWall } from '../plan/openingStyles'
import { RetainingWallPanel } from './RetainingWallPanel'
import { OnRetainingNote } from './HouseOnTop'
import { WallsHere } from './WallsHere'
import { areaSizeText, houseOutline } from './planNumbers'
import { downloadPlan, importPlanFile, startNewPlan } from './planFile'
import { navigate } from '../nav/router'
import { RoofModeSwitch } from './RoofModeSwitch'
import { WallModeSwitch } from './WallModeSwitch'
import { RoofLineFields } from './RoofLineFields'
import { SketchColours, SketchOptions, SketchSelection } from '../sketch/SketchPanel'
import { colourSketch } from '../sketch/actions'
import { colourOf } from '../sketch/colours'
import { coveredRoofWords, moveRoofUp, roofCoveredBy, roofEavesRL, wallTopRL } from '../plan/roofline'
import { forTouch } from '../phone/words'
import { WalkFromHere } from '../walk/WalkPanel'
import { WallFinishField } from '../finishes/WallFinishField'
import { mm } from '../shell/format'

const ROOF_TYPES: { id: RoofType; label: string }[] = [
  { id: 'hip', label: 'Hip' },
  { id: 'gable', label: 'Gable' },
  { id: 'skillion', label: 'Skillion (single slope)' },
  { id: 'flat', label: 'Flat' },
  { id: 'dutch', label: 'Dutch gable (hip with a small gable on top)' },
]

// The most a number box takes, so a slip (an extra nought, metres for mm) is said and not built.
/** Longest wall (m). */
const MAX_WALL = 200
/** Thickest wall (m). */
const MAX_THICKNESS = 1
/** The biggest door, window or garage door the tools draw (m). */
const MAX_OPENING = { width: 12, height: 6, sill: 5 }
/** Steepest roof (°), and its widest eaves (m). */
const MAX_PITCH = 75
const MAX_OVERHANG = 5
/** Widest stair, deepest tread and the most one stair climbs (m). */
const MAX_STAIR_WIDTH = 3
const MAX_GOING = 0.6
const MAX_STAIR_RISE = 20

/** The stair panel's "Goes up to" choice for a top typed in by hand, not joined to a level. */
const CUSTOM_TOP = '__custom'

const STAIR_SHAPES: { id: StairShape; label: string }[] = [
  { id: 'straight', label: 'Straight' },
  { id: 'l', label: 'L-shaped (quarter landing)' },
  { id: 'u', label: 'U-shaped (half landing)' },
]

/** A straight stair with a landing part way up: a choice of the stair card's Shape, stored as a straight stair with a landing length. */
const STRAIGHT_LANDING = 'straight-landing'

/** The stair card's Shape, with the landing in it: the one place a landing is chosen. */
const STAIR_SHAPE_CHOICES: { id: string; label: string }[] = [STAIR_SHAPES[0], { id: STRAIGHT_LANDING, label: 'Straight with a landing' }, ...STAIR_SHAPES.slice(1)]

// ---------------------------------------------------------------------------
// Tools

/** Settings for what the current tool draws next. */
export function ToolOptions({ tool: shown }: { tool?: Tool }) {
  const current = usePlan(s => s.tool)
  const tool = shown ?? current
  if (tool === 'wall') return <WallOptions />
  if (tool === 'retaining') return <RetainingToolOptions />
  if (isOpeningTool(tool)) return <OpeningOptions kind={tool} />
  if (tool === 'area') return <AreaOptions />
  if (tool === 'room') return <RoomOptions />
  if (tool === 'roof') return <RoofOptions />
  if (tool === 'stair') return <StairOptions />
  if (tool === 'furniture') return <FurniturePicker />
  if (tool === 'sketch') return <SketchOptions />
  if (isLandTool(tool)) return <LandToolOptions tool={tool} />
  return null
}

/** Draw retaining walls with their own tool, at this thickness. */
function pickRetainingTool(thickness: number) {
  useRetaining.setState({ thickness })
  usePlan.getState().setTool('retaining')
}

function WallOptions() {
  const wallStyle = usePlan(s => s.wallStyle)
  const st = usePlan.getState()
  return (
    <div className="tool-options">
      <WallModeSwitch />
      <label className="num">
        <span>Wall type</span>
        <select
          value={WALL_PRESETS.findIndex(p => p.thickness === wallStyle.thickness && p.kind === wallStyle.kind)}
          onChange={e => {
            const p = WALL_PRESETS[Number(e.target.value)]
            if (!p) return
            // One tool draws retaining walls, and asks once what they hold back.
            if (p.kind === 'retaining') return pickRetainingTool(p.thickness)
            st.setWallStyle({ kind: p.kind, thickness: p.thickness })
          }}
        >
          {WALL_PRESETS.map((p, i) => (
            <option key={p.label} value={i}>
              {p.label}
            </option>
          ))}
          <option value={-1}>Custom</option>
        </select>
      </label>
      <Num label="Thickness" unit="mm" value={wallStyle.thickness} min={0.05} max={MAX_THICKNESS} onCommit={t => st.setWallStyle({ ...wallStyle, thickness: t })} />
      <Select
        label="Kind"
        value={wallStyle.kind}
        options={WALL_KINDS}
        onChange={kind => {
          if (kind === 'retaining') return pickRetainingTool(WALL_PRESETS.find(p => p.kind === 'retaining')!.thickness)
          // Switch to that kind's usual thickness, unless a custom one was set.
          const preset = WALL_PRESETS.some(p => p.kind === wallStyle.kind && p.thickness === wallStyle.thickness)
          const thickness = preset ? WALL_PRESETS.find(p => p.kind === kind)!.thickness : wallStyle.thickness
          st.setWallStyle({ kind, thickness })
        }}
      />
      {wallStyle.kind === 'external' && <p className="muted small explain">A wall drawn wholly inside the house is an internal wall (110 mm stud), whatever the type here.</p>}
      <p className="muted small explain">A retaining preset or kind picks the Retaining wall tool (T), which asks once which side a wall holds back and how high.</p>
    </div>
  )
}

export function OpeningOptions({ kind: tool }: { kind: OpeningKind }) {
  const openingDefaults = usePlan(s => s.openingDefaults)
  const st = usePlan.getState()
  return (
    <div className="tool-options">
      <ToolOpeningKind kind={tool} />
      <Num label="Width" unit="mm" value={openingDefaults[tool].width} min={MIN_OPENING} max={MAX_OPENING.width} onCommit={width => st.setOpeningDefaults(tool, { ...openingDefaults[tool], width })} />
      <Num label="Height" unit="mm" value={openingDefaults[tool].height} min={0.3} max={MAX_OPENING.height} onCommit={height => st.setOpeningDefaults(tool, { ...openingDefaults[tool], height })} />
      {tool === 'window' && (
        <Num label="Sill height" unit="mm" value={openingDefaults.window.sill} min={0} max={MAX_OPENING.sill} onCommit={sill => st.setOpeningDefaults('window', { ...openingDefaults.window, sill })} />
      )}
      {tool === 'door' && (
        <p className="muted small">
          A garage door?{' '}
          <button className="link" onClick={() => st.setTool('garage')}>
            {forTouch('Use the Garage door tool (G)')}
          </button>
          , which draws it without a swing.
        </p>
      )}
      {tool === 'garage' && <p className="muted small explain">An overhead door with no swing, drawn as a dashed line across the opening.</p>}
    </div>
  )
}

/** What each kind of area does, so a new slab's levelled ground is never a surprise. */
const AREA_NOTES: Record<AreaKind, string> = {
  slab: 'A concrete slab levels the ground under it: it adds to the cut and fill. Its top starts where its own cut and fill balance, or a step below the floor of the room it’s drawn against.',
  driveway: 'Follows the finished ground, so it leaves the ground as it is.',
  deck: 'Stands on posts, so it leaves the ground as it is. Its top starts just clear of the ground, or a step below the floor of the room it’s drawn against.',
  garden: 'An outline on the ground for a lawn or planted area. For a bed with an edge and soil, use the Garden bed tool (Y). It leaves the ground as it is, until you pick Level this area on its card.',
}

function AreaOptions() {
  const areaDefault = usePlan(s => s.areaDefault)
  const st = usePlan.getState()
  return (
    <div className="tool-options">
      <Select label="Type" value={areaDefault} options={AREA_KINDS} onChange={k => st.setAreaDefault(k)} />
      <p className="muted small">{AREA_NOTES[areaDefault]}</p>
    </div>
  )
}

/** The Type list's first line: no type, so a room goes by its name. */
const NO_ROOM_TYPE = ''

/** The Room tool's card: the type the next room gets, which also names it. It can be picked after placing instead. */
export function RoomOptions() {
  const type = usePlan(s => s.roomTypeDefault)
  const st = usePlan.getState()
  return (
    <div className="tool-options">
      <Select
        label="Type"
        value={type ?? NO_ROOM_TYPE}
        options={[{ id: NO_ROOM_TYPE, label: 'Choose after placing' }, ...ROOM_TYPES.map(t => ({ id: t.id as string, label: t.label }))]}
        onChange={id => st.setRoomTypeDefault(isRoomType(id) ? id : null)}
      />
      <p className="muted small">
        {type
          ? 'Click a room to make it this type. The type names the room and tells the estimate, the sun and BASIX what it is.'
          : 'Click a room to name it, then pick its type on its card. Or pick the type here first, and click each room it fits.'}
      </p>
      <p className="muted small">
        To draw a room in one go: Wall › Rectangle room (Shift+W).{' '}
        <button
          className="link"
          onClick={() => {
            setWallMode('rect')
            st.setTool('wall')
          }}
        >
          Draw a room
        </button>
      </p>
    </div>
  )
}

/** A room's type, under its name on the Room card, with what that makes it in the estimate. */
function RoomTypeField({ room }: { room: Room }) {
  const typed = roomTypeInfo(room) !== null
  return (
    <>
      <Select
        label="Type"
        value={typed ? (room.type as string) : NO_ROOM_TYPE}
        options={[...(typed ? [] : [{ id: NO_ROOM_TYPE, label: 'Choose a type' }]), ...ROOM_TYPES.map(t => ({ id: t.id as string, label: t.label }))]}
        onChange={id => {
          if (isRoomType(id)) usePlan.getState().commit(p => setRoomType(p, room.id, id))
        }}
      />
      <p className="muted small">{roomCountsAs(room)}</p>
    </>
  )
}

export function RoofOptions() {
  const roofDefaults = usePlan(s => s.roofDefaults)
  const st = usePlan.getState()
  return (
    <div className="tool-options">
      <RoofModeSwitch />
      <Select label="Type" value={roofDefaults.type} options={ROOF_TYPES} onChange={type => st.setRoofDefaults({ ...roofDefaults, type })} />
      {roofDefaults.type === 'flat' ? (
        <FallField value={roofDefaults.fall ?? 0} onCommit={fall => st.setRoofDefaults({ ...roofDefaults, fall })} />
      ) : (
        <Num label="Pitch" unit="°" value={roofDefaults.pitch} min={1} max={MAX_PITCH} onCommit={pitch => st.setRoofDefaults({ ...roofDefaults, pitch })} />
      )}
      <Num label="Overhang" unit="mm" value={roofDefaults.overhang} min={0} max={MAX_OVERHANG} onCommit={overhang => st.setRoofDefaults({ ...roofDefaults, overhang })} />
    </div>
  )
}

export function StairOptions() {
  const stairDefaults = usePlan(s => s.stairDefaults)
  const plan = usePlan(s => s.plan)
  const level = usePlan(s => s.activeLevel)
  const st = usePlan.getState()
  // On a level with nothing above it a stair has no floor to go up to: say so, and offer the levels a stair can start from.
  const here = plan ? levelById(plan, level) : undefined
  const top = !!plan && !!here && !levelAbove(plan, level)
  const starts = plan && top ? sortedLevels(plan).filter(l => levelAbove(plan, l.id)) : []
  return (
    <div className="tool-options">
      {top && (
        <div className="notice small stair-top-level" role="note">
          <p>
            Nothing is above {here!.name}, so a stair drawn here has no floor to go up to. A stair is drawn on the level it starts from{starts.length ? ':' : '. Add a level above under Design › Levels first.'}
          </p>
          {starts.length > 0 && (
            <div className="row">
              {starts.map(l => (
                <button key={l.id} className="secondary" onClick={() => st.setActiveLevel(l.id)}>
                  From {l.name} up to {levelAbove(plan!, l.id)!.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <Select label="Shape" value={stairDefaults.shape} options={STAIR_SHAPES} onChange={shape => st.setStairDefaults({ ...stairDefaults, shape })} />
      <Num label="Width" unit="mm" value={stairDefaults.width} min={0.6} max={MAX_STAIR_WIDTH} onCommit={width => st.setStairDefaults({ ...stairDefaults, width })} />
      {stairDefaults.shape !== 'straight' && (
        <Select
          label="Turns"
          value={stairDefaults.turn}
          options={[
            { id: 'left', label: 'Left' },
            { id: 'right', label: 'Right' },
          ]}
          onChange={turn => st.setStairDefaults({ ...stairDefaults, turn })}
        />
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// The plan file (levels and areas are in ./LevelsPanel.tsx)

export function PlanFileBody({ plan }: { plan: Plan }) {
  const fileInput = useRef<HTMLInputElement>(null)
  return (
    <>
      <p className="muted small explain">Your plan saves automatically in this browser. This file holds the house plan only, without the survey, to move the house to another project. To keep a copy of everything, use Download a backup (project file) in the project menu.</p>
      <div className="row">
        <button className="secondary" onClick={() => downloadPlan(plan)}>
          Download
        </button>
        <button className="secondary" onClick={() => fileInput.current?.click()}>
          Open
        </button>
        <button className="secondary danger" onClick={startNewPlan}>
          Start again
        </button>
      </div>
      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={async e => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          await importPlanFile(f)
        }}
      />
    </>
  )
}

export function FragmentRow({ label, value, strong, bad }: { label: string; value: string; strong?: boolean; bad?: boolean }) {
  const cls = [strong && 'strong', bad && 'bad'].filter(Boolean).join(' ')
  return (
    <>
      <dt className={strong ? 'strong' : ''}>{label}</dt>
      <dd className={cls}>{value}</dd>
    </>
  )
}

// ---------------------------------------------------------------------------
// Selection

interface SelectionProps {
  plan: Plan
  survey: Survey
  terrain: Terrain
  earth: Earth | null
}

/** Settings and numbers for the selected wall, opening, room, roof, stair, area or piece of furniture; a room leads with its area. */
/** A room's name. The Room tool, or a double-click on the room, puts the cursor in it (src/components/nameFocus.ts). */
function RoomName({ room }: { room: Room }) {
  const ask = useNameAsk()
  const n = ask.id === room.id ? ask.n : 0
  // After the box has taken the cursor (its effect runs first), so picking the room again doesn't.
  useEffect(() => {
    if (n) nameAsked()
  }, [n])
  return <TextField label="Name" value={room.name} onCommit={name => usePlan.getState().commit(p => updateRoom(p, room.id, { name }))} selectOn={n} />
}

export function SelectionPanel({ plan, survey, terrain, earth }: SelectionProps) {
  const selection = usePlan(s => s.selection)
  const extra = usePlan(s => s.extra)
  const st = usePlan.getState()
  if (!selection) return null
  // Several items: a short summary and what can be done with them together.
  if (extra.length > 0) {
    const all = [selection, ...extra]
    // Sketch lines among them can be coloured together (kept measurements stay grey).
    const ids = new Set(all.filter(x => x.type === 'sketch').map(x => x.id))
    const lines = (plan.sketch ?? []).filter(x => ids.has(x.id) && x.kind !== 'measure')
    const shared = lines.length && lines.every(x => colourOf(x) === colourOf(lines[0])) ? colourOf(lines[0]) : null
    return (
      <section className="selection multi">
        <p className="muted small">{selectionCounts(all)}</p>
        {lines.length > 0 && (
          <div className="sketch-colour-pick">
            <span className="small">{lines.length === 1 ? 'Sketch line colour' : `Colour of the ${lines.length} sketch lines`}</span>
            <SketchColours value={shared} onChange={c => colourSketch(lines.map(x => x.id), c)} label="Colour of the selected sketch lines" />
          </div>
        )}
        <WallFinishField plan={plan} walls={plan.walls.filter(w => all.some(x => x.type === 'wall' && x.id === w.id))} />
        <p className="muted small explain">Drag one to move them together, or use the arrow keys (Shift for bigger steps). Esc clears the selection.</p>
        <div className="row">
          <button className="secondary" onClick={() => copySelected()}>
            Copy
          </button>
          <button className="secondary" onClick={() => duplicateSelected()}>
            Duplicate
          </button>
        </div>
        <p className="muted small">
          <kbd>{shortcutText('mod+C')}</kbd> copy, <kbd>{shortcutText('mod+V')}</kbd> paste, <kbd>{shortcutText('mod+D')}</kbd> duplicate.
        </p>
      </section>
    )
  }
  const pl = plan.placement
  /** Finished ground (after cut and fill) at a plan point. */
  const groundAt = (p: Vec2) => {
    const q = toSite(p, pl, survey.origin)
    return (earth?.result.grid ?? terrain.grid).sample(q[0], q[1])
  }

  if (selection.type === 'land') return <LandSelection plan={plan} survey={survey} terrain={terrain} earth={earth} id={selection.id} />

  if (selection.type === 'sketch') {
    const item = plan.sketch?.find(x => x.id === selection.id)
    return item ? <SketchSelection item={item} plan={plan} survey={survey} terrain={terrain} /> : null
  }

  if (selection.type === 'wall') {
    const w = plan.walls.find(x => x.id === selection.id)
    if (!w) return null
    if (isRetaining(w)) return <RetainingWallPanel wall={w} plan={plan} survey={survey} terrain={terrain} earth={earth} />
    return (
      <section className="selection">
        <DrawnTwiceNote plan={plan} kind="wall" id={w.id} />
        <WallsHere wall={w} plan={plan} />
        <OnRetainingNote wall={w} plan={plan} />
        <WallFacts plan={plan} wall={w} groundAt={groundAt} retained={retainingProfiles(plan, survey.origin, earth?.result.grid ?? terrain.grid)} />
        <WallLength key={w.id} plan={plan} wall={w} />
        <Num label="Thickness" unit="mm" value={w.thickness} min={0.05} max={MAX_THICKNESS} onCommit={thickness => st.commit(p => updateWall(p, w.id, { thickness }))} />
        <Select
          label="Kind"
          value={w.kind}
          options={WALL_KINDS}
          // The Wall tool's own thickness for that kind, when it's set to it: the type the house is being drawn in.
          onChange={kind => st.commit(p => setWallKind(p, w.id, kind, st.wallStyle.kind === kind ? st.wallStyle.thickness : undefined))}
        />
        <WallFinishField plan={plan} walls={[w]} />
      </section>
    )
  }

  if (selection.type === 'opening') {
    const o = plan.openings.find(x => x.id === selection.id)
    const w = o && plan.walls.find(x => x.id === o.wall)
    if (!o || !w) return null
    const set = (patch: Partial<typeof o>) => {
      st.commit(p => updateOpening(p, o.id, patch))
      // The Door or Window tool starts the next one at the size this one was left at.
      if (patch.width !== undefined || patch.height !== undefined || (patch.sill !== undefined && patch.kind === undefined)) rememberOpening(o.id)
    }
    // What it has to fit in: the wall's clear run between the walls that turn off its ends, and the wall's height.
    const run = wallClear(plan.walls, w)
    const widest = widestOpening(plan.walls, w)
    const high = wallTopRL(plan, w) - floorRL(plan, w.level)
    const nib = run.from > 0.0005 || run.to < wallLength(w) - 0.0005
    const head = o.sill + o.height
    const gaps = openingGaps(plan.walls, w, o)
    // A window or glass door with another level or the ground on the other side of its wall.
    const outlook = openingOutlook(plan, o, { at: groundAt, retained: retainingProfiles(plan, survey.origin, earth?.result.grid ?? terrain.grid) })
    return (
      <section className="selection">
        <DrawnTwiceNote plan={plan} kind="opening" id={o.id} />
        {outlook && (
          <p className="notice small" role="note">
            <b>{outlook.why === 'level' ? 'It can’t see out.' : 'Below the ground outside.'}</b> {outlook.text}
          </p>
        )}
        <label className="num">
          <span>Type</span>
          {/* A door made a window takes a window's size while it's still a door's usual one, and its head stays under the wall. */}
          <select value={o.kind} onChange={e => st.commit(p => setOpeningKind(p, o.id, e.target.value as OpeningKind, usePlan.getState().openingDefaults, high))}>
            <option value="door">Door</option>
            <option value="garage">Garage door</option>
            <option value="window">Window</option>
            <option value="opening">Opening (no door)</option>
          </select>
        </label>
        <OpeningKindField opening={o} />
        <Num
          label="Width"
          unit="mm"
          value={o.width}
          min={MIN_OPENING}
          check={v => (v > widest + 1e-9 ? `Max ${mm(widest)} mm, the widest that fits ${nib ? 'between the corners of its wall' : 'its wall'}` : null)}
          onCommit={width => set({ width })}
        />
        <Num
          label="Height"
          unit="mm"
          value={o.height}
          min={0.3}
          check={v => (v + o.sill > high + 1e-9 ? `Max ${mm(high - o.sill)} mm: the wall is ${mm(high)} mm high${o.sill > 0 ? ` and the sill is at ${mm(o.sill)}` : ''}` : null)}
          onCommit={height => set({ height })}
        />
        {o.kind === 'window' && (
          <Num
            label="Sill height"
            unit="mm"
            value={o.sill}
            min={0}
            check={v => (v + o.height > high + 1e-9 ? `Max ${mm(Math.max(0, high - o.height))} mm, or its head is above the ${mm(high)} mm wall` : null)}
            onCommit={sill => set({ sill })}
          />
        )}
        {!openingClear(plan.walls, w, o) && (
          <p className="notice small">
            {o.width > widest + 0.0005
              ? `It’s wider than the ${mm(widest)} mm that fits ${nib ? 'between the corners of its wall' : 'in its wall'}. Make it narrower.`
              : 'It runs into the wall at the corner. Move it clear of the corner, or make it narrower.'}
          </p>
        )}
        {head > high + 0.0005 && (
          <p className="notice small">
            Its head is {mm(head)} mm above the floor, higher than the {mm(high)} mm wall. Lower it or make it shorter.
          </p>
        )}
        {/* Where it is in its wall: the gap to each end, by the compass, as the plan writes beside it (src/pointer/openingGaps.ts). */}
        {(['a', 'b'] as const).map(end => (
          <Num
            key={end}
            label={`From the ${endName(plan, w, end).toLowerCase()}`}
            unit="mm"
            value={gaps[end].gap}
            check={v => (v < -1e-9 ? 'Min 0 mm' : v > gaps.max + 1e-9 ? `Max ${mm(gaps.max)} mm, to stay ${nib ? 'clear of the wall at the other corner' : 'in its wall'}` : null)}
            onCommit={gap => set({ offset: offsetForGap(plan.walls, w, o, end, gap) })}
          />
        ))}
        <p className="muted small">Each is from its edge to {nib ? 'the inside corner at that end of its wall' : 'that end of its wall'}. Both show on the plan beside it.</p>
        <GlassDoorField plan={plan} opening={o} />
        {openingStyle(o) === 'pocket' && (
          <div className="row">
            <button className="secondary" onClick={() => set({ flipHinge: !o.flipHinge })}>
              Flip pocket side
            </button>
          </div>
        )}
        {pocketClash(plan, o) && (
          <p className="notice small" role="note">
            {pocketClash(plan, o)}
          </p>
        )}
        {o.kind === 'door' && !slidesInWall(openingStyle(o)) && (
          <div className="row">
            {/* A pair of doors is hinged at both sides, so only its swing flips. */}
            {openingStyle(o) !== 'double' && (
              <button className="secondary" onClick={() => set({ flipHinge: !o.flipHinge })}>
                Flip hinge
              </button>
            )}
            <button className="secondary" onClick={() => set({ flipSwing: !o.flipSwing })}>
              Flip swing
            </button>
          </div>
        )}
      </section>
    )
  }

  if (selection.type === 'room') {
    const r = plan.rooms.find(x => x.id === selection.id)
    if (!r) return null
    const area = roomArea(plan, r)
    const shared = sameSpaceAs(plan, r)
    // Its clear size inside, wall face to wall face (src/plan/roomSize.ts).
    const inside = roomInside(plan, r)
    return (
      <section className="selection">
        <div className="sel-figure">
          <span>Area</span>
          <b>{area === null ? 'not enclosed' : `${area.toFixed(2)} m²`}</b>
        </div>
        {inside && (
          <dl className="stats">
            <FragmentRow label={inside.rect ? 'Inside size' : 'Inside, at its widest'} value={roomSizeText(inside)} />
          </dl>
        )}
        {shared && (
          <p className="notice small">
            Same space as {shared.name}: no wall divides them, so this is the area of both together and it’s counted once in Rooms total. Draw the wall between them, or delete one label.
          </p>
        )}
        <RoomName room={r} />
        <RoomTypeField room={r} />
        <RoomFloorType key={r.id} plan={plan} room={r} />
        <RoomGround plan={plan} room={r} survey={survey} terrain={terrain} />
        <RoomSun plan={plan} room={r} survey={survey} terrain={terrain} earth={earth} />
        <p className="muted small">
          The room's shape comes from the walls around its label. Drag the label to move it.
          {onNaturalGround(plan, r) && ` ${piersGroundNote(earthworksOf(plan))}`}
        </p>
        {area !== null && (
          <div className="row">
            <WalkFromHere room={r.id} />
          </div>
        )}
      </section>
    )
  }

  if (selection.type === 'roof') {
    const r = plan.roofs.find(x => x.id === selection.id)
    if (!r) return null
    const g = roofGeometry(r)
    const base = roofEavesRL(plan, r)
    // Height above the natural ground directly below, checked at every corner and ridge point.
    const aboveGround = roofAboveGround(plan, r, g, survey, terrain)
    const set = (patch: Partial<typeof r>) => st.commit(p => updateRoof(p, r.id, patch))
    // Back onto the walls' outline, its gable ends, low side and dormers kept on the walls they were on.
    const fitToWalls = () => {
      const o = wallOutlineFor(plan, r)
      if (o) st.commit(p => ({ ...p, roofs: p.roofs.map(x => (x.id === r.id ? refitRoof(x, o) : x)) }))
    }
    // A storey built over all of it: it would be inside that storey, so it's flagged and can move up.
    const over = roofCoveredBy(plan, r)
    return (
      <section className="selection">
        {over && (
          <>
            <p className="notice small" role="note">
              {coveredRoofWords(over)}
            </p>
            <div className="row">
              <button
                className="secondary"
                onClick={() => {
                  st.commit(p => moveRoofUp(p, r.id))
                  st.setActiveLevel(over.id)
                  st.select({ type: 'roof', id: r.id })
                }}
              >
                Move it up to {over.name}
              </button>
            </div>
          </>
        )}
        <Select<RoofType>
          label="Type"
          value={r.type}
          options={ROOF_TYPES}
          // A Dutch gable needs ends to put its gablets on: the short ends, unless it has gable ends already.
          onChange={type => set({ type, ...(type === 'dutch' && !r.gables.some(Boolean) ? { gables: defaultGables(r.pts) } : {}) })}
        />
        {r.type !== 'flat' && <Num label="Pitch" unit="°" value={r.pitch} min={1} max={MAX_PITCH} onCommit={pitch => set({ pitch })} />}
        {r.type === 'flat' && <FallField value={r.fall ?? 0} picked onCommit={fall => set({ fall })} />}
        <Num label="Overhang" unit="mm" value={r.overhang} min={0} max={MAX_OVERHANG} onCommit={overhang => set({ overhang })} />
        <RoofSidesNote roof={r} />
        <RoofLineFields plan={plan} roof={r} />
        {r.type === 'dutch' && <GabletField roof={r} set={set} />}
        {r.type === 'gable' && <p className="muted small">{forTouch('Click')} the G and H markers on the plan to choose which ends are gables (G) and which are hipped (H).</p>}
        {r.type === 'skillion' && <p className="muted small explain">Click a marker on the plan to choose the low side. The roof rises away from it.</p>}
        {g.error ? (
          <p className="notice small">{g.error}</p>
        ) : (
          <>
          <dl className="stats">
            <FragmentRow label="Top of roof" value={`RL ${(base + g.height).toFixed(2)}`} />
            <FragmentRow label="Height above ground" value={`${aboveGround.toFixed(2)} m`} strong />
            <FragmentRow label="Roof area (sloping)" value={`${g.area.toFixed(1)} m²`} />
          </dl>
          <p className="muted small explain">Height above ground is the most the roof rises above the natural ground directly under it.</p>
          </>
        )}
        {!g.error && <DormerFields plan={plan} roof={r} g={g} set={set} />}
        <p className="muted small">Drag its corners to reshape it.</p>
        <RoofWallsNote plan={plan} roof={r} onFit={fitToWalls} />
      </section>
    )
  }

  if (selection.type === 'furniture') {
    const f = plan.furniture.find(x => x.id === selection.id)
    return f ? <FurnitureSelection item={f} plan={plan} ground={<PieceGroundFields plan={plan} item={f} survey={survey} terrain={terrain} earth={earth} />} /> : null
  }

  if (selection.type === 'stair') {
    const s = plan.stairs.find(x => x.id === selection.id)
    if (!s) return null
    const L = stairLayout(s)
    const bottom = floorRL(plan, s.level) + s.base
    const top = bottom + s.rise
    const rules = stairRules(s)
    const joins = stairJoins(plan, s)
    const counts = stairCounts(s)
    const set = (patch: Partial<typeof s>) => st.commit(p => updateStair(p, s.id, patch))
    // Its size along the way it climbs and across it, from its footprint.
    const size = stairSize(s, L.outline)
    const flights = stairFlights(s)
    const landed = hasLanding(s)
    /** Add or take away treads in one flight (0 before the landing, 1 after it, or the only one). */
    const treads = (flight: number, by: number) => {
      const n = L.risers + by
      set({ risers: n, ...(landed ? { split: flights[0] + (flight === 0 ? by : 0) } : {}) })
    }
    // The floors it can go up to: any above its bottom step, or a top typed in by hand.
    const from = levelById(plan, s.level)
    const ups = sortedLevels(plan).filter(l => l.id !== s.level && l.elevation > (from?.elevation ?? 0) + s.base + 0.1)
    // A stair that comes up to its own floor from a level below it (drawn on the upper of two split levels) goes up to its own level.
    const toOwn = typeof s.toLevel !== 'string' && stairArrivalLevel(plan, s)?.id === s.level
    const joined = typeof s.toLevel === 'string' ? s.toLevel : toOwn ? s.level : CUSTOM_TOP
    const goesTo = [...(toOwn && from ? [{ id: from.id, label: from.name }] : []), ...ups.map(l => ({ id: l.id, label: l.name })), { id: CUSTOM_TOP, label: 'Custom top RL' }]
    // What stops anyone walking it: a wall at its foot or top or across it, or arriving off the floor.
    const landing = stairLandingIssues(plan, s)
    const unwalkable = landing.filter(i => UNWALKABLE.includes(i.id)).sort((a, b) => UNWALKABLE.indexOf(a.id) - UNWALKABLE.indexOf(b.id))
    const typedTop = (t: number) => {
      // Typing the joined floor's own level keeps it joined; any other top is the person's own.
      const keep = typeof s.toLevel === 'string' && Math.abs(floorRL(plan, s.toLevel) - t) < 0.0005
      set({ rise: t - bottom, ...(keep ? {} : { toLevel: null }) })
    }
    // The top's RL: in the fold, unless the top is typed by hand (Custom top RL), when it's the field that matters.
    const topField = (
      <Num
        label="Top"
        unit="RL"
        value={top}
        check={t =>
          t < bottom + 0.1 - 1e-9
            ? `Must be at least 100 mm above the bottom, RL ${bottom.toFixed(2)}`
            : t > bottom + MAX_STAIR_RISE + 1e-9
              ? `Max ${(bottom + MAX_STAIR_RISE).toFixed(2)}: a stair climbs ${MAX_STAIR_RISE} m at most`
              : null
        }
        onCommit={typedTop}
      />
    )
    return (
      <section className="selection">
        <div className="stair-joins">
          <span>
            Up from <b>{joins.from}</b> to <b>{joins.to}</b>
          </span>
          <strong>{joins.risers}</strong>
          <span className="muted small">Treads {counts.treads}</span>
        </div>
        <DrawnTwiceNote plan={plan} kind="stair" id={s.id} />
        {/* Said before the NCC's ticks, so a stair nobody can walk doesn't read as all green. */}
        {unwalkable.length > 0 && (
          <div className="notice small stair-blocked" role="note">
            <p>
              <b>Nobody can walk this stair yet.</b>
            </p>
            {unwalkable.map(issue => (
              <p key={issue.id}>{issue.text}</p>
            ))}
          </div>
        )}
        <ul className="stair-rules" aria-label="NCC stair limits">
          {rules.map(r => (
            <li key={r.id} className={r.ok ? 'ok' : 'bad'}>
              {r.ok ? '✓' : '✗'} {r.label} {mm1(r.value)} mm <span>({Math.round(r.range[0] * 1000)}–{Math.round(r.range[1] * 1000)})</span>
            </li>
          ))}
        </ul>
        {rules.some(r => !r.ok) && <p className="notice small">{stairRuleAdvice(rules, s.risers !== undefined)}</p>}
        {/* Shape is the one landing choice (DRAW-15): a straight flight with a landing is a shape of its own here. */}
        <Select
          label="Shape"
          value={s.shape === 'straight' && landed ? STRAIGHT_LANDING : s.shape}
          options={STAIR_SHAPE_CHOICES}
          onChange={id =>
            id === STRAIGHT_LANDING
              ? set({ shape: 'straight', landing: Math.max(MIN_LANDING, s.width) })
              : id === 'straight'
                ? set({ shape: 'straight', landing: 0 })
                : set({ shape: id as StairShape })
          }
        />
        {s.shape !== 'straight' && (
          <Select
            label="Turns"
            value={s.turn}
            options={[
              { id: 'left', label: 'Left' },
              { id: 'right', label: 'Right' },
            ]}
            onChange={turn => set({ turn })}
          />
        )}
        <Num label="Width" unit="mm" value={s.width} min={0.5} max={MAX_STAIR_WIDTH} onCommit={width => set({ width })} />
        <Num label="Tread depth (going)" unit="mm" value={s.going} min={0.15} max={MAX_GOING} onCommit={going => set({ going })} />
        {s.shape === 'straight' && landed && (
          <Num label="Landing length" unit="mm" value={Math.max(MIN_LANDING, s.landing ?? 0)} min={MIN_LANDING} max={6} range="750 mm (the NCC's least) to 6 m" onCommit={landing => set({ landing })} />
        )}
        {landed ? (
          <>
            <TreadCount label="Treads before landing" value={flights[0] - 1} min={0} more={L.risers < MAX_RISERS} onStep={by => treads(0, by)} />
            <TreadCount label="Treads after landing" value={flights[1] - 1} min={0} more={L.risers < MAX_RISERS} onStep={by => treads(1, by)} />
          </>
        ) : (
          <TreadCount label="Treads" value={L.risers - 1} min={1} more={L.risers < MAX_RISERS} onStep={by => treads(0, by)} />
        )}
        {(s.risers !== undefined || s.split !== undefined) && (
          <p className="muted small tread-set">
            Treads set by hand: each riser is {mm1(L.riser)} mm.{' '}
            <button className="link" onClick={() => set({ risers: undefined, split: undefined })}>
              Fit to 190 mm risers
            </button>
          </p>
        )}
        <Select label="Goes up to" value={joined} options={goesTo} onChange={id => (id === s.level ? undefined : set({ toLevel: id === CUSTOM_TOP ? null : id }))} />
        {joined === CUSTOM_TOP && topField}
        <details className="stair-more">
          <summary>Levels and direction</summary>
          <Num
            label="Bottom"
            unit="RL"
            value={bottom}
            check={b =>
              b > top - 0.1 - 1e-9
                ? `Must be at least 100 mm below the top, RL ${top.toFixed(2)}`
                : b < top - MAX_STAIR_RISE - 1e-9
                  ? `Min ${(top - MAX_STAIR_RISE).toFixed(2)}: a stair climbs ${MAX_STAIR_RISE} m at most`
                  : null
            }
            onCommit={b => set({ base: b - floorRL(plan, s.level), rise: top - b })}
          />
          {joined !== CUSTOM_TOP && topField}
          <Num label="Direction" unit="°" value={s.angle} onCommit={angle => set({ angle: ((angle % 360) + 360) % 360 })} />
        </details>
        {stairMeetsNoFloor(plan, s) && (
          <p className="notice small">Its top (RL {top.toFixed(2)}) meets no floor. Pick the level it goes up to, or add a level above.</p>
        )}
        {landing.filter(i => !UNWALKABLE.includes(i.id)).map(issue => (
          <p key={issue.id} className="notice small" role="note">
            {issue.text}
          </p>
        ))}
        <dl className="stats">
          <FragmentRow label="Length" value={`${size.along.toFixed(2)} m`} />
          {s.shape !== 'straight' && <FragmentRow label="Across" value={`${size.across.toFixed(2)} m`} />}
        </dl>
        <p className="muted small explain">The limits are the NCC’s for a house stair: risers 115–190 mm, going 240–355 mm, 2 risers + going 550–700 mm (the range people find comfortable), and no more than 18 risers in a flight.</p>
        <div className="row">
          <button className="secondary" onClick={() => set({ angle: (s.angle + 90) % 360 })}>
            Rotate 90°
          </button>
          <button
            className="secondary"
            title="Start the stair on the ground at its bottom step, keeping its top where it is"
            onClick={() => {
              const g = Math.round(groundAt(s.at) * 1000) / 1000
              if (g < top - 0.1) set({ base: g - floorRL(plan, s.level), rise: top - g })
            }}
          >
            Start on the ground
          </button>
        </div>
        <p className="muted small explain">Drag the stair to move it. The floor it goes up to gets an opening where the stair arrives, and its top follows that floor's level.</p>
      </section>
    )
  }

  const a = plan.areas.find(x => x.id === selection.id)
  if (!a) return null
  const kind = areaKind(a)
  return (
    <section className="selection">
      {/* Its size up top, as a room's is (LD-26); the header says what it is (a pad, a driveway, an outdoor area). */}
      <div className="sel-figure">
        <span>Size</span>
        <b>{areaSizeText(a.pts)}</b>
      </div>
      <TextField label="Name" value={a.name} onCommit={name => st.commit(p => updateArea(p, a.id, { name }))} />
      <Select<AreaKind> label="Type" value={kind} options={AREA_KINDS} onChange={k => st.commit(p => updateArea(p, a.id, kindPatch(p, a, k, survey.origin, terrain.grid)))} />
      <AreaLevelFields plan={plan} area={a} survey={survey} terrain={terrain} earth={earth} />
      {kind === 'driveway' && (
        <p className="muted small">
          Its levels, grade and street crossing are in{' '}
          <button className="link" onClick={() => navigate({ kind: 'app', area: 'design', tab: 'driveway', view: 'plan' })}>
            Design › Driveway
          </button>
          .
        </p>
      )}
      <p className="muted small">Drag the corner handles to reshape it.</p>
    </section>
  )
}

/** Which way a wall's end lies from its middle, by the compass: "East end". */
function endName(plan: Plan, w: Wall, end: WallEnd): string {
  const [from, to] = end === 'b' ? [w.a, w.b] : [w.b, w.a]
  // The plan's x axis is turned anticlockwise from east by the placement's rotation.
  const t = (plan.placement.rotation * Math.PI) / 180
  const dx = to[0] - from[0]
  const dy = to[1] - from[1]
  const e = dx * Math.cos(t) - dy * Math.sin(t)
  const n = dx * Math.sin(t) + dy * Math.cos(t)
  const name = bearingName((Math.atan2(e, n) * 180) / Math.PI)
  return `${name[0].toUpperCase()}${name.slice(1)} end`
}

/**
 * A house wall's length, and the end that moves when it's typed. The walls joined at that end
 * slide with it so the plan stays square; a length that would cut off a door or window, or squeeze
 * a wall out, stays in the box in red with the nearest length that works.
 */
function WallLength({ plan, wall: w }: { plan: Plan; wall: Wall }) {
  // The end that disturbs less of the plan, until the person picks one.
  const [picked, setPicked] = useState<WallEnd | null>(null)
  const end = picked ?? stillerEnd(plan, w.id)
  // While the length is being typed (or the end chosen), the plan marks the end that will move.
  const [focused, setFocused] = useState(false)
  useEffect(() => {
    showMovingEnd(focused ? { wall: w.id, end } : null)
    return () => showMovingEnd(null)
  }, [focused, w.id, end])
  return (
    <div style={{ display: 'contents' }} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}>
      <Num
        label="Length"
        unit="mm"
        value={wallLength(w)}
        min={MIN_WALL}
        max={MAX_WALL}
        check={len => wallLengthProblem(plan, w.id, len, end)}
        onCommit={len => usePlan.getState().commit(p => setWallLength(p, w.id, len, end))}
      />
      <Select<WallEnd>
        label="End that moves"
        value={end}
        options={[
          { id: 'b', label: endName(plan, w, 'b') },
          { id: 'a', label: endName(plan, w, 'a') },
        ]}
        onChange={setPicked}
      />
      <p className="muted small explain">Length is measured along the middle of the wall, corner to corner. The walls joined at that end slide with it, so the plan stays square.</p>
    </div>
  )
}

/** A house wall's level, its height and top, and how far the ground comes up it. */
function WallFacts({ plan, wall: w, groundAt, retained }: { plan: Plan; wall: Wall; groundAt: (p: Vec2) => number; retained: RetainingProfile[] }) {
  const level = levelById(plan, w.level)
  if (!level) return null
  const floor = floorRL(plan, w.level)
  // Inside walls stand on the floor; only an outside wall can have earth against it.
  const outside = w.kind === 'external'
  // A retaining wall against it: the earth it holds back, as its own panel says (CE-03).
  const earth = outside ? earthAgainstWall(w, floor, groundAt, retained) : -Infinity
  const buried = earth > 0.05
  // An outside wall under a roof whose eaves sit above the ceiling rises to meet it.
  const top = wallTopRL(plan, w)
  const raised = top > floor + level.height + 0.0005
  return (
    <>
      <dl className="stats">
        <FragmentRow label="On" value={`${level.name}, FFL RL ${floor.toFixed(2)}`} />
        <FragmentRow
          label="Height"
          value={
            raised
              ? `${Math.round((top - floor) * 1000)} mm, up to the roof at RL ${top.toFixed(2)}`
              : `${Math.round(level.height * 1000)} mm, top RL ${(floor + level.height).toFixed(2)}`
          }
        />
        {outside && <FragmentRow label="Earth against this wall" value={buried ? `up to ${Math.round(earth * 1000)} mm above the floor` : 'none: the ground outside is below the floor'} strong={buried} />}
      </dl>
      {buried && (
        <p className="notice small">
          Earth comes up this wall. A wall holding back earth has to be built as a retaining wall (tanked masonry or concrete), or the ground cut back
          clear of it.
        </p>
      )}
      <p className="muted small">
        {raised
          ? `It runs up past ${level.name}’s ceiling to meet the roof, whose eaves sit higher; change where the roof sits in Design › Roofs.`
          : `Its height is ${level.name}’s ceiling height; change it in Design › Levels.`}
      </p>
    </>
  )
}

/** What to change when a stair is outside the NCC's limits, in a sentence. */
/** A stair's footprint along the way it climbs and across it (m). */
function stairSize(s: Stair, outline: Vec2[]): { along: number; across: number } {
  const t = (s.angle * Math.PI) / 180
  const a = outline.map(p => p[0] * Math.cos(t) + p[1] * Math.sin(t))
  const b = outline.map(p => -p[0] * Math.sin(t) + p[1] * Math.cos(t))
  return { along: Math.max(...a) - Math.min(...a), across: Math.max(...b) - Math.min(...b) }
}

/** A count with − and + beside it: the treads in a flight. */
function TreadCount({ label, value, min, more, onStep }: { label: string; value: number; min: number; more: boolean; onStep: (by: number) => void }) {
  return (
    <div className="num tread-count">
      <span>{label}</span>
      <span className="tread-count-steps" role="group" aria-label={label}>
        <button type="button" aria-label={`One fewer (${label.toLowerCase()})`} disabled={value <= min} onClick={() => onStep(-1)}>
          −
        </button>
        <output aria-live="polite">{value}</output>
        <button type="button" aria-label={`One more (${label.toLowerCase()})`} disabled={!more} onClick={() => onStep(1)}>
          +
        </button>
      </span>
    </div>
  )
}

function stairRuleAdvice(rules: StairRule[], treadsSet = false): string {
  const bad = new Set(rules.filter(r => !r.ok).map(r => r.id))
  const riser = rules.find(r => r.id === 'riser')
  if (treadsSet && riser && !riser.ok)
    return riser.value > riser.range[1] ? 'Its risers are over 190 mm: add treads, or fit it to 190 mm risers.' : 'Its risers are under 115 mm: take treads away, or fit it to 190 mm risers.'
  if (bad.has('riser')) return 'Its risers are under 115 mm: the climb is too small for a stair. Use a ramp, or start the stair lower.'
  if (bad.has('going')) return 'Its tread depth (going) is outside 240–355 mm. Change it to bring the stair into range.'
  return 'Comfortable stairs have 2 risers + going between 550 and 700 mm. Change the tread depth to bring it into range.'
}

/** A driveway's grade along its direction (garage end to street end) and the tilt across it, with whether a car can manage it. */
export function DrivewayGrade({ plan, area: a, survey, terrain, earth, crossing }: { plan: Plan; area: Area; survey: Survey; terrain: Terrain; earth: Earth | null; crossing?: DriveCrossing | null }) {
  const ends = driveEndPoints(plan, a, survey.origin, survey.boundary)
  if (!ends) return null
  // With levels of its own the finished ground under it is the drive itself, which Levels reads;
  // these are the natural ground's grades along it, for comparison.
  const levels = driveLevelsOf(plan, a, ends)
  const levelled = streetRL(levels) !== null || garageRL(plan, levels) !== null
  const grade = gradeOf(levelled ? terrain.grid : (earth?.result.grid ?? terrain.grid), ends)
  const tooSteep = !!grade && grade.steepest > MAX_DRIVE_GRADE
  const tilted = !!grade && grade.crossFall > MAX_CROSS_FALL + 1e-6
  // Following the ground, its verdict is the Driveway grade check's, so the panel gives one answer.
  const head = grade && crossing ? driveHeadline(crossing, grade.average) : null
  const verdict = head ? (head.lead === 'Steepest' ? `${head.chip}: steepest ${head.grade}${head.where}` : head.chip) : grade ? driveVerdict(grade) : ''
  return (
    <>
      {levelled && grade !== null && <h4 className="drive-ground">The ground there now, before the works</h4>}
      {grade !== null && (
        <>
          <dl className="stats">
            <FragmentRow label="Average grade along the drive" value={gradeText(grade.average)} />
            <FragmentRow label={`Steepest ${DRIVE_RUN} m along the drive`} value={gradeText(grade.steepest)} strong={tooSteep} />
            <FragmentRow label="Tilt across the drive (cross-fall), steepest" value={gradeText(grade.crossFall)} strong={!levelled && tilted} />
          </dl>
          {!levelled && <p className={(head ? head.bad : tooSteep || tilted) ? 'notice small' : 'muted small'}>{verdict}.</p>}
        </>
      )}
      <p className="muted small">
        {levelled
          ? 'The cut and fill grades the ground under the drive to its levels, level across. These are the natural ground’s grades along it and its tilt across it, before the works.'
          : `This driveway follows the finished ground. Grades are along it from the garage end to the street end, down the middle; steeper than about 1 in 4 (25%) over ${DRIVE_RUN} m, about a car's wheelbase, is hard to drive on; a tilt across it of more than about 1 in 16 (6%) is worth checking with whoever designs the drive. Give it a level under Levels and the cut and fill levels it across.`}
      </p>
    </>
  )
}


// ---------------------------------------------------------------------------
// Position on site




/** How far from the block (m) the house can be typed: far past any real move, and short of a coordinate typed wrong. */
const FAR_FROM_BLOCK = 1000

/** Why a typed easting or northing can't be used: it would put the house nowhere near the block. */
export function originCheck(survey: Survey, axis: 0 | 1): (v: number) => string | null {
  const at = survey.boundary.map(p => p[axis] + survey.origin[axis])
  const lo = Math.min(...at)
  const hi = Math.max(...at)
  return v => (v < lo - FAR_FROM_BLOCK || v > hi + FAR_FROM_BLOCK ? `Over 1 km from the block, which is between ${lo.toFixed(2)} and ${hi.toFixed(2)}` : null)
}

export function PlacementOriginFields({ plan, survey }: { plan: Plan; survey: Survey }) {
  const pl = plan.placement
  return (
    <>
      <Num label="Easting of plan origin" unit="m" value={pl.e} check={originCheck(survey, 0)} onCommit={e => moveHouseTo(p => ({ ...p.placement, e }), survey)} />
      <Num label="Northing of plan origin" unit="m" value={pl.n} check={originCheck(survey, 1)} onCommit={n => moveHouseTo(p => ({ ...p.placement, n }), survey)} />
    </>
  )
}

/**
 * Typed setbacks: the house's distance to each side of the block, which slides it square to that
 * side. A side the house goes past shows how far, below its field in red, and a negative distance.
 */
export function BoundaryDistances({ plan, survey, info }: { plan: Plan; survey: Survey; info: PlacementInfo }) {
  const gross = useMemo(() => houseOutline(plan).rings, [plan])
  return (
    <>
      <h3>Distance to boundary</h3>
      <p className="muted small">
        Type a distance to slide the house square to that side.{info.sides.some(s => s.level) && ' Each is measured from the nearest level.'}
      </p>
      {info.sides.map((s, i) => (
        <div key={i} className={s.over > 0 ? 'boundary-over' : undefined}>
          <Num
            label={s.level ? `${sideLabel(info.sides, s)}, ${s.level}` : sideLabel(info.sides, s)}
            unit="mm"
            value={Math.round(signedClearance(s) * 1000) / 1000}
            min={0}
            check={d => (d > FAR_FROM_BLOCK ? 'Over 1 km from the boundary' : null)}
            onCommit={d => moveHouseTo(p => placeAtClearance(gross, p.placement, survey, i, d), survey)}
          />
          {s.over > 0 && <p className="over-note small">{overText(s.over)} the boundary: part of the house is outside the lot.</p>}
        </div>
      ))}
    </>
  )
}
/** Thickness of the next retaining wall, from the retaining presets. */
export function RetainingToolOptions() {
  const thickness = useRetaining(s => s.thickness)
  // Draw a retaining wall, pressed from the keyboard, gives way to these: focus goes to them, not the page (AP-08).
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (focusLost()) box.current?.querySelector<HTMLElement>('select')?.focus()
  }, [])
  return (
    <div className="tool-options" ref={box}>
      <Select
        label="Type"
        value={thickness}
        options={RETAINING_TYPES.map(t => ({ id: t.thickness, label: t.label }))}
        onChange={t => useRetaining.setState({ thickness: t })}
      />
      <p className="muted small">{forTouch('Click its start, then each corner; double-click or Esc to finish. Its panel asks once which side it holds back and how high, for every piece, and cuts or fills the ground to suit.')}</p>
    </div>
  )
}
