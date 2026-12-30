// How a floor is built, as a field: each level's floor type in Design › Floors (the old layout's
// Levels), and a room's own in its settings. The usual two show first; the rest wait behind
// "More floor types", as in the card that asks.

import { useContext, useState } from 'react'
import type { Vec2 } from '../lib/geom'
import { buildingOutline, faceAround, offsetPolygon, planarFaces } from '../plan/geometry'
import { cutUnderPiers, pierOutlines } from '../plan/platforms'
import { cantileverWarning, framingSummary, levelFraming, subfloorFraming, tallestPier, tallPierWarning } from '../plan/framing'
import { groundAtPlan } from '../plan/groundOverlay'
import { ShellContext } from '../shell/context'
import {
  DEFAULT_FLOOR_TYPE,
  FLOOR_TYPES,
  FRAMED_FLOOR,
  floorTypeChoices,
  floorTypeInfo,
  isLowestLevel,
  levelBuildsAs,
  levelFloorAnswer,
  levelFloorChoices,
  levelFloorType,
  ON_GROUND_GAP,
  roomFloorType,
  setLevelFloorType,
  type FloorTypeId,
  type LevelFloor,
} from '../plan/floorTypes'
import { earthworksOf, FLOOR_STRUCTURE, floorRL, levelById, type FloorFraming, type Plan, type Room } from '../plan/model'
import { updateLevel, updateRoom } from '../plan/ops'
import { usePlan } from '../plan/store'
import { Num, Select } from './fields'

/** The "More floor types" link, while some are hidden. */
function MoreLink({ shown, onMore }: { shown: number; onMore: () => void }) {
  if (shown >= FLOOR_TYPES.length) return null
  return (
    <button type="button" className="link floor-more" onClick={onMore}>
      More floor types
    </button>
  )
}

/**
 * A level's floor type. A level on the ground (the lowest, or a split level within about a metre
 * of the ground under its walls: `onGround`) chooses from the floor types; one well above the
 * ground is framed, or a suspended slab. Whatever the level holds already always shows.
 */
export function LevelFloorType({ plan, level, onGround }: { plan: Plan; level: string; onGround?: boolean }) {
  const [more, setMore] = useState(false)
  const lowest = isLowestLevel(plan, level)
  const grounded = onGround || lowest
  const answer = levelFloorAnswer(plan, level)
  const t = levelBuildsAs(plan, level)
  const choices = levelFloorChoices(grounded, lowest, more, answer)
  // Not chosen yet: on the ground that's asked for; well above it, framed is the answer already.
  const unset = answer === undefined && grounded
  const options: { id: LevelFloor | ''; label: string }[] = [
    ...(unset ? [{ id: '' as const, label: t === 'framed' ? 'Not chosen yet (framed for now)' : 'Not chosen yet (builds as a slab)' }] : []),
    ...choices,
  ]
  // Built as if on the ground (a slab or piers) though it's well above it.
  // Whether it's on the ground is read under its walls: with none drawn yet, nothing is claimed.
  const drawn = plan.walls.some(w => w.level === level && w.kind !== 'retaining')
  const high = drawn && !grounded && t !== 'framed' && t !== 'suspended'
  const gap = `${Math.round(ON_GROUND_GAP * 1000) / 1000} m`
  return (
    <div className="floor-type-field">
      <Select<LevelFloor | ''>
        label="Floor type"
        value={unset ? '' : (answer ?? t)}
        options={options}
        onChange={id => usePlan.getState().commit(p => setLevelFloorType(p, level, id || undefined))}
      />
      {grounded && <MoreLink shown={choices.filter(c => c.id !== FRAMED_FLOOR.id).length} onMore={() => setMore(true)} />}
      <p className="muted small">
        {t === 'framed' ? FRAMED_FLOOR.earthworks : `${floorTypeInfo(t).earthworks} Rooms follow this unless a room says otherwise.`}
        {grounded && !lowest && (t === 'framed' ? ` It’s within ${gap} of the ground under its walls.` : ` It’s within ${gap} of the ground under its walls, so it can sit on it.`)}
        {!grounded && !high && (drawn ? ' This level is well above the ground.' : ' Once it has walls, the app can tell whether it sits on the ground, and asks how it’s built if it does.')}
      </p>
      {high && <p className="small floor-type-warn">This level is more than {gap} above the ground under all its walls: built this way it needs a lot of fill or tall piers.</p>}
      {(t === 'framed' || floorTypeInfo(t).ground === 'natural') && (
        <PiersCut plan={plan} level={level} rings={buildingOutline(planarFaces(plan.walls.filter(w => w.level === level))).outlines} />
      )}
      <FloorFramingFields plan={plan} level={level} />
    </div>
  )
}

/** A room's own floor type on a level built on the ground, or "same as the floor". */
export function RoomFloorType({ plan, room }: { plan: Plan; room: Room }) {
  const [more, setMore] = useState(false)
  // A room has a floor of its own only on a level built on the ground; a framed level's rooms are framed.
  const lt = levelFloorType(plan, room.level)
  if (lt === 'framed') return null
  const levelType = floorTypeInfo(lt ?? DEFAULT_FLOOR_TYPE)
  const own = room.foundation
  const choices = floorTypeChoices(more, own)
  const name = levelById(plan, room.level)?.name ?? 'the floor'
  // Until the floor's own type is answered, "same as" says so rather than naming the default.
  const options: { id: FloorTypeId | ''; label: string }[] = [{ id: '', label: `Same as ${name} (${lt === undefined ? 'not chosen yet' : levelType.short})` }, ...choices.map(c => ({ id: c.id, label: c.label }))]
  const t = roomFloorType(plan, room)
  return (
    <div className="floor-type-field">
      <Select<FloorTypeId | ''>
        label="Floor"
        value={own ?? ''}
        options={options}
        onChange={id => usePlan.getState().commit(p => updateRoom(p, room.id, { foundation: id || undefined }))}
      />
      <MoreLink shown={choices.length} onMore={() => setMore(true)} />
      {t !== 'framed' && <p className="muted small">{floorTypeInfo(t).earthworks}</p>}
      {t !== 'framed' && floorTypeInfo(t).ground === 'natural' && <PiersCut plan={plan} level={room.level} rings={roomRing(plan, room)} />}
    </div>
  )
}

/** A room's floor, out to the outside of its walls; none while its walls don't enclose it. */
function roomRing(plan: Plan, room: Room): Vec2[][] {
  const f = faceAround(room.at, planarFaces(plan.walls.filter(w => w.level === room.level)))
  return f ? [offsetPolygon(f.pts, f.thickness.map(t => -t / 2))] : []
}

/**
 * A floor on piers sitting at or below the ground: the earthworks dig the ground out under it to
 * keep the gap under the framing, so say how deep, where it's picked.
 */
function PiersCut({ plan, level, rings }: { plan: Plan; level: string; rings: Vec2[][] }) {
  const shell = useContext(ShellContext)
  const survey = shell?.survey
  const terrain = shell?.terrain
  const depth = survey && terrain ? cutUnderPiers(plan, level, rings, survey.origin, terrain.grid) : 0
  if (depth < 0.02) return null
  const gap = Math.round(earthworksOf(plan).subfloor * 1000)
  return (
    <p className="notice small">
      The ground here is up to {depth.toFixed(2)} m too high to leave the {gap} mm gap under the floor, so it’s dug out under it. A slab on ground, or a
      higher floor, would need less cut.
    </p>
  )
}

/**
 * A floor's framing: whether its piers, bearers and joists show (in 3D, on the plan and as a print
 * part of their own), which way the bearers run, and, folded away, their sizes and spacings. On a
 * floor on piers it's all of it; on a framed floor, its joists over the walls below, and where part
 * of it has no floor under it, how that part is held up: on piers, or cantilevered. Nothing on a suspended slab.
 */
function FloorFramingFields({ plan, level }: { plan: Plan; level: string }) {
  const shell = useContext(ShellContext)
  const builds = levelBuildsAs(plan, level)
  const framedLevel = builds === 'framed'
  const fr = subfloorFraming(plan, level)
  // A suspended slab is concrete: no bearers or joists to show.
  if (builds === 'suspended' || !(framedLevel ? fr.joists.length : pierOutlines(plan, level).length)) return null
  const f = levelFraming(plan, level)
  const own = levelById(plan, level)?.framing ?? {}
  const set = (patch: Partial<FloorFraming>) => usePlan.getState().commit(p => updateLevel(p, level, { framing: { ...own, ...patch } }))
  const survey = shell?.survey
  const grid = shell?.terrain?.grid
  const tall = survey && grid ? tallPierWarning(tallestPier(fr, floorRL(plan, level), q => groundAtPlan(q, plan.placement, survey, grid))) : null
  const cantilever = cantileverWarning(fr)
  const mm = (label: string, key: 'bearerSpacing' | 'pierSpacing' | 'joistSpacing' | 'bearerWidth' | 'bearerDepth' | 'joistWidth' | 'joistDepth' | 'pierSize', min: number, max: number) => (
    <Num label={label} unit="mm" value={f[key]} min={min} max={max} onCommit={v => set({ [key]: v })} />
  )
  // A framed floor with no piers under it: its joists alone, on the walls below.
  const joistsOnly = framedLevel && !fr.piers.length
  const what = joistsOnly ? 'floor timbers (joists)' : 'posts and timbers (piers, bearers and joists)'
  return (
    <div className="floor-framing">
      {fr.open && (
        <>
          <Select
            label="Where there’s no floor below"
            value={f.open}
            options={[
              { id: 'piers', label: 'On piers' },
              { id: 'cantilever', label: 'Cantilevered' },
            ]}
            onChange={v => set({ open: v === 'cantilever' ? 'cantilever' : 'piers' })}
          />
          <p className="muted small">
            {fr.open.area.toFixed(1)} m² of this floor has no floor under it.{' '}
            {f.open === 'piers'
              ? 'There it sits on bearers on piers down to the ground; the walls below carry the rest.'
              : `There its joists run out past the walls below${fr.open.overhang > 0 ? `, up to ${fr.open.overhang.toFixed(2)} m` : ''}. A joist cantilevers along its length: turn them with Joists run.`}
          </p>
        </>
      )}
      {cantilever && <p className="small floor-type-warn">{cantilever}</p>}
      {tall && <p className="small floor-type-warn">{tall}</p>}
      <label className="check">
        <input type="checkbox" checked={f.show} onChange={e => set({ show: e.target.checked })} />
        Show the framing: {what}
      </label>
      <p className="muted small">
        {f.show
          ? `${framingSummary(fr)}. In 3D, on the plan${framedLevel ? '' : ' and as its own print part'}.`
          : `${framingSummary(fr)}, laid out under the floor. Tick to see them in 3D and on the plan${framedLevel ? '' : ', and to print them'}.`}
      </p>
      {joistsOnly && (f.show || f.open === 'cantilever') && (
        <Select
          label="Joists run"
          value={String(f.angle)}
          options={[
            { id: '0', label: 'Up the plan (y)' },
            { id: '90', label: 'Across the plan (x)' },
          ]}
          onChange={v => set({ angle: Number(v) })}
        />
      )}
      {!joistsOnly && f.show && (
        <Select
          label="Bearers run"
          value={String(f.angle)}
          options={[
            { id: '0', label: 'Across the plan (x)' },
            { id: '90', label: 'Up the plan (y)' },
          ]}
          onChange={v => set({ angle: Number(v) })}
        />
      )}
      {f.show && (
        <details className="framing-sizes">
          <summary>Sizes and spacings</summary>
          {!joistsOnly && mm('Bearer spacing', 'bearerSpacing', 0.3, 6)}
          {!joistsOnly && mm('Pier spacing', 'pierSpacing', 0.3, 6)}
          {mm('Joist spacing', 'joistSpacing', 0.15, 1.2)}
          {!joistsOnly && mm('Bearer width', 'bearerWidth', 0.03, 0.4)}
          {!joistsOnly && mm('Bearer depth', 'bearerDepth', 0.05, 0.6)}
          {mm('Joist width', 'joistWidth', 0.03, 0.2)}
          {mm('Joist depth', 'joistDepth', 0.05, 0.4)}
          {!joistsOnly && mm('Pier size', 'pierSize', 0.05, 0.6)}
          <p className="muted small">
            {joistsOnly ? 'The usual: 45 × 140 joists at 450 mm, with 20 mm flooring.' : null}
            {joistsOnly ? null : <>The usual: 90 × 140 bearers 1.8 m apart on 200 mm piers 1.8 m apart, and 45 × 140 joists at 450 mm. With 20 mm flooring that’s {Math.round(fr.depth * 1000)} mm from the floor to the top of the piers
            {Math.abs(fr.depth - FLOOR_STRUCTURE) > 0.0005 ? `; the earthworks still keep the gap under a ${Math.round(FLOOR_STRUCTURE * 1000)} mm floor` : ''}.</>}
          </p>
          <button type="button" className="link" onClick={() => usePlan.getState().commit(p => updateLevel(p, level, { framing: { show: true, ...(own.open ? { open: own.open } : {}) } }))}>
            Back to the usual sizes
          </button>
        </details>
      )}
    </div>
  )
}
