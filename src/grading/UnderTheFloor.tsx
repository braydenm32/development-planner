// Earthworks › Ground › Under the floor: what each floor type does to the ground under the house,
// one line per level, and the settings that go with them: how deep the ground is dug under a slab on
// ground and under a waffle pod slab, the gap kept under floors on piers and framed floors, and the
// level area past a slab's edges. Each depth starts at its floor type's own (src/plan/model.ts) and
// the area past the slab at the builder's 1 m (src/plan/builderDefaults.ts); a plan that saved its
// own keeps it. Self-contained, so the Ground tab can place the fold where it suits.

import { useState, type Ref } from 'react'
import { Num } from '../components/fields'
import { navigate } from '../nav/router'
import { floorTypeInfo, FRAMED_FLOOR, isLowestLevel, levelBuildsAs, levelFloorType } from '../plan/floorTypes'
import { LEVEL_AREA_PAST_SLAB } from '../plan/builderDefaults'
import { DEFAULT_SLAB_BED, DEFAULT_WAFFLE_BED, earthworksOf, houseWalls, padDepthFor, slabBedOf, sortedLevels, type Earthworks, type Plan } from '../plan/model'
import { usePlan } from '../plan/store'

/** The fold's id, for search and links that open it. */
export const UNDER_FLOOR_FOLD = 'under-floor'

const mm = (m: number) => `${Math.round(m * 1000)} mm`

const setEarthworks = (patch: Partial<Earthworks>) => usePlan.getState().commit(p => ({ ...p, earthworks: { ...earthworksOf(p), ...patch } }))

/** A level's floor and what it does to the ground, in a line: "Living level: slab on ground, dug 300 mm under the floor". */
export function levelGroundLine(plan: Plan, levelId: string): string {
  const name = plan.levels.find(l => l.id === levelId)?.name ?? 'This level'
  const t = levelBuildsAs(plan, levelId)
  const chosen = levelFloorType(plan, levelId) !== undefined
  const gap = mm(earthworksOf(plan).subfloor)
  if (t === 'framed') return `${name}: ${FRAMED_FLOOR.short}, the ground kept ${gap} clear under its framing`
  const info = floorTypeInfo(t)
  const what = chosen ? info.short : `${info.short} until its floor type is chosen`
  return info.ground === 'pad' ? `${name}: ${what}, dug ${mm(slabBedOf(plan, levelId))} under the floor` : `${name}: ${what}, the ground kept ${gap} clear under the framing`
}

/** The levels the lines are for: those with house walls drawn, lowest first. */
const drawnLevels = (plan: Plan) => sortedLevels(plan).filter(l => houseWalls(plan.walls).some(w => w.level === l.id) || isLowestLevel(plan, l.id))

interface Props {
  plan: Plan
  /** Opens the fold while true (a search or a link that names it). */
  open?: boolean
  /** The fold itself, for whatever scrolls to it. */
  foldRef?: Ref<HTMLDetailsElement>
}

/** The fold, closed until opened; it remembers being opened for the visit. */
export function UnderTheFloor({ plan, open, foldRef }: Props) {
  const [shown, setShown] = useState(false)
  const isOpen = shown || !!open
  return (
    <details id={UNDER_FLOOR_FOLD} ref={foldRef} className="cf-fold" open={isOpen} onToggle={e => setShown((e.target as HTMLDetailsElement).open)}>
      <summary>Under the floor</summary>
      {isOpen && <UnderTheFloorFields plan={plan} />}
    </details>
  )
}

/** What's in the fold: a line per level, then the depths, the gap and the level area past the slab. */
export function UnderTheFloorFields({ plan }: { plan: Plan }) {
  const ew = earthworksOf(plan)
  const levels = drawnLevels(plan)
  const used = new Set(levels.map(l => levelBuildsAs(plan, l.id)))
  const hasWaffle = used.has('waffle') || plan.rooms.some(r => r.foundation === 'waffle')
  return (
    <div className="cf-under">
      <ul className="cf-under-levels small">
        {levels.map(l => (
          <li key={l.id}>{levelGroundLine(plan, l.id)}</li>
        ))}
      </ul>
      <p className="muted small">
        Each level’s floor type is set in{' '}
        <button className="link" onClick={() => navigate({ kind: 'app', area: 'design', tab: 'floors', view: 'plan' })}>
          Design › Levels
        </button>
        ; the depths below go with it.
      </p>
      <Num
        label="Depth dug under a slab on ground"
        unit="mm"
        value={padDepthFor(plan, 'slab')}
        min={0}
        max={1}
        onCommit={slabBed => setEarthworks({ slabBed, waffleBed: padDepthFor(plan, 'waffle'), bedByType: true })}
      />
      <p className="muted small">
        The pad sits this far below the finished floor: the slab and the sand and scrape under it ({mm(DEFAULT_SLAB_BED)} unless you change it). Its edge beams are dug
        on top of this.
      </p>
      <Num
        label="Depth dug under a waffle pod slab"
        unit="mm"
        value={padDepthFor(plan, 'waffle')}
        min={0}
        max={1}
        onCommit={waffleBed => setEarthworks({ waffleBed, slabBed: padDepthFor(plan, 'slab'), bedByType: true })}
      />
      <p className="muted small">
        A waffle pod slab sits on the surface of a level pad, so the pad is the pods and their topping below the floor: {mm(DEFAULT_WAFFLE_BED)} for 300 mm pods unless you
        change it, {mm(0.31)} for 225 mm pods. No edge beams are dug.{!hasWaffle && ' No floor here is a waffle pod slab yet.'}
      </p>
      <Num label="Gap under floors on piers and framed floors" unit="mm" value={ew.subfloor} min={0} onCommit={subfloor => setEarthworks({ subfloor })} />
      <p className="muted small">
        Kept clear under the floor framing (about {mm(0.3)} deep). Where the ground is higher, it’s dug back. Most councils and termite rules ask for 400 mm.
      </p>
      <Num label="Level area past slab edges" unit="mm" value={ew.margin} min={0} onCommit={margin => setEarthworks({ margin })} />
      <p className="muted small">
        Level ground round a slab before the earth slopes away: room for formwork, edge beams, scaffold and a drain at the foot of a cut. {mm(LEVEL_AREA_PAST_SLAB)} unless
        you change it.
      </p>
    </div>
  )
}
