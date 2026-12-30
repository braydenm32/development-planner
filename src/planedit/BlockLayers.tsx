// The plan from the ground up to the house's floor: the block, its contours, outdoor areas and rooms,
// the levels below, and the ground's tint. Drawn first, under the walls.

import { useMemo } from 'react'
import { FinishedContourLayer } from '../components/FinishedContours'
import { WorksTint } from '../components/GroundOverlay'
import { StreetMark } from '../components/StreetMark'
import { NAME_LINE_PX, wrapWords } from '../components/declutter'
import { pointInPolygon, signedArea } from '../lib/geom'
import { onNaturalGround } from '../plan/floorTypes'
import { memberFootprint, pierFootprint } from '../plan/framing'
import { areaKind, fromSite } from '../plan/model'
import { FloorTint } from './FloorTint'
import type { PlanEnv } from './env'
import { AREA_NAME_CHARS, cornerAverage, nameSpans } from './names'
import { lazily } from '../shell/lazily'
import { ShadowPlanLayer } from '../sun/ShadowPlan'

// Best spot on the block (src/bestspot) brings its search with it: fetched when the Key is first
// opened or a search has a result to draw (src/shell/lazily.tsx).
const BestSpotLayer = lazily(() => import('../bestspot/BestSpotPlan').then(m => m.BestSpotLayer), null)

export function BlockLayers({ env }: { env: PlanEnv }) {
  const { askingStreet, earth, frame, group, isSel, plan, streetEdge, streetPicked, survey, terrain, tool, touch, viewOnly } = env.now
  const { arrivingStairs, faces, ghostLevels, ghostStairs, ground, planContourLines, roomShapes, siteLayer, spotDrawn, subfloor, underlay, works } = env.scene
  const { S, path, viewSig } = env.screen
  const { stairSymbol, streetLine } = env.symbols
  const { brush, habits, ld, site, sk } = env.tools

  // The survey's contours as path data: the same until the view or what they
  // are drawn from changes, so a drag or a pointer move doesn't write them out again.
  const contourPaths = useMemo(
    () => ({ minor: underlay.minor.map(s => path(s, false)).join(''), major: underlay.major.map(s => path(s, false)).join('') }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [underlay, viewSig],
  )

  return (
    <>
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
      {ground && !works && <FloorTint env={env} />}
      {habits.under}
      {/* Garden beds and paths, on the ground */}
      {ld.under}
      {/* Sketch lines: thin and dashed, under everything built */}
      {sk.under}
    </>
  )
}
