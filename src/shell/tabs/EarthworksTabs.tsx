// Earthworks › Place (the floor, the ground under each level, moving and turning the house), Cut &
// fill (with the grading brush) and Driveway, from the plan's position and cut and fill sections.

import { useState } from 'react'
import { BoundaryDistances, DrivewayGrade } from '../../components/PlanSections'
import { FloorLevel, GroundUnderHouse, LevelsOnGround, PlaceHouse } from '../../components/PlaceSections'
import { EarthworksSummary } from '../../grading/EarthworksSummary'
import { StarterSheet } from '../../starters/StarterCards'
import { navigate, useRouter } from '../../nav/router'
import { tabRoute } from '../../nav/route'
import { DriveFromSlab } from '../../components/DriveFromSlab'
import { DrivewayCrossing } from '../../components/DrivewayCrossing'
import { DrivewayLevels } from '../../components/DrivewayLevels'
import { CutFillPanel } from '../../grading/CutFillPanel'
import { RetainEdges } from '../../components/RetainEdges'
import { usePlacementInfo } from '../../components/planNumbers'
import { areaKind } from '../../plan/model'
import { usePlan } from '../../plan/store'
import { Caveat } from '../../legal/CaveatNote'
import { DemFlag } from '../../map/DemNotes'
import { pickTool, selectOnPlan, useLoaded, type Loaded } from '../useSite'
import { Waiting } from './Waiting'

export function PlaceTab() {
  const d = useLoaded()
  return d ? <Place d={d} /> : <Waiting />
}

function Place({ d }: { d: Loaded }) {
  const info = usePlacementInfo(d.plan, d.survey, d.terrain)
  return (
    <>
      {!info && <NoHouseYet what="levels, ground and boundary distances" />}
      <FloorLevel d={d} info={info} />
      <DemFlag what="these levels" />
      <LevelsOnGround plan={d.plan} survey={d.survey} terrain={d.terrain} />
      {info && <GroundUnderHouse plan={d.plan} info={info} />}
      <PlaceHouse plan={d.plan} survey={d.survey} info={info} />
      {info && <BoundaryDistances plan={d.plan} survey={d.survey} info={info} />}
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
      <RetainEdges plan={d.plan} what="house" />
      <Caveat />
    </>
  )
}

export function DrivewayTab() {
  const d = useLoaded()
  const selection = usePlan(s => s.selection)
  if (!d) return <Waiting />
  const drives = d.plan.areas.filter(a => areaKind(a) === 'driveway')
  const draw = () => {
    usePlan.getState().setAreaDefault('driveway')
    pickTool('area')
  }
  return drives.length ? (
    <>
      <DemFlag what="these levels and grades" />
      {drives.map(a => {
        const on = selection?.type === 'area' && selection.id === a.id
        return (
          <div key={a.id} className={`drive${on ? ' on' : ''}`}>
            <h3>
              <button className="link" onClick={() => selectOnPlan(a.level, { type: 'area', id: a.id })}>
                {a.name}
              </button>
            </h3>
            <DrivewayLevels plan={d.plan} area={a} survey={d.survey} terrain={d.terrain} earth={d.earth} />
            <DrivewayCrossing plan={d.plan} area={a} survey={d.survey} terrain={d.terrain} earth={d.earth} />
            <DrivewayGrade plan={d.plan} area={a} survey={d.survey} terrain={d.terrain} earth={d.earth} />
          </div>
        )
      })}
      <div className="row">
        <button className="secondary" onClick={draw}>
          Draw another driveway
        </button>
      </div>
    </>
  ) : (
    <>
      <p className="muted">No driveway yet. Draw one with the Outdoor area tool, type Driveway, and its grade, its footpath crossing and whether a car gets in show here.</p>
      <DriveFromSlab plan={d.plan} survey={d.survey} />
      <div className="row">
        <button className="secondary" onClick={draw}>
          Draw a driveway
        </button>
      </div>
    </>
  )
}
