// The plan from the ground up to the house's floor: the block, its contours, outdoor areas and rooms,
// the levels below, and the ground's tint. Drawn first, under the walls: everything here up to the grid is
// on one canvas under the plan's drawing when the plan is drawn on canvases (src/plancanvas), and where
// it stands otherwise. The parts of it a drag can move are layers of their own, known by their `lift`: a
// drag hides them here and draws them on the top sheet (Carried.tsx).

import { useMemo } from 'react'
import { finishedMarks } from '../components/FinishedContours'
import { WorksTint } from '../components/GroundOverlay'
import { StreetMark } from '../components/StreetMark'
import { NAME_LINE_PX, wrapWords } from '../components/declutter'
import { pointInPolygon, signedArea } from '../lib/geom'
import { onNaturalGround } from '../plan/floorTypes'
import { memberFootprint, pierFootprint } from '../plan/framing'
import { areaKind, fromSite, type Area } from '../plan/model'
import { FloorTint } from './FloorTint'
import type { PlanEnv } from './env'
import type { Mark } from '../plancanvas/picture'
import { PlanLayer } from '../plancanvas/PlanLayer'
import { AREA_NAME_CHARS, cornerAverage, nameLinesOf } from './names'
import { lazily } from '../shell/lazily'
import { ShadowPlanLayer } from '../sun/ShadowPlan'

// Best spot on the block (src/bestspot) brings its search with it: fetched when the Key is first
// opened or a search has a result to draw (src/shell/lazily.tsx).
const BestSpotLayer = lazily(() => import('../bestspot/BestSpotPlan').then(m => m.BestSpotLayer), null)

/** The ground's contours: the block's own, or the finished ground's in their place. */
export function Contours({ env }: { env: PlanEnv }) {
  const { planContourLines, underlay } = env.scene
  const { S, path, viewSig } = env.screen

  // Written out as path data, a third of a million letters of it: the same until the view or what they
  // are drawn from changes, so an edit or a pointer move doesn't write them out again.
  const marks = useMemo(
    (): Mark[] => [
      {
        t: 'group',
        lift: 'contours',
        marks: planContourLines
          ? [finishedMarks(planContourLines, S)]
          : [
              { t: 'path', cls: 'contour-minor', d: underlay.minor.map(s => path(s, false)).join('') },
              { t: 'path', cls: 'contour-major', d: underlay.major.map(s => path(s, false)).join('') },
              ...underlay.labels.map((l): Mark => {
                const [x, y] = S(l.p)
                return { t: 'text', felt: true, cls: 'contour-label', x, y, text: l.text }
              }),
            ],
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [planContourLines, underlay, viewSig],
  )
  return <PlanLayer sheet="ground" marks={marks} />
}

/** The ground's tint: the cut and fill itself, or where the ground is above or below the floor. `ids` tells the shapes it is cut to from another's on the page. */
export function GroundTint({ env, ids }: { env: PlanEnv; ids?: string }) {
  const { plan, survey } = env.now
  const { ground, works } = env.scene
  const { S } = env.screen
  return (
    <g data-lift="tint">
      {works && <WorksTint ids={ids} overlay={works} toScreen={p => S(fromSite(p, plan.placement, survey.origin))} />}
      {ground && !works && <FloorTint env={env} ids={ids} />}
    </g>
  )
}

/** The site layer: retaining walls drawn on other levels. */
export function SiteWalls({ env }: { env: PlanEnv }) {
  const { siteLayer } = env.scene
  const { path } = env.screen
  const marks = siteLayer.walls.map((w): Mark | null => {
    const p = siteLayer.polys.get(w.id)
    return p ? { t: 'path', key: w.id, felt: true, cls: 'wall retaining other-level', d: path(p), title: `Retaining wall on ${siteLayer.names.get(w.level)}: click to change it there` } : null
  })
  return <PlanLayer sheet="ground" marks={[{ t: 'group', cls: 'site-layer', lift: 'site', marks }]} />
}

/** Outdoor areas: on the ground, so the same whichever level is showing. */
export function Areas({ env, areas }: { env: PlanEnv; areas: Area[] }) {
  const { group, isSel, tool, viewOnly } = env.now
  const { faces } = env.scene
  const { S, path } = env.screen
  return areas.map(a => {
    const sel = isSel('area', a.id)
    const c = cornerAverage(a.pts)
    const [x, y] = S(c)
    // An area under the house (a slab, a deck under a room) leaves its name to the rooms, until it's selected.
    const name = wrapWords(a.name, AREA_NAME_CHARS)
    const underRoom = !sel && faces.some(f => f.area > 0 && pointInPolygon(c[0], c[1], f.pts))
    const handles = sel && !group && !viewOnly && tool === 'select' ? a.pts.map(S) : []
    const marks: Mark[] = [
      { t: 'path', felt: true, cls: `area kind-${areaKind(a)}${sel ? ' selected' : ''}`, d: path(a.pts) },
      ...(underRoom
        ? []
        : [
            {
              t: 'group',
              cls: 'area-label',
              marks: [
                { t: 'text', felt: true, cls: 'room-name', x, y: y - 7 - (name.length - 1) * NAME_LINE_PX, anchor: 'middle', text: nameLinesOf(name), leading: NAME_LINE_PX },
                { t: 'text', felt: true, cls: 'room-area', x, y: y + 9, anchor: 'middle', text: `${Math.abs(signedArea(a.pts)).toFixed(2)} m²` },
              ],
            } satisfies Mark,
          ]),
      ...handles.map((p): Mark => ({ t: 'circle', felt: true, cls: 'handle', cx: p[0], cy: p[1], r: 5 })),
    ]
    return <PlanLayer key={a.id} sheet="ground" marks={[{ t: 'group', lift: `area:${a.id}`, marks }]} />
  })
}

/** The floors of these rooms. */
export function RoomFills({ env, rooms }: { env: PlanEnv; rooms: PlanEnv['scene']['roomShapes'] }) {
  return rooms.map(({ room, shape }) =>
    shape ? <PlanLayer key={room.id} sheet="ground" marks={[{ t: 'path', felt: true, lift: `room:${room.id}`, cls: `room-fill${onNaturalGround(env.now.plan, room) ? ' piers' : ''}`, d: env.screen.path(shape.inner) }]} /> : null,
  )
}

/** What shows on the rooms' floors: the other levels, faint, this one's framing, and the holes stairs come up through. */
export function FloorParts({ env }: { env: PlanEnv }) {
  const { arrivingStairs, ghostLevels, ghostStairs, subfloor } = env.scene
  const { path } = env.screen
  const { stairMark } = env.symbols
  const marks: Mark[] = [
    // Other levels, faint, for lining up and snapping to: over the rooms' fill, or only what lies outside the house would show (journey-18)
    ...ghostLevels.map((g): Mark => ({ t: 'group', key: g.id, cls: 'level-ghost', paint: { opacity: g.opacity }, marks: g.polys.map(p => ({ t: 'path', cls: 'wall ghost', d: path(p) })) })),
    ...ghostStairs.map((g): Mark => ({ t: 'group', paint: { opacity: g.opacity }, marks: g.stairs.map(st => stairMark(st, true)) })),
    // A floor on piers' framing, when its level shows it: joists over bearers over piers, under everything else
    ...(subfloor
      ? [
          {
            t: 'group',
            cls: 'subfloor',
            unread: true,
            marks: [
              ...subfloor.piers.map((p): Mark => ({ t: 'path', cls: 'sub-pier', d: path(pierFootprint(p)) })),
              ...subfloor.bearers.map((m): Mark => ({ t: 'path', cls: 'sub-bearer', d: path(memberFootprint(m)) })),
              ...subfloor.joists.map((m): Mark => ({ t: 'path', cls: 'sub-joist', d: path([m.a, m.b], false) })),
            ],
          } satisfies Mark,
        ]
      : []),
    // Stairs coming up through this floor: the hole in it, over the rooms' fill
    { t: 'group', cls: 'arriving-stairs', marks: arrivingStairs.map(st => stairMark(st, false, false, true)) },
  ]
  return <PlanLayer sheet="ground" marks={[{ t: 'group', lift: 'floor', marks }]} />
}

/** `env`: with the ground's own screen (groundScreen, useViewport.ts). */
export function BlockLayers({ env }: { env: PlanEnv }) {
  const { askingStreet, earth, frame, plan, streetEdge, streetPicked, survey, terrain, touch, viewOnly } = env.now
  const { roomShapes, spotDrawn, underlay } = env.scene
  const { S, path } = env.screen
  const { streetLine } = env.symbols
  const { brush, habits, ld, site, sk } = env.tools

  return (
    <>
      {/* Site: the block's fill goes under a drawing or the aerial photo laid on it, so they show inside the block, where they are traced (site-05) */}
      <PlanLayer sheet="ground" marks={[{ t: 'path', cls: 'site-fill', d: path(underlay.boundary) }]} />
      {site.backdrop}
      <PlanLayer sheet="ground" marks={[{ t: 'path', cls: 'site-boundary', d: path(underlay.boundary) }]} />
      {/* The street side, once it's set: "Street" outside the side that faces it. */}
      {!askingStreet && streetEdge !== undefined && <StreetMark pts={underlay.boundary.map(S)} edge={streetEdge} />}
      {askingStreet &&
        frame &&
        // A phone answers the street question in View (PH-15), so the side picked shows there too.
        (!viewOnly || touch?.phone) &&
        streetPicked !== null &&
        streetPicked !== undefined && <PlanLayer sheet="ground" marks={[streetLine(streetPicked, true)]} />}
      <Contours env={env} />
      {site.under}
      {brush.under}
      {/* The house's shadows on 21 June, when the key's switch is on (src/sun) */}
      <ShadowPlanLayer plan={plan} survey={survey} terrain={terrain} earth={earth ?? null} toScreen={p => S(fromSite(p, plan.placement, survey.origin))} />
      {/* Best spot on the block: its heat map and the spot being shown (src/bestspot) */}
      {spotDrawn && <BestSpotLayer plan={plan} survey={survey} toScreen={p => S(fromSite(p, plan.placement, survey.origin))} />}
      <SiteWalls env={env} />
      <Areas env={env} areas={plan.areas} />
      <RoomFills env={env} rooms={roomShapes} />
      <FloorParts env={env} />
      <GroundTint env={env} />
      {habits.under}
      {/* Garden beds and paths, on the ground */}
      <g data-lift="land">{ld.under}</g>
      {/* Sketch lines: thin and dashed, under everything built */}
      <g data-lift="sketch">{sk.under}</g>
    </>
  )
}
