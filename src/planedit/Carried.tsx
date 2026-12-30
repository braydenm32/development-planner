// What a drag moves, drawn on the top sheet as it goes: the plan under it is left as it was, with the
// things that move hidden in it once, and is drawn again when they are let go (usePlan's `moving`).
// A wall takes the walls, rooms and lengths it changes with it; the house goes as one picture, moved.
//
// With the plan on canvases (src/plancanvas) only the words and marks are drawn on the top sheet: the
// layers here put themselves on the canvases, each in its order among what stays, and those are painted
// at each step. The ground's tint then lies over the rooms wherever they are, and stays as it is unless
// it changes. Drawn on the top sheet as SVG it was most of what the first step of a drag took on a Mac.

import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { PHONE_LABELS_K, sortLabels, useLabelDeclutter } from '../components/declutter'
import { Areas, Contours, FloorParts, GroundTint, RoomFills, SiteWalls } from './BlockLayers'
import { HouseLayers } from './HouseLayers'
import { MarkLayers } from './MarkLayers'
import { WordLayers } from './WordLayers'
import { checkSheets } from '../plancanvas/sheet'
import { Along, Moved, useOnCanvas } from '../plancanvas/switch'
import type { PlanEnv } from './env'
import { onPaper } from './onPaper'
import { carryTo } from './onScreen'
import { useGroundParts } from './usePlanScene'

/** The parts of the drawing under this one that are hidden while this one draws them: once hidden they stay so until the drag ends. */
const alsoLift = (lifted: Set<string>, keys: string[]) => {
  for (const key of keys) lifted.add(key)
  return lifted.size
}

/** What is drawn once, all through the drag, and only moved or turned. */
function Carry({ by, children }: { by: string | undefined; children: ReactNode }) {
  return (
    <g transform={by}>
      <Moved.Provider value={by}>{children}</Moved.Provider>
    </g>
  )
}

/** `env`: the plan as it is drawn under this. `live`: the same with the plan as the drag has it. */
export function Carried({ env, live }: { env: PlanEnv; live: PlanEnv }) {
  const { plan, touch } = env.now
  const { dragKind } = env.hand
  const { k, path, svgRef } = env.screen
  const moving = live.now.plan
  const house = dragKind === 'move' || dragKind === 'houseTurn'
  // What lies under the words is written on the paper (paper.ts): on a canvas, both as it stands and as the drag has it.
  const onCanvas = useOnCanvas()
  const under = useMemo(() => onPaper(env), [env])
  const over = useMemo(() => onPaper(live), [live])
  const [lifted] = useState(() => new Set<string>())

  // What of the ground to draw: as in the drawing under this until the earthworks have caught up with the drag.
  const dug = env.now.earth !== env.now.groundDrawn
  const groundParts = useGroundParts(env.now, dug ? env.now.earth : null, env.scene)
  const groundEnv = useMemo(() => (dug ? { ...under, scene: { ...under.scene, ...groundParts } } : under), [under, dug, groundParts])
  // The tint against the floor keeps to the house, so it goes with it; the cut and fill's stays.
  const tintGoes = house && !groundEnv.scene.works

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
  if (dug) keys.push('contours')
  // The ground's tint is over the rooms and areas, and comes up with them to the top sheet. On canvases it is over them
  // already, and comes up only to be drawn otherwise.
  if (dug || (onCanvas ? tintGoes : keys.length > 1)) keys.push('tint')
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

  const contours = useMemo(() => <Contours env={groundEnv} />, [groundEnv])
  const tint = useMemo(() => <GroundTint env={groundEnv} ids="-carried" />, [groundEnv])

  const carried = house ? carryTo(env.screen, live.screen) : undefined
  const carriedUnder = house ? carryTo(under.screen, over.screen) : undefined
  // The house's own drawing, the same all through the drag: only where it is changes.
  const asDrawn = useMemo(
    () =>
      house && (
        <>
          <RoomFills env={under} rooms={under.scene.roomShapes} />
          <FloorParts env={under} />
          {under.tools.sk.under}
        </>
      ),
    [under, house],
  )
  const walls = useMemo(() => house && <HouseLayers env={under} />, [under, house])
  const words = useMemo(() => dragKind === 'move' && <WordLayers env={env} />, [env, dragKind])

  return (
    <g ref={ref} className="carried">
      <Along.Provider value={under.screen.along}>
        {lifted.has('contours') && contours}
        {house && (
          <Carry by={carriedUnder}>
            <SiteWalls env={under} />
          </Carry>
        )}
        <Areas env={over} areas={moving.areas.filter(a => lifted.has(`area:${a.id}`))} />
        {house ? (
          <Carry by={carriedUnder}>{asDrawn}</Carry>
        ) : (
          <>
            <RoomFills env={over} rooms={over.scene.roomShapes.filter(r => lifted.has(`room:${r.room.id}`))} />
            {lifted.has('floor') && <FloorParts env={over} />}
          </>
        )}
        {lifted.has('tint') && (tintGoes ? <GroundTint env={over} ids="-carried" /> : tint)}
        {lifted.has('land') && live.tools.ld.under}
        {!house && lifted.has('sketch') && live.tools.sk.under}
        {house ? <Carry by={carriedUnder}>{walls}</Carry> : <HouseLayers env={over} />}
      </Along.Provider>
      {words ? <g transform={carried}>{words}</g> : <WordLayers env={live} />}
      <MarkLayers env={live} carried={carried} />
    </g>
  )
}
