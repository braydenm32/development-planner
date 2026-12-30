// Design › Ground › Place: the house's floor level, the same number Design › Levels shows (with Pick a contour, Floor at
// mid-ground and Balance beside it, and what that floor digs and fills right under it), a line for
// each level, the ground under the house in dig and build-up words, then where the house sits
// (move it, turn it, centre it, square it to the block) and its distance to each boundary.

import { useMemo, useState, type ReactNode } from 'react'
import { forTouch } from '../phone/words'
import { cancelContourPick, startContourPick, useFlow } from '../flow/store'
import { BalanceBlock } from '../grading/BalanceBlock'
import { FloorFind } from '../grading/FloorFind'
import { FloorResult } from '../grading/EarthworksSummary'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { navigate, useRouter } from '../nav/router'
import { tabRoute } from '../nav/route'
import { digWords, farFromGround, floorFromHeight, floorReference, setHouseFloor, WALL_LIKELY } from '../plan/floorLevel'
import type { PlacementInfo } from '../plan/keyNumbers'
import { groundedLevels, levelFloorWords } from '../plan/levelMenu'
import { levelGrounds } from '../plan/levelGround'
import { floorRL, sortedLevels, type Plan } from '../plan/model'
import { usePlan } from '../plan/store'
import { useProjectsState } from '../projects/session'
import { showToast } from '../safety/store'
import { aboveStreet, levelWords, SKETCH_DATUM } from '../start/sketch'
import { pickTool, type Loaded } from '../shell/useSite'
import { Num } from './fields'
import { FragmentRow } from './PlanSections'
import { centreOnBlock, clockwiseOf, rotationFromClockwise, squareToBoundary, turnHouse } from './placeActions'
import { goGround } from '../shell/parts'

const setFfl = (rl: number) => usePlan.getState().commit(p => setHouseFloor(p, rl))

/** The floor is put at the mid-ground to the 50 mm, as the button says. */
const midGround = (info: PlacementInfo) => Math.round(info.centreRL * 20) / 20

/** A sketch block: its RLs hang off a made-up RL 100 at the street, so levels are said against the street (NU-11). */
const useSketchBlock = () => useProjectsState(s => !!s.opened?.survey?.sketch)

/**
 * The house's floor level: the lowest floor's RL, with every other level moving with it. A value
 * far from the ground under the house is asked about before it's used (TI-10).
 */
export function FloorLevel({ d, info }: { d: Loaded; info: PlacementInfo | null }) {
  const plan = d.plan
  const lowest = sortedLevels(plan)[0]
  const picking = useFlow(s => s.picking)
  const sketch = useSketchBlock()
  const split = plan.levels.length > 1
  const rl = floorRL(plan)
  // A typed floor far from the ground: held until it's confirmed or dropped.
  const [ask, setAsk] = useState<{ rl: number; far: string } | null>(null)
  const typed = (v: number) => {
    const far = farFromGround(v, info)
    if (far) setAsk({ rl: v, far })
    else {
      setAsk(null)
      setFfl(v)
    }
  }
  const name = split ? `${lowest?.name ?? 'Lowest'} floor level (FFL)` : 'Ground floor level (FFL)'
  const ref = floorReference(sketch, info ? info.centreRL : null, SKETCH_DATUM)
  const mid = info ? midGround(info) : null
  const toMid = () => {
    if (mid === null) return
    if (Math.abs(mid - rl) < 0.0005) {
      showToast({ text: `Already there: the floor is at the ground in the middle of the house, ${levelWords(mid, sketch)}.` })
      return
    }
    setFfl(mid)
  }
  return (
    <div className="place-floor">
      <Num label={sketch ? `${name}, ${aboveStreet(rl)}` : name} unit="RL" value={rl} onCommit={typed} />
      {/* Or as a height: above the street on a sketch block, above the ground under the house on a survey (NU-11). */}
      {ref && <Num label={ref.label} unit="m" value={rl - ref.base} onCommit={h => typed(floorFromHeight(ref.base, h))} />}
      {sketch && <p className="muted small explain">The RL is from an assumed RL 100.00 at the street, until a survey gives real levels.</p>}
      {ask && (
        <div className="notice place-ask" role="alert">
          <p className="small">
            RL {ask.rl.toFixed(2)} puts the floor {ask.far}. Was that meant? A slip like 4.5 for 45 digs or fills a great deal.
          </p>
          <div className="row">
            <button
              className="secondary"
              onClick={() => {
                setFfl(ask.rl)
                setAsk(null)
              }}
            >
              Use RL {ask.rl.toFixed(2)}
            </button>
            <button className="primary" onClick={() => setAsk(null)} autoFocus>
              Keep RL {rl.toFixed(2)}
            </button>
          </div>
        </div>
      )}
      <div className="row">
        {picking ? (
          <button className="secondary on" aria-pressed onClick={cancelContourPick}>
            Picking a height line… (Esc stops)
          </button>
        ) : (
          <button className="secondary" onClick={() => startContourPick(lowest?.id)} title={forTouch('Click a contour on the plan to put this floor at its level')}>
            Pick a height line (contour)
          </button>
        )}
        {info && mid !== null && (
          <button className="secondary" onClick={toMid} title={`Put the floor at the natural ground in the middle of the house, ${levelWords(mid, sketch)}`}>
            Floor at mid-ground <span className="muted">{sketch ? aboveStreet(mid) : mid.toFixed(2)}</span>
          </button>
        )}
      </div>
      <FloorResult d={d} />
      <FloorFind plan={plan} survey={d.survey} terrain={d.terrain} earth={d.earth} />
      <BalanceBlock plan={plan} survey={d.survey} terrain={d.terrain} earth={d.earth} />
      <p className="muted small place-same">
        {split && 'Every level moves with it, keeping its height above this one. '}This is the same number as the floor level in{' '}
        <button className="link" onClick={() => navigate(tabRoute(useRouter.getState().route, 'design', 'floors'))}>
          Design › Levels
        </button>
        .{!sketch && ' RL (reduced level) is a height in metres on the survey’s own scale.'}
      </p>
    </div>
  )
}

/** A line for each level, read only: its floor, how it's built, the step up from the level below, and the ground under it. */
export function LevelsOnGround({ plan, survey, terrain }: { plan: Plan; survey: Survey; terrain: Terrain }) {
  const rows = useMemo(() => levelGrounds(plan, survey.origin, terrain.grid), [plan, survey, terrain])
  const grounded = useMemo(() => groundedLevels(plan, survey, terrain.grid), [plan, survey, terrain])
  const sketch = useSketchBlock()
  if (!rows.length) return null
  const at = (v: number) => levelWords(v, sketch)
  return (
    <section className="place-levels" aria-label="Each level">
      <h3>{rows.length > 1 ? 'Each level' : 'The level'}</h3>
      <ul>
        {[...rows].reverse().map(r => {
          const i = rows.indexOf(r)
          const below = i > 0 ? rows[i - 1] : null
          const step = below ? Math.round((r.floor - below.floor) * 1000) : null
          return (
            <li key={r.id}>
              <b>{r.name}</b>
              <span>
                {' '}
                · floor {at(r.floor)} · {levelFloorWords(plan, r.id, grounded.has(r.id))}
                {below && step !== null && ` · ${Math.abs(step)} mm ${step >= 0 ? 'up from' : 'down from'} ${below.name}`}
                {r.ground ? ` · ground under it ${sketch ? `${aboveStreet(r.ground.min)} to ${aboveStreet(r.ground.max)}` : `RL ${r.ground.min.toFixed(2)}–${r.ground.max.toFixed(2)}`}` : ' · no walls yet'}
              </span>
            </li>
          )
        })}
      </ul>
      <p className="muted small">
        How each floor is built and its step from the level below are set in{' '}
        <button className="link" onClick={() => navigate(tabRoute(useRouter.getState().route, 'design', 'floors'))}>
          Design › Levels
        </button>
        .
      </p>
    </section>
  )
}

/** The ground under the house, and how much the floor digs into it and stands above it. */
export function GroundUnderHouse({ plan, survey, terrain, info }: { plan: Plan; survey: Survey; terrain: Terrain; info: PlacementInfo }) {
  const ffl = floorRL(plan)
  const sketch = useSketchBlock()
  const split = plan.levels.length > 1
  // On a split level the lowest floor digs only into the ground under it, the range Each level gives for it: the
  // higher ground is under a level with its own higher floor.
  const under = useMemo(() => (split ? levelGrounds(plan, survey.origin, terrain.grid)[0]?.ground : null), [split, plan, survey, terrain])
  const w = digWords(ffl, under ? { minRL: under.min, maxRL: under.max } : info)
  return (
    <>
      <dl className="stats">
        <FragmentRow
          label={split ? 'Ground under the house (all levels)' : 'Ground under the house'}
          value={sketch ? `${aboveStreet(info.minRL)} to ${aboveStreet(info.maxRL)}` : `RL ${info.minRL.toFixed(2)} to ${info.maxRL.toFixed(2)}`}
        />
        <FragmentRow label={split ? 'Dig for the lowest floor' : 'Dig for the floor'} value={w.dig} />
        <FragmentRow label={split ? 'Build up or support the lowest floor' : 'Build up or support the floor'} value={w.build} />
      </dl>
      {w.wallLikely && (
        <p className="muted small">
          Over {WALL_LIKELY} m, a retaining wall is likely.{' '}
          <button className="link" onClick={() => goGround('levelling')}>
            See the cut and fill
          </button>
        </p>
      )}
    </>
  )
}

/** Move it (the Move tool), turn it, centre it, square it to the block. Before there's a house, a way to start one (FL-19). */
export function PlaceHouse({ plan, survey, info, children }: { plan: Plan; survey: Survey; info: PlacementInfo | null; children?: ReactNode }) {
  const moving = usePlan(s => s.tool) === 'move'
  const none = !info
  return (
    <section className="place-house" aria-label="Where the house sits">
      <h3 className="place-group">Where it sits</h3>
      <div className="row">
        <button className={`secondary${moving ? ' on' : ''}`} aria-pressed={moving} disabled={none && !moving} onClick={() => pickTool(moving ? 'select' : 'move')}>
          {moving ? 'Done moving' : 'Move the house'} <kbd>M</kbd>
        </button>
        <button className="secondary" onClick={() => centreOnBlock(plan, survey)} disabled={none}>
          Centre on block
        </button>
        <button className="secondary" onClick={() => squareToBoundary(info, survey)} disabled={none}>
          Square to boundary
        </button>
      </div>
      {moving && <p className="muted small explain">Drag the house on the plan. Its distance to each side shows as it moves. Hold Shift to keep it straight, Esc to put it back.</p>}
      <Num label="Turned clockwise" unit="°" value={clockwiseOf(plan.placement.rotation)} onCommit={cw => turnHouse(rotationFromClockwise(cw), survey)} />
      {/* Distance to boundary, which places the house exactly, right under Move (GROUND-9). */}
      {children}
    </section>
  )
}
