// The line at the foot of the plan: the ground under the pointer, and what the tool that is out does or
// has just said.

import { FoldingHint } from '../components/FoldingHint'
import { GroundReadout } from '../components/GroundOverlay'
import { ALSO_EARTHWORKS, areaHint } from '../components/planHints'
import { tabRoute } from '../nav/route'
import { navigate, useRouter } from '../nav/router'
import { forTouch } from '../phone/words'
import { groundAtPlan } from '../plan/groundOverlay'
import { isRetaining } from '../plan/model'
import { usePlan } from '../plan/store'
import type { PlanEnv } from './env'
import { DRIVEWAY_HINT, EARTH_SELECT_HINT, GUARDED_HINT, HINTS, PLACE_SELECT_HINT, ROOF_HINTS, VIEW_HINT } from './hints'
import type { PlanState } from './usePlanState'
import { dragDraws, PAN_WHILE_DRAWING } from '../pointer/dragDraw'
import { goGround } from '../shell/parts'
import { useFollowed } from '../pointer/liveValue'

/** From a plan that only reads the house to Design › Plan, with what's selected still selected. */
function toDesign() {
  const r = useRouter.getState().route
  if (r.kind === 'app') navigate({ ...tabRoute(r, 'design', 'plan'), view: 'plan' })
}
/** Review's checks are fixed on Design › Ground as often as anywhere (FL-20): its Cut and fill, on the plan; a selected retaining wall on Retaining walls. */
function toEarthworks() {
  const r = useRouter.getState().route
  if (r.kind !== 'app') return
  const wall = r.sel && usePlan.getState().plan?.walls.some(w => w.id === r.sel && isRetaining(w))
  goGround(wall ? 'retaining' : 'levelling')
}

/** Review and Share on a computer say the house is changed in Design, with the way there. */
function ReadHint({ area, tabOpen, surveyed }: { area: NonNullable<PlanState['area']>; tabOpen: string | null; surveyed: boolean }) {
  return (
    <>
      {areaHint(area, tabOpen, surveyed)}{' '}
      <button type="button" className="link" onClick={toDesign}>
        Go to Design
      </button>
      {ALSO_EARTHWORKS.has(area) && (
        <>
          {' · '}
          <button type="button" className="link" onClick={toEarthworks}>
            Go to Ground
          </button>
        </>
      )}
    </>
  )
}

/** The ground's level under the pointer, read afresh as it moves; the rest of the line stays as it is. */
function GroundUnder({ env }: { env: PlanEnv }) {
  const { noFloor, plan, survey, terrain } = env.now
  const { isLowest, levelRL } = env.scene
  const snapped = useFollowed(env.hand.cursor)
  const pointer = useFollowed(env.hand.pointer)
  const at = snapped?.p ?? pointer
  const ground = at ? groundAtPlan(at, plan.placement, survey, terrain.grid) : null
  return ground === null ? null : <GroundReadout ground={ground} floor={noFloor ? null : levelRL} lowest={isLowest} />
}

export function PlanStatus({ env }: { env: PlanEnv }) {
  const {
    area, areaDefault, groundTabs, guarded, houseLocked, onPlaceTab, readsHouse, roofMode, sketchMode, surveyed, tabOpen, tool, touch,
    viewOnly, wallMode,
  } = env.now
  const { brush, flow, ld, rectRoom, sections, site, sk } = env.tools
  // Said as the house turns, at every move: only this line hears it.
  const notice = usePlan(s => s.notice)
  return (
    <div className="readout plan-status">
      <GroundUnder env={env} />
      {site.notice || notice ? (
        <span className={`notice${site.notice && site.noticeOk ? ' ok' : ''}`}>{site.notice || notice}</span>
      ) : (
        <FoldingHint
          text={viewOnly
            ? (readsHouse && !touch?.phone && area ? <ReadHint area={area} tabOpen={tabOpen} surveyed={surveyed} /> : VIEW_HINT[touch?.phone ? 'phone' : 'desk'])
            : forTouch(
                (sections.hint ??
                  brush.hint ??
                  (site.active
                    ? site.hint
                    : guarded
                      ? (areaHint(area!, tabOpen, surveyed) ?? GUARDED_HINT)
                      : tool === 'roof'
                        ? ROOF_HINTS[roofMode]
                        : houseLocked && tool === 'select'
                          ? onPlaceTab
                            ? PLACE_SELECT_HINT
                            : EARTH_SELECT_HINT
                          : (rectRoom.hint ?? sk.hint ?? ld.hint ?? (tool === 'area' && groundTabs && areaDefault === 'driveway' ? DRIVEWAY_HINT : HINTS[tool])))) +
                  // A drag draws with this tool: say how the plan moves instead.
                  (!site.active && !brush.active && !flow.active && !guarded && dragDraws({ tool, wallMode, sketchMode, sectionLine: sections.active }) ? ` ${PAN_WHILE_DRAWING}` : ''),
              )}
        />
      )}
    </div>
  )
}
