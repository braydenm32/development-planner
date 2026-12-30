// An outdoor area's card: which level it goes with (or the site), its top level, picked from what
// the ground and the house offer (src/plan/areaLevel.ts) or typed, Level this area for a lawn or
// garden bed, and the cut and fill its level makes.

import { EdgeChoiceField } from '../grading/GroundThings'
import { levelledThings } from '../grading/things'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { belongsWith, chosenTop, topChoices, typedTop, balancedTop, groundUnderArea } from '../plan/areaLevel'
import { areaKind, areaTopRL, isLevelledGarden, levelById, levelsGround, sortedLevels, type Area, type Plan } from '../plan/model'
import { updateArea } from '../plan/ops'
import { slabPlatformId } from '../plan/platforms'
import { usePlan } from '../plan/store'
import type { Earth } from '../plan/useEarthworks'
import { Num, Select } from './fields'

/** The Belongs with list's value for the site. */
const SITE = ''

/** Belongs with: the site, or one of the levels, and what that means for the plans and the 3D print. */
function AreaBelongsWith({ plan, area: a }: { plan: Plan; area: Area }) {
  const st = usePlan.getState()
  const options = [{ id: SITE, label: 'The site' }, ...sortedLevels(plan).map(l => ({ id: l.id, label: l.name }))]
  const value = a.site ? SITE : a.level
  const name = levelById(plan, a.level)?.name ?? 'its level'
  return (
    <>
      <Select<string> label="Belongs with" value={value} options={options} onChange={v => st.commit(p => updateArea(p, a.id, belongsWith(p, a, v === SITE ? null : v)))} />
      <p className="muted small explain">
        {a.site
          ? 'It shows on every level. On the plans it’s on the site plan, and in a 3D print it’s part of the ground.'
          : `It shows on every level. On the plans it’s on the site plan and the ${name} plan, and in a 3D print it goes with ${name}.`}
      </p>
    </>
  )
}

/** The cut and fill an area's level makes, from the earthworks: "Cut 12.4 m³, fill 3.1 m³ for this level." */
function AreaEarth({ plan, area: a, earth }: { plan: Plan; area: Area; earth: Earth | null }) {
  const t = levelledThings(plan, earth).find(x => x.id === slabPlatformId(a.id))
  if (!t) return null
  return (
    <p className="muted small" role="status">
      This level makes {t.cut.toFixed(1)} m³ of cut and {t.fill.toFixed(1)} m³ of fill, its earth slopes (batters) included.
    </p>
  )
}

/** The choice for "Top level": one of the offered levels, or the one typed. */
const OWN = 'own'

/**
 * A slab's, deck's or levelled lawn's top: the levels the ground and the house offer, or one of
 * its own typed in, and the cut and fill it makes.
 */
function AreaTop({ plan, area: a, survey, terrain, earth }: { plan: Plan; area: Area; survey: Survey; terrain: Terrain; earth: Earth | null }) {
  const st = usePlan.getState()
  const choices = topChoices(plan, a, survey.origin, terrain.grid)
  const now = chosenTop(plan, a, choices)
  const rl = areaTopRL(plan, a)
  const options = [...choices.map(c => ({ id: c.id as string, label: c.label })), { id: OWN, label: now ? 'A level you type' : `Your own level (RL ${rl.toFixed(2)})` }]
  const garden = areaKind(a) === 'garden'
  return (
    <>
      {choices.length > 0 && (
        <Select<string>
          label={garden ? 'Level at' : 'Top level from'}
          value={now?.id ?? OWN}
          options={options}
          onChange={id => {
            const c = choices.find(x => x.id === id)
            if (c) st.commit(p => updateArea(p, a.id, c.patch))
          }}
        />
      )}
      <Num label={garden ? 'Level' : 'Top level'} unit="RL" value={rl} onCommit={v => st.commit(p => updateArea(p, a.id, typedTop(p, a, v)))} />
      <AreaEarth plan={plan} area={a} earth={earth} />
    </>
  )
}

/** Level this area, for a lawn or garden bed: on the ground as it is, or flat at a level, with its edges as a slab's. */
function GardenLevel({ plan, area: a, survey, terrain }: { plan: Plan; area: Area; survey: Survey; terrain: Terrain }) {
  const st = usePlan.getState()
  const levelled = isLevelledGarden(a)
  const level = () => {
    const g = groundUnderArea(a.pts, plan.placement, survey.origin, terrain.grid)
    st.commit(p => updateArea(p, a.id, { rl: g ? balancedTop('garden', g) : areaTopRL(p, a) }))
  }
  return (
    <>
      <Select<'ground' | 'level'>
        label="Surface"
        value={levelled ? 'level' : 'ground'}
        options={[
          { id: 'ground', label: 'Follows the ground' },
          { id: 'level', label: 'Level this area' },
        ]}
        onChange={v => (v === 'level' ? level() : st.commit(p => updateArea(p, a.id, { rl: undefined })))}
      />
      {!levelled && <p className="muted small explain">It leaves the ground as it is: no cut or fill. Level this area makes it flat, at the level that balances its own cut and fill to start with.</p>}
    </>
  )
}

/** The ground and level fields of an outdoor area's card, past its name and type. */
export function AreaLevelFields({ plan, area: a, survey, terrain, earth }: { plan: Plan; area: Area; survey: Survey; terrain: Terrain; earth: Earth | null }) {
  const kind = areaKind(a)
  return (
    <>
      <AreaBelongsWith plan={plan} area={a} />
      {kind === 'garden' && <GardenLevel plan={plan} area={a} survey={survey} terrain={terrain} />}
      {(kind === 'slab' || kind === 'deck' || isLevelledGarden(a)) && <AreaTop plan={plan} area={a} survey={survey} terrain={terrain} earth={earth} />}
      {kind === 'slab' && <p className="muted small explain">The ground under a slab is levelled as part of the cut and fill.</p>}
      {kind === 'deck' && <p className="muted small explain">A deck stands on posts, so it leaves the ground as it is.</p>}
      {levelsGround(a) && <EdgeChoiceField plan={plan} id={slabPlatformId(a.id)} />}
    </>
  )
}
