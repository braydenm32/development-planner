// Design › Ground › Place (the floor, the ground under each level, moving and turning the house), Cut &
// fill (with the grading brush) and Driveway, from the plan's position and cut and fill sections.

import { useState } from 'react'
import { BoundaryDistances, DrivewayGrade } from '../../components/PlanSections'
import { FloorLevel, GroundUnderHouse, LevelsOnGround, PlaceHouse } from '../../components/PlaceSections'
import { EarthworksSummary } from '../../grading/EarthworksSummary'
import { StarterSheet } from '../../starters/StarterCards'
import { navigate, useRouter } from '../../nav/router'
import { tabRoute } from '../../nav/route'
import { DriveFromSlab } from '../../components/DriveFromSlab'
import { useSweptPaths } from '../../components/useSweptPaths'
import { DrivewayCrossing } from '../../components/DrivewayCrossing'
import { useDriveCrossing } from '../../components/useDriveCrossing'
import { DrivewayLevels } from '../../components/DrivewayLevels'
import { DrivewaySwept } from '../../components/DrivewaySwept'
import { CutFillPanel } from '../../grading/CutFillPanel'
import { DriveVolumes } from '../../grading/GroundThings'
import { usePlacementInfo } from '../../components/planNumbers'
import { areaKind, type Area } from '../../plan/model'
import { useHeldPlan } from '../../plan/settled'
import { usePlan } from '../../plan/store'
import { Caveat } from '../../legal/CaveatNote'
import { DemFlag } from '../../map/DemNotes'
import { selectOnPlan, useLoaded, type Loaded } from '../useSite'
import { pickEarthworksTool } from '../toolHome'
import { Waiting } from './Waiting'
import { BestSpot } from '../../bestspot/BestSpotSection'

export function PlaceTab() {
  const d = useLoaded()
  return d ? <Place d={d} /> : <Waiting />
}

function Place({ d }: { d: Loaded }) {
  const info = usePlacementInfo(d.plan, d.survey, d.terrain)
  return (
    <>
      {!info && <NoHouseYet what="levels, ground and boundary distances" />}
      {/* Two jobs under two small headings (GROUND-9): how high, with the floor level box first as the strip's chip expects, and what each level meets; then where it sits. */}
      <h3 className="place-group top">How high</h3>
      <FloorLevel d={d} info={info} />
      <DemFlag what="these levels" />
      <LevelsOnGround plan={d.plan} survey={d.survey} terrain={d.terrain} />
      {info && <GroundUnderHouse plan={d.plan} survey={d.survey} terrain={d.terrain} info={info} />}
      {/* Moving it, then the distances that place it exactly, beside Move; Best spot last, its explanation and results folded. */}
      <PlaceHouse plan={d.plan} survey={d.survey} info={info}>
        {info && <BoundaryDistances plan={d.plan} survey={d.survey} info={info} />}
      </PlaceHouse>
      <BestSpot plan={d.plan} survey={d.survey} terrain={d.terrain} hasHouse={!!info} />
    </>
  )
}

/** Before there's a house: what to do first, with the two ways to start one (FL-19). */
export function NoHouseYet({ what }: { what: string }) {
  const [starters, setStarters] = useState(false)
  return (
    <div className="ew-empty">
      <p className="small">No house yet. Draw its walls in Design, or start from a house, and its {what} show here.</p>
      <div className="row">
        <button className="secondary" onClick={() => navigate({ ...tabRoute(useRouter.getState().route, 'design', 'plan'), view: 'plan' })}>
          Draw walls in Design › Plan
        </button>
        <button className="secondary" onClick={() => setStarters(true)}>
          Start from a house
        </button>
      </div>
      {starters && <StarterSheet onClose={() => setStarters(false)} />}
    </div>
  )
}

export function CutFillTab() {
  const d = useLoaded()
  return d ? <CutFill d={d} /> : <Waiting />
}

function CutFill({ d }: { d: Loaded }) {
  const info = usePlacementInfo(d.plan, d.survey, d.terrain)
  return (
    <>
      {!info && <NoHouseYet what="cut and fill" />}
      <EarthworksSummary d={d} />
      <CutFillPanel plan={d.plan} survey={d.survey} terrain={d.terrain} earth={d.earth} />
      <Caveat />
    </>
  )
}

/** One driveway's panels: its crossing is worked out once, here, so the headline and the checks under it give one answer. */
function DriveCard({ d, area: a, on }: { d: Loaded; area: Area; on: boolean }) {
  // Its figures are the earthworks' plan's: for the moment new earthworks take, the drive as it was.
  const calm = useHeldPlan(d.plan)
  const was = calm.areas.find(x => x.id === a.id)
  const at = was ? { plan: calm, area: was } : { plan: d.plan, area: a }
  const crossing = useDriveCrossing({ ...at, survey: d.survey, terrain: d.terrain, earth: d.earth })
  // The car driven along it, once too: its section and the one line for the driveway checks both say how it goes.
  const swept = useSweptPaths(d.plan, d.survey, d.earth).find(p => p.site.id === a.id) ?? null
  return (
    <div className={`drive${on ? ' on' : ''}`}>
      <h3>
        <button className="link" onClick={() => selectOnPlan(usePlan.getState().activeLevel, { type: 'area', id: a.id })}>
          {a.name}
        </button>
      </h3>
      <DrivewayLevels plan={d.plan} area={a} survey={d.survey} terrain={d.terrain} earth={d.earth} crossing={crossing} figures={at} />
      <DriveVolumes plan={d.plan} earth={d.earth} areaId={a.id} />
      <DrivewayCrossing plan={d.plan} area={a} survey={d.survey} terrain={d.terrain} earth={d.earth} crossing={crossing} swept={swept} />
      <DrivewaySwept plan={d.plan} area={a} swept={swept} />
      <DrivewayGrade {...at} survey={d.survey} terrain={d.terrain} earth={d.earth} crossing={crossing} />
    </div>
  )
}

export function DrivewayTab() {
  const d = useLoaded()
  const selection = usePlan(s => s.selection)
  if (!d) return <Waiting />
  const drives = d.plan.areas.filter(a => areaKind(a) === 'driveway')
  const draw = () => pickEarthworksTool('driveway')
  return drives.length ? (
    <>
      <DemFlag what="these levels and grades" />
      {drives.map(a => (
        <DriveCard key={a.id} d={d} area={a} on={selection?.type === 'area' && selection.id === a.id} />
      ))}
      <div className="row">
        <button className="secondary" onClick={draw}>
          Draw another driveway
        </button>
      </div>
    </>
  ) : (
    <>
      <p className="muted">No driveway yet. Draw one with Driveway, in the tools beside the plan (A), and its grade, its footpath crossing and whether a car gets in show here.</p>
      <DriveFromSlab plan={d.plan} survey={d.survey} />
      <div className="row">
        <button className="secondary" onClick={draw}>
          Draw a driveway
        </button>
      </div>
    </>
  )
}
