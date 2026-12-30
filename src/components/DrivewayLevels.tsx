// A driveway's direction and its own levels, in Design › Driveway and the driveway's inspector.
// The direction (garage end out to the street end, drawn as an arrow on the plan) with Swap ends;
// the street end from the kerb, a surveyed spot level or a typed RL, and the garage end from the
// garage's slab or a typed RL. Then its grade between them as 1 in N and %, with an amber chip past
// the app's limits.

import { useMemo } from 'react'
import { driveHeadline, driveRun, type DriveCrossing } from '../checks/crossing'
import { gradeText } from '../lib/drape'
import type { Vec2 } from '../lib/geom'
import type { Survey } from '../lib/survey'
import { bearingName, type Terrain } from '../lib/terrain'
import { driveDesign, driveEndPoints, driveGround, driveLevelsOf, garageSlab, nearestKerbPoint, nearSpotLevels } from '../plan/driveway'
import type { Area, DriveLevels, Plan } from '../plan/model'
import { updateArea } from '../plan/ops'
import { usePlan } from '../plan/store'
import type { Earth } from '../plan/useEarthworks'
import { useSiteFeatures } from '../site/store'
import { Num } from './fields'
import { rlText } from '../shell/format'

interface Props {
  plan: Plan
  area: Area
  survey: Survey
  terrain: Terrain
  earth: Earth | null
  /** The drive's crossing as the checks work it out: the headline says what its Driveway grade check says. */
  crossing: DriveCrossing | null
  /** The plan and drive the earthworks belong to, for the figures; the boxes and choices are the plan's as it is now. */
  figures: { plan: Plan; area: Area }
}

/** Kerb lines in the survey's local frame, from the site features (hidden ones too: a kerb is a kerb). */
function useKerbs(): Vec2[][] {
  const features = useSiteFeatures({ includeHidden: true })
  return useMemo(() => features.flatMap(f => (f.type === 'kerb' && f.geom.kind === 'line' ? [f.geom.pts] : [])), [features])
}

export function DrivewayLevels({ plan, area, survey, terrain, earth, crossing, figures: at }: Props) {
  const kerbs = useKerbs()
  // The finished ground, with this drive graded into it once it has a level.
  const ground = useMemo(() => driveGround(earth, terrain.grid), [earth, terrain])
  const ends = useMemo(() => driveEndPoints(at.plan, at.area, survey.origin, survey.boundary), [at.plan, at.area, survey])
  if (!ends) return null
  // As typed, and as built: left alone, a garage end at the house meets the garage's slab.
  const typed = area.drive ?? {}
  const levels = driveLevelsOf(plan, area, ends)
  const slabByDefault = driveLevelsOf(plan, { ...area, drive: undefined }, ends).garage === 'slab'
  const set = (patch: Partial<DriveLevels>) => {
    const next: DriveLevels = { ...typed, ...patch }
    for (const k of Object.keys(next) as (keyof DriveLevels)[]) if (next[k] === undefined) delete next[k]
    usePlan.getState().commit(p => updateArea(p, area.id, { drive: Object.keys(next).length ? next : undefined }))
  }

  // Where the street end could take its level from.
  const groundStreet = ground.follow(ends.street)
  const kerb = nearestKerbPoint(kerbs, ends.street)
  const kerbRL = kerb && kerb.dist < 30 ? terrain.grid.sample(kerb.at[0], kerb.at[1]) : null
  const spots = nearSpotLevels(survey.levels, ends.street, 4, 15, ends.garage)
  const street = levels.street
  const streetChoice = !street ? 'ground' : street.from === 'kerb' ? 'kerb' : street.from === 'typed' ? 'typed' : `spot:${street.rl}`
  const streetOptions: { id: string; label: string }[] = [
    { id: 'ground', label: `Follows the ground (${rlText(groundStreet)})` },
    ...(kerbRL !== null ? [{ id: 'kerb', label: `Kerb, ${rlText(street?.from === 'kerb' ? street.rl : kerbRL)}` }] : []),
    ...spots.map(s => ({ id: `spot:${s.rl}`, label: `Spot ${rlText(s.rl)}, ${s.dist.toFixed(1)} m away` })),
    // A spot level chosen before, no longer among the nearest.
    ...(street?.from === 'spot' && !spots.some(s => s.rl === street.rl) ? [{ id: `spot:${street.rl}`, label: `Spot level ${rlText(street.rl)}` }] : []),
    { id: 'typed', label: 'Type an RL' },
  ]
  const chooseStreet = (id: string) => {
    if (id === 'ground') set({ street: undefined })
    else if (id === 'kerb' && kerbRL !== null) set({ street: { rl: Math.round(kerbRL * 1000) / 1000, from: 'kerb' } })
    else if (id === 'typed') set({ street: { rl: Math.round((street?.rl ?? groundStreet) * 100) / 100, from: 'typed' } })
    else if (id.startsWith('spot:')) set({ street: { rl: Number(id.slice(5)), from: 'spot' } })
  }

  const slab = garageSlab(plan)
  const groundGarage = ground.follow(ends.garage)
  const garage = levels.garage
  const garageChoice = garage === undefined ? 'ground' : garage === 'slab' ? 'slab' : 'typed'
  const garageOptions = [
    // At the house the ground is the pad under the slab, which no car drives on: not offered there.
    ...(slabByDefault ? [] : [{ id: 'ground', label: `Follows the ground (${rlText(groundGarage)})` }]),
    { id: 'slab', label: `${slab.name}, ${rlText(slab.rl)}` },
    { id: 'typed', label: 'Type an RL' },
  ]
  const chooseGarage = (id: string) => {
    if (id === 'ground') set({ garage: undefined })
    else if (id === 'slab') set({ garage: 'slab' })
    else set({ garage: Math.round((typeof garage === 'number' ? garage : garage === 'slab' ? slab.rl : groundGarage) * 100) / 100 })
  }

  const design = driveDesign(at.plan, at.area, ends, ground)
  // One answer: the headline is the Driveway grade check's, read off the same long section.
  // The words give the same run as its chart: garage to boundary, where the drive meets it.
  const run = (crossing && driveRun(crossing)) ?? (design ? { ...design, length: design.grade.length, average: design.grade.average, atBoundary: false } : null)
  const head = design && run && crossing ? driveHeadline(crossing, run.average) : null
  const bad = !!head?.bad
  // Which way the plan's arrow points: north is up the survey's y.
  const heading = bearingName((Math.atan2(ends.street[0] - ends.garage[0], ends.street[1] - ends.garage[1]) * 180) / Math.PI)
  return (
    <div className="drive-levels">
      <h4>Direction</h4>
      <div className="drive-direction">
        <span>
          Garage end to street end, heading <b>{heading}</b>
        </span>
        <button className="secondary" onClick={() => usePlan.getState().commit(p => updateArea(p, area.id, { swapEnds: area.swapEnds ? undefined : true }))}>
          Swap ends
        </button>
      </div>
      <p className="muted small">
        The arrow on the plan shows it: the levels, grades, cut and fill and checks all run along it. If it points across the drive,{' '}
        <button className="link" onClick={() => usePlan.getState().commit(p => updateArea(p, area.id, { turned: area.turned ? undefined : true, swapEnds: undefined }))}>
          turn it a quarter
        </button>
        .
      </p>
      <h4>Levels</h4>
      <Choice label="Street end" value={streetChoice} options={streetOptions} onChange={chooseStreet} />
      {street?.from === 'typed' && <Num label="Street end level" unit="RL" value={street.rl} onCommit={rl => set({ street: { rl, from: 'typed' } })} />}
      <Choice label="Garage end" value={garageChoice} options={garageOptions} onChange={chooseGarage} />
      {typeof garage === 'number' && <Num label="Garage end level" unit="RL" value={garage} onCommit={rl => set({ garage: rl })} />}
      {design && run ? (
        <>
          <div className="drive-grade">
            <span>
              {head?.lead ?? 'Grade'} <b>{head?.grade ?? gradeText(run.average)}</b>
              {head?.where}
            </span>
            {head && (
              <span className={`drive-chip ${bad ? 'warn' : 'ok'}`} role={bad ? 'alert' : undefined}>
                {head.chip}
              </span>
            )}
          </div>
          <p className={bad ? 'notice small' : 'muted small'}>
            {rlText(run.street)} at the {run.atBoundary ? 'boundary' : 'street'} to {rlText(run.garage)} at the garage, over {run.length.toFixed(1)} m: {gradeText(run.average)} on average.
            {head?.chip === 'Too steep for a car' && ' Lower the garage, raise the street end or lengthen the drive. See Driveway grade below.'}
            {bad && head.lead === 'Steepest' && head.chip !== 'Too steep for a car' && ' See Driveway grade below.'}
            {head?.lead === 'Grade' && bad && ` It tilts ${gradeText(crossing?.line.crossFall ?? design.grade.crossFall)} across, more than about 1 in 16: worth checking with whoever designs the drive. See Tilt across the drive below.`}
          </p>
        </>
      ) : (
        <p className="muted small explain">Give the drive a level at the street or the garage to see the grade it will be built to.</p>
      )}
    </div>
  )
}

function Choice({ label, value, options, onChange }: { label: string; value: string; options: { id: string; label: string }[]; onChange: (id: string) => void }) {
  return (
    <label className="num">
      <span>{label}</span>
      <select value={value} onChange={e => onChange(e.target.value)}>
        {options.map(o => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}
