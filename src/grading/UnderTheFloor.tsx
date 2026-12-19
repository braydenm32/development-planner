// What is dug under each floor, beside the floor type it goes with (Design › Levels, a fold under
// each level's Floor type): how deep the ground is dug under a slab on ground or a waffle pod slab,
// the gap kept under floors on piers and framed floors, and the level area past a slab's edges.
// Only the depths that level's floor type uses show. Each depth starts at its floor type's own
// (src/plan/model.ts) and the area past the slab at the builder's 1 m (src/plan/builderDefaults.ts);
// a plan that saved its own keeps it. Design › Ground › Cut and fill keeps the result, a line per
// level, with a link back here (UnderFloorResult).

import { useState } from 'react'
import { Num } from '../components/fields'
import { useFoldFocus } from '../nav/foldFocus'
import { navigate, useRouter } from '../nav/router'
import { tabRoute } from '../nav/route'
import { floorTypeInfo, levelBuildsAs, roomFloorType } from '../plan/floorTypes'
import { LEVEL_AREA_PAST_SLAB } from '../plan/builderDefaults'
import { DEFAULT_SLAB_BED, DEFAULT_WAFFLE_BED, earthworksOf, padDepthFor, type Earthworks, type Plan } from '../plan/model'
import { usePlan } from '../plan/store'
import { drawnLevels, levelGroundLine, UNDER_FLOOR_FOLD } from './underFloorLines'
import { mmText } from '../shell/format'

const setEarthworks = (patch: Partial<Earthworks>) => usePlan.getState().commit(p => ({ ...p, earthworks: { ...earthworksOf(p), ...patch } }))

/** Which depths a level uses: its own floor type's, and those of any room on it built another way. */
export function depthsFor(plan: Plan, level: string): { slab: boolean; waffle: boolean; gap: boolean; margin: boolean } {
  const types = new Set<string>([levelBuildsAs(plan, level), ...plan.rooms.filter(r => r.level === level).map(r => roomFloorType(plan, r))])
  const slab = types.has('slab')
  const waffle = types.has('waffle')
  const gap = [...types].some(t => t === 'framed' || floorTypeInfo(t as Parameters<typeof floorTypeInfo>[0]).ground === 'natural')
  return { slab, waffle, gap, margin: slab || waffle }
}

interface Props {
  plan: Plan
  /** The level whose floor this is. */
  level: string
  /** Opens the fold while true. */
  open?: boolean
}

/** The fold under a level's Floor type, closed until opened; it remembers being opened for the visit. */
export function UnderTheFloor({ plan, level, open }: Props) {
  const [shown, setShown] = useState(false)
  const isOpen = shown || !!open
  // A search result or a link that names the fold opens it and scrolls to it (FL-11, TAB_FOLDS in ../nav/menu.ts).
  const ref = useFoldFocus(UNDER_FLOOR_FOLD, () => setShown(true))
  return (
    <details id={UNDER_FLOOR_FOLD} ref={ref} className="cf-fold under-floor-fold" open={isOpen} onToggle={e => setShown((e.target as HTMLDetailsElement).open)}>
      <summary>Under the floor</summary>
      {isOpen && <UnderTheFloorFields plan={plan} level={level} />}
    </details>
  )
}

/** What's in the fold: what this level's floor does to the ground, then only the depths its floor type uses. */
export function UnderTheFloorFields({ plan, level }: { plan: Plan; level: string }) {
  const ew = earthworksOf(plan)
  const show = depthsFor(plan, level)
  return (
    <div className="cf-under">
      <p className="small cf-under-line">{levelGroundLine(plan, level)}.</p>
      {show.slab && (
        <>
          <Num
            label="Depth dug under a slab on ground"
            unit="mm"
            value={padDepthFor(plan, 'slab')}
            min={0}
            max={1}
            onCommit={slabBed => setEarthworks({ slabBed, waffleBed: padDepthFor(plan, 'waffle'), bedByType: true })}
          />
          <p className="muted small">
            The pad sits this far below the finished floor: the slab and the sand and scrape under it ({mmText(DEFAULT_SLAB_BED)} unless you change it). Its edge beams are
            dug on top of this.
          </p>
        </>
      )}
      {show.waffle && (
        <>
          <Num
            label="Depth dug under a waffle pod slab"
            unit="mm"
            value={padDepthFor(plan, 'waffle')}
            min={0}
            max={1}
            onCommit={waffleBed => setEarthworks({ waffleBed, slabBed: padDepthFor(plan, 'slab'), bedByType: true })}
          />
          <p className="muted small">
            A waffle pod slab sits on the surface of a level pad, so the pad is the pods and their topping below the floor: {mmText(DEFAULT_WAFFLE_BED)} for 300 mm pods unless
            you change it, {mmText(0.31)} for 225 mm pods. No edge beams are dug.
          </p>
        </>
      )}
      {show.gap && (
        <>
          <Num label="Gap under floors on piers and framed floors" unit="mm" value={ew.subfloor} min={0} onCommit={subfloor => setEarthworks({ subfloor })} />
          <p className="muted small">
            Kept clear under the floor framing (about {mmText(0.3)} deep). Where the ground is higher, it’s dug back. Most councils and termite rules ask for 400 mm.
          </p>
        </>
      )}
      {show.margin && (
        <>
          <Num label="Level area past slab edges" unit="mm" value={ew.margin} min={0} onCommit={margin => setEarthworks({ margin })} />
          <p className="muted small">
            Level ground round a slab before the earth slopes away: room for formwork, edge beams, scaffold and a drain at the foot of a cut. {mmText(LEVEL_AREA_PAST_SLAB)}{' '}
            unless you change it.
          </p>
        </>
      )}
      <p className="muted small">Each of these is one number for the whole house: every floor of the same type uses it.</p>
    </div>
  )
}

/** In Design › Ground › Cut and fill: what each floor does to the ground, a line per level, and where the depths are set. */
export function UnderFloorResult({ plan }: { plan: Plan }) {
  const levels = drawnLevels(plan)
  return (
    <div className="cf-under-result">
      <ul className="cf-under-levels small">
        {levels.map(l => (
          <li key={l.id}>{levelGroundLine(plan, l.id)}</li>
        ))}
      </ul>
      <p className="muted small">
        Depths dug under each floor are set in{' '}
        <button className="link" onClick={() => navigate({ ...tabRoute(useRouter.getState().route, 'design', 'floors'), item: UNDER_FLOOR_FOLD }, { focus: UNDER_FLOOR_FOLD })}>
          Design › Levels
        </button>
        .
      </p>
    </div>
  )
}
