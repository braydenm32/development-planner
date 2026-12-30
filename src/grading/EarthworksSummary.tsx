// The earthworks at a glance (NU-09, NU-10, AP-06): under Place's floor level box, what that floor
// digs and fills and the walls it needs; at the top of Ground and Walls, the verdict and a link to
// what the digging and walls cost, whose one home is Review › Costs (U7).

import { useEstimate } from '../costs/useEstimate'
import { navigate, useRouter } from '../nav/router'
import { tabRoute } from '../nav/route'
import { useKeyNumbers } from '../shell/useKeyNumbers'
import type { Loaded } from '../shell/useSite'
import { earthworksCost, earthworksVerdict, floorResultLines } from './verdict'
import { useSuggestedCount } from './words'
import { goGround } from '../shell/parts'

const toCosts = () => navigate(tabRoute(useRouter.getState().route, 'review', 'estimate'))
const toCutFill = () => goGround('levelling')

/** Under the floor level box: cut, fill, what's left over, and the tallest wall, as the floor moves. */
export function FloorResult({ d }: { d: Loaded }) {
  const n = useKeyNumbers(d.plan, d.survey, d.terrain, d.earth)
  const suggested = useSuggestedCount(d.plan, d.survey, d.earth)
  const lines = floorResultLines(n, suggested)
  if (!lines.length) return null
  const verdict = earthworksVerdict(n)
  return (
    <div className={`floor-result small${verdict && !verdict.ok ? ' attn' : ''}`} aria-label="What this floor level digs and fills">
      {lines.map(t => (
        <div key={t}>{t}</div>
      ))}
      {verdict && !verdict.ok && (
        <button className="link" onClick={toCutFill}>
          See the cut and fill
        </button>
      )}
    </div>
  )
}

/**
 * The verdict at the top of Ground and Walls, and where the earthworks' cost is. The cost's one home
 * is Review › Costs (U7): here it's a link to it, not the figure again, so the numbers can't
 * drift apart or be read twice.
 */
export function EarthworksSummary({ d }: { d: Loaded }) {
  const n = useKeyNumbers(d.plan, d.survey, d.terrain, d.earth)
  const est = useEstimate(d)
  const verdict = earthworksVerdict(n)
  const cost = earthworksCost(est)
  if (!verdict && !cost) return null
  return (
    <section className={`ew-summary${verdict && !verdict.ok ? ' attn' : ' ok'}`} aria-label="Cut and fill in short">
      {verdict && <p className="ew-verdict">{verdict.text}</p>}
      {cost && (
        <p className="ew-cost small">
          What the digging and walls cost is in{' '}
          <button className="link" onClick={toCosts}>
            Review › Costs
          </button>
          .
        </p>
      )}
    </section>
  )
}
