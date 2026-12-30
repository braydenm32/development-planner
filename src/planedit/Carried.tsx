// What a drag moves, drawn on the top sheet as it goes: the plan under it is left as it was, with the
// things that move hidden in it once, and is drawn again when they are let go (usePlan's `moving`).
// A wall takes the walls, rooms and lengths it changes with it; the house goes as one picture, moved.

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { PHONE_LABELS_K, sortLabels, useLabelDeclutter } from '../components/declutter'
import { Areas, Contours, FloorParts, GroundTint, RoomFills, SiteWalls } from './BlockLayers'
import { HouseLayers } from './HouseLayers'
import { MarkLayers } from './MarkLayers'
import { WordLayers } from './WordLayers'
import { checkSheets } from '../plancanvas/sheet'
import type { PlanEnv } from './env'
import { carryTo } from './onScreen'
import { useGroundParts } from './usePlanScene'

/** The parts of the drawing under this one that are hidden while this one draws them: once hidden they stay so until the drag ends. */
const alsoLift = (lifted: Set<string>, keys: string[]) => {
  for (const key of keys) lifted.add(key)
  return lifted.size
}

/** `env`: the plan as it is drawn under this. `live`: the same with the plan as the drag has it. */
export function Carried({ env, live }: { env: PlanEnv; live: PlanEnv }) {
  const { plan, touch } = env.now
  const { dragKind } = env.hand
  const { k, path, svgRef } = env.screen
  const moving = live.now.plan
  const house = dragKind === 'move' || dragKind === 'houseTurn'
  const [lifted] = useState(() => new Set<string>())

  // Which parts of the drawing under this one the drag has changed so far.
  const roomPath = useCallback((r: PlanEnv['scene']['roomShapes'][number]) => (r.shape ? path(r.shape.inner) : ''), [path])
  const stood = useMemo(() => new Map(env.scene.roomShapes.map(r => [r.room.id, roomPath(r)])), [env, roomPath])
  const keys = ['house']
  const allRooms = [...stood.keys()].map(id => `room:${id}`)
  // The whole house brings all of it up at once, what may go with it on the block too.
  if (house) keys.push('site', 'floor', 'sketch', 'land', ...plan.areas.map(a => `area:${a.id}`), ...allRooms)
  else {
    const areas = moving.areas === plan.areas ? [] : moving.areas.filter(a => !plan.areas.includes(a)).map(a => `area:${a.id}`)
    // An area lies under the rooms, so they come up with it.
    if (areas.length) keys.push('floor', ...areas, ...allRooms)
    const rooms = moving.walls === plan.walls && moving.rooms === plan.rooms ? [] : live.scene.roomShapes.filter(r => stood.get(r.room.id) !== roomPath(r)).map(r => `room:${r.room.id}`)
    if (rooms.length) keys.push('floor', ...rooms)
    if (live.scene.subfloor) keys.push('floor')
    if (moving.sketch !== plan.sketch) keys.push('sketch')
  }
  if (!house && moving.landscape !== plan.landscape) keys.push('land')
  // The ground's tint is over the rooms and areas, and comes up with them; and the earthworks, when they have caught up with the drag.
  const dug = env.now.earth !== env.now.groundDrawn
  if (dug) keys.push('contours')
  if (dug || keys.length > 1) keys.push('tint')
  const many = alsoLift(lifted, keys)

  useLayoutEffect(() => {
    const under = svgRef.current
    if (!under) return
    for (const el of under.querySelectorAll('[data-lift]')) if (lifted.has(el.getAttribute('data-lift')!)) el.setAttribute('visibility', 'hidden')
    // What of it is on a canvas is taken off that (src/plancanvas/sheet.ts), and put back after.
    checkSheets()
    // Again when something more has moved, or the drawing under this one was itself drawn again.
  }, [svgRef, lifted, many, env])
  useLayoutEffect(() => {
    const under = svgRef.current
    return () => {
      under?.querySelectorAll('[data-lift][visibility]').forEach(el => el.removeAttribute('visibility'))
      checkSheets()
    }
  }, [svgRef])

  // The labels are sorted out as the drag starts, as they were in the drawing under this, and each time it rests.
  const ref = useRef<SVGGElement>(null)
  useLabelDeclutter(ref, !!touch?.phone && k < PHONE_LABELS_K, true)
  useLayoutEffect(() => sortLabels(ref.current), [])

  // What of the ground to draw: as in the drawing under this until the earthworks are worked out again. The tint against the
  // floor keeps to the house, so it goes with it.
  const groundParts = useGroundParts(env.now, dug ? env.now.earth : null, env.scene)
  const groundEnv = useMemo(() => (dug ? { ...env, scene: { ...env.scene, ...groundParts } } : env), [env, dug, groundParts])
  const contours = useMemo(() => <Contours env={groundEnv} />, [groundEnv])
  const tint = useMemo(() => <GroundTint env={groundEnv} ids="-carried" />, [groundEnv])
  const tintGoes = house && !groundEnv.scene.works

  const carried = house ? carryTo(env.screen, live.screen) : undefined
  // The house's own drawing, the same all through the drag: only where it is changes.
  const asDrawn = useMemo(
    () =>
      house && (
        <>
          <RoomFills env={env} rooms={env.scene.roomShapes} />
          <FloorParts env={env} />
          {env.tools.sk.under}
        </>
      ),
    [env, house],
  )
  const walls = useMemo(() => house && <HouseLayers env={env} />, [env, house])
  const words = useMemo(() => dragKind === 'move' && <WordLayers env={env} />, [env, dragKind])

  return (
    <g ref={ref} className="carried">
      {lifted.has('contours') && contours}
      {house && (
        <g transform={carried}>
          <SiteWalls env={env} />
        </g>
      )}
      <Areas env={live} areas={moving.areas.filter(a => lifted.has(`area:${a.id}`))} />
      {house ? (
        <g transform={carried}>{asDrawn}</g>
      ) : (
        <>
          <RoomFills env={live} rooms={live.scene.roomShapes.filter(r => lifted.has(`room:${r.room.id}`))} />
          {lifted.has('floor') && <FloorParts env={live} />}
        </>
      )}
      {lifted.has('tint') && (tintGoes ? <GroundTint env={live} ids="-carried" /> : tint)}
      {lifted.has('land') && live.tools.ld.under}
      {!house && lifted.has('sketch') && live.tools.sk.under}
      {house ? (
        <g transform={carried}>
          {walls}
          {words}
        </g>
      ) : (
        <HouseLayers env={live} />
      )}
      {!words && <WordLayers env={live} />}
      <MarkLayers env={live} carried={carried} />
    </g>
  )
}
