// The marks over the plan: handles on what is picked, setbacks, retaining walls' heights, and what each
// tool, check and overlay puts on top.

import { ChecksPlanLayer } from '../checks/ChecksPlanLayer'
import { DrawingFlags } from '../components/DrawingFlags'
import { DrivewayArrows } from '../components/DrivewayArrows'
import { RetainingMarks } from '../components/RetainingMarks'
import { SetbackLines } from '../components/SetbackLines'
import { SweptPathLayer } from '../components/SweptPathLayer'
import { DrainageLayer } from '../drainage/DrainageLayer'
import { dormerSides, useDormerPlace } from '../plan/dormers'
import { furnitureToPlan } from '../plan/furniture'
import { fromSite } from '../plan/model'
import { TURN_STEP } from '../plan/placement'
import { hasLowSide, hasRoofMarkers, roofSide } from '../plan/roof'
import type { PlanEnv } from './env'
import { FREE_KEY } from '../pointer/snapping'

export function MarkLayers({ env }: { env: PlanEnv }) {
  const { earth, group, level, movingEnd, newRetaining, onRetainingTab, plan, selection, survey, terrain, tool, viewOnly, wallChanged } = env.now
  const { roofs, selFurniture, selWall, setbacks, walls } = env.scene
  const { S, k, path, size } = env.screen
  const { houseTurnHandle, roofMarkers, turnHandle } = env.handles
  const { gapMarks } = env.symbols
  const { ghost } = env.aim
  const { brush, flow, ld, mn, sections, site, sk, strip, tm } = env.tools

  // The roof a dormer is being placed on, by a click on one of its sides.
  const dormerPlacing = useDormerPlace(s => s.roof)

  return (
    <>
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
    </>
  )
}
