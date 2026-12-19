// Design › Ground › Cut and fill (was Cut & fill): every levelled thing with its own cut and fill and its
// edge choice (Slope, Walls, Walls where needed), the totals and whether they balance at the foot,
// the cut and fill slopes right under them, then a pointer to Balance (in Place, with the floor
// level), the boundary notice (only what the checks count), Under the floor, pools and tanks, and
// the grading brush and how it all works folded away underneath. On a phone the peek shows the numbers.
import { useMemo, useState, type ReactNode } from 'react'
import { Select } from '../components/fields'
import { useRetainingWalls } from '../components/planNumbers'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { DemFlag } from '../map/DemNotes'
import { useFoldFocus } from '../nav/foldFocus'
import { slabDish } from '../plan/levelGround'
import { earthworksOf, floorRL, type Earthworks, type Plan } from '../plan/model'
import { useHeld, useSettledPlan } from '../plan/settled'
import { usePlan } from '../plan/store'
import type { Earth } from '../plan/useEarthworks'
import { showToast } from '../safety/store'
import { askBalance } from './balanceAsk'
import { BrushSection } from './GradingPanel'
import { BoundaryNotice, GroundThings, HouseEarthNotice } from './GroundThings'
import { UnderFloorResult } from './UnderTheFloor'
import { PoolsAndTanks } from './PoolsAndTanks'
import { LandscapeList } from '../landscape/LandscapePanel'
import { BATTER_CHOICES, batterChoiceLabel, batterLabel, fillBatterChoices, fillTooSteep, useSuggestions } from './words'
import { BULKING, MOWABLE_BATTER, STEEPEST_FILL_BATTER } from '../plan/builderDefaults'
import { useBrush } from './store'
import { goGround } from '../shell/parts'
import { AddAllWalls } from './AddAllWalls'
import { impliedWalls } from './implied'

interface Props {
  plan: Plan
  survey: Survey
  terrain: Terrain
  earth: Earth | null
}

const setEarthworks = (patch: Partial<Earthworks>) => usePlan.getState().commit(p => ({ ...p, earthworks: { ...earthworksOf(p), ...patch } }))

export function CutFillPanel({ plan: live, survey, terrain, earth }: Props) {
  // The numbers are the earthworks on show's, from the plan those belong to: a change shows its
  // own once its earthworks arrive (src/plan/settled.ts), and until then the last plan's, marked as
  // updating. The fields and choices show the plan as it is.
  const plan = useSettledPlan(live)
  const updating = useHeld(s => !!s.plan)
  const walls = useRetainingWalls(plan, survey, terrain, earth)
  const suggestions = useSuggestions(plan, survey, earth)
  const implied = useMemo(() => impliedWalls(survey, earth), [survey, earth])
  const brushOn = useBrush(s => s.on)
  const has = !!earth && earth.platforms.length > 0
  return (
    <>
      {has ? (
        <>
          <GroundThings plan={plan} live={live} survey={survey} terrain={terrain} earth={earth} updating={updating} />
          {/* The slopes the edges are cut and filled at, just under the edge choices they go with. */}
          <SlopeFields plan={live} />
          <LandscapeList plan={plan} survey={survey} terrain={terrain} earth={earth} />
          <DishNote plan={plan} survey={survey} terrain={terrain} earth={earth} />
          <DemFlag what="these volumes" />
          {/* Balance moves the house's floor, so it lives with the floor level in Design › Ground › Place. */}
          <p className="muted small cf-balance-link">
            To balance the cut and fill, move the floor in{' '}
            <button className="link" onClick={askBalance}>
              Design › Ground › Place
            </button>
            .
          </p>
          <BoundaryNotice plan={plan} survey={survey} earth={earth} />
          <HouseEarthNotice plan={plan} survey={survey} earth={earth} />
        </>
      ) : (
        <>
          <p className="muted small explain">Draw walls on the lowest level, or a concrete slab, or paint ground with the grading brush below, to see cut and fill.</p>
          <LandscapeList plan={plan} survey={survey} terrain={terrain} earth={earth} inTotals={false} />
          <SlopeFields plan={live} />
        </>
      )}
      <UnderFloorResult plan={live} />
      <PoolsAndTanks plan={plan} earth={earth} />
      <Fold id="brush" title="Grading brush" open={brushOn || (live.grading?.areas.length ?? 0) > 0}>
        <BrushSection plan={live} earth={earth} />
      </Fold>
      {(suggestions.length > 0 || walls.length > 0) && (
        <p className="muted small">
          {suggestions.length > 0 && `${suggestions.length === 1 ? 'One retaining wall is' : `${suggestions.length} retaining walls are`} suggested, dashed on the plan. `}
          {walls.length > 0 && `${walls.length} retaining wall${walls.length > 1 ? 's hold' : ' holds'} back the batters. `}
          <button className="link" onClick={() => goGround('retaining')}>
            See them under Retaining walls
          </button>
        </p>
      )}
      <AddAllWalls list={[...suggestions, ...implied.filter(w => w.edge !== 'open')]} survey={survey} />
      <Fold id="how" title="How this works">
        <HowItWorks />
      </Fold>
    </>
  )
}

/**
 * A slab sunk in a dish (CE-04): the ground round it is higher on every side, so water has nowhere
 * to go but against the slab. Says so, and offers the floor that puts its pad at the lowest ground.
 */
function DishNote({ plan, survey, terrain, earth }: Props & { earth: Earth }) {
  const dish = useMemo(() => slabDish(plan, survey.origin, terrain.grid, earth.result.grid), [plan, survey.origin, terrain.grid, earth])
  if (!dish) return null
  const ffl = floorRL(plan)
  const by = dish.floor - ffl
  return (
    <div className="notice small cf-dish">
      <p>
        The slab sits in a dish: the ground round it is at least {Math.round(dish.rise * 1000)} mm above its pad on every side, so rain has nowhere to go but against the house.
        A builder sets a slab’s edge about 150 mm above the ground with the ground falling away from it.
      </p>
      {by > 0.005 && (
        <div className="row">
          <button
            className="secondary"
            onClick={() => {
              usePlan.getState().commit(p => ({ ...p, placement: { ...p.placement, ffl: p.placement.ffl + by } }))
              const after = usePlan.getState().plan
              showToast({
                text: `Floor raised ${Math.round(by * 1000)} mm, to RL ${dish.floor.toFixed(2)}, so the slab’s pad is at the lowest ground round it.`,
                undo: () => {
                  if (usePlan.getState().plan === after) usePlan.getState().undo()
                },
              })
            }}
          >
            Raise the floor to RL {dish.floor.toFixed(2)}
          </button>
        </div>
      )}
    </div>
  )
}

/** The cut and fill slopes, with what a batter is said once. Fill is offered no steeper than compacted fill stands. */
function SlopeFields({ plan }: { plan: Plan }) {
  const ew = earthworksOf(plan)
  // Slopes only: a vertical edge is each thing's edge choice, Walls, in the list above.
  const cut = BATTER_CHOICES.map(b => ({ id: b, label: batterChoiceLabel(b) }))
  const fill = fillBatterChoices(ew.fillBatter).map(b => ({ id: b, label: batterChoiceLabel(b, true) }))
  return (
    <div className="cf-slopes">
      <Select label="Cut slope" value={ew.cutBatter} options={cut} onChange={cutBatter => setEarthworks({ cutBatter })} />
      <Select label="Fill slope" value={ew.fillBatter} options={fill} onChange={fillBatter => setEarthworks({ fillBatter })} />
      {fillTooSteep(ew.fillBatter) && (
        <p className="notice small cf-steep-fill">
          Fill at {batterLabel(ew.fillBatter)} is steeper than compacted fill stands: the building rules allow 1 in {STEEPEST_FILL_BATTER} at most, steeper only on rock with an
          engineer’s design. Pick 1 in {STEEPEST_FILL_BATTER} or flatter, or a retaining wall.
        </p>
      )}
      <p className="muted small">
        A batter is the slope the levelled ground is trimmed back at to meet the natural ground: 1 in 2 is 2 m across for every 1 m up. Fill is offered no steeper than 1 in{' '}
        {STEEPEST_FILL_BATTER}; cut steeper than 1 in 2 suits only firm clay or rock. 1 in {MOWABLE_BATTER} or flatter can be mown. For a wall instead, set that
        thing’s edges to Walls in the list above.
      </p>
    </div>
  )
}

function HowItWorks() {
  return (
    <div className="cf-how">
      <p className="muted small explain">
        The ground is levelled under slab floors and concrete slabs, cut back under floors on piers to leave room underneath, and brought to a level where you paint it
        with the grading brush. Batters slope from there back to the natural ground. A pool or tank set in the ground is dug straight down to its floor; one above the
        ground stands on a level base of its own.
      </p>
      <p className="muted small">
        Volumes are in the ground; dug soil bulks up by about {Math.round((BULKING - 1) * 100)}% once it is loose, so the earth to take away is shown, and priced in Review › Costs, at
        its loose volume too, in truckloads of 10 m³. The topsoil is stripped off the ground the works disturb first (100 mm unless you set it), kept on site to spread back or carted away. Retaining walls stop the batters, so the ground behind them stays as it is,
        unless a wall is given a level for that side; then it’s levelled beside the wall and battered back.
      </p>
      <p className="muted small explain">On the plan and in the section, cut is orange with − marks and fill is blue with + marks, darker where it’s deeper, only where earth is moved.</p>
    </div>
  )
}

const folds = new Map<string, boolean>()

/** A folded section; it remembers being opened or closed for the visit. `open` opens it, and it stays open until folded by hand. */
function Fold({ id, title, open, children }: { id: string; title: string; open?: boolean; children: ReactNode }) {
  const [shown, setShown] = useState(() => folds.get(id) ?? false)
  // Opened for you (the brush picked up, say), it stays open after: Esc doesn't fold away the painted ground.
  if (open) folds.set(id, true)
  const isOpen = shown || !!open || folds.get(id) === true
  // A link or ⌘K result that names the fold opens it (FL-11, ../nav/menu.ts TAB_FOLDS).
  const ref = useFoldFocus(id, () => {
    folds.set(id, true)
    setShown(true)
  })
  return (
    <details
      ref={ref}
      className="cf-fold"
      open={isOpen}
      onToggle={e => {
        const now = (e.target as HTMLDetailsElement).open
        if (now !== isOpen) {
          folds.set(id, now)
          setShown(now)
        }
      }}
    >
      <summary>{title}</summary>
      {isOpen && children}
    </details>
  )
}
