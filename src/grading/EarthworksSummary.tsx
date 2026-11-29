// The earthworks at a glance (NU-09, NU-10, AP-06): under Place's floor level box, what that floor
// digs and fills and the walls it needs; at the top of Cut & fill and Retaining walls, the verdict
// and what the digging and walls cost, with a link to the lines in Costs › Estimate.

import { money } from '../costs/format'
import { useEstimate } from '../costs/useEstimate'
import { navigate, useRouter } from '../nav/router'
import { tabRoute } from '../nav/route'
import { useKeyNumbers } from '../shell/useKeyNumbers'
import type { Loaded } from '../shell/useSite'
import { earthworksCost, earthworksVerdict, floorResultLines } from './verdict'

const toCosts = () => navigate(tabRoute(useRouter.getState().route, 'costs', 'estimate'))
const toCutFill = () => navigate({ ...tabRoute(useRouter.getState().route, 'earthworks', 'cut-fill'), view: 'plan' })

/** Under the floor level box: cut, fill, what's left over, and the tallest wall, as the floor moves. */
export function FloorResult({ d }: { d: Loaded }) {
  const n = useKeyNumbers(d.plan, d.survey, d.terrain, d.earth)
  const lines = floorResultLines(n)
  if (!lines.length) return null
  const verdict = earthworksVerdict(n)
  return (
    <div className={`floor-result small${verdict && !verdict.ok ? ' attn' : ''}`} aria-label="What this floor level digs and fills">
      {lines.map(t => (
        <div key={t}>{t}</div>
      ))}
      {verdict && !verdict.ok && (
        <button className="link" onClick={toCutFill}>
          What to do in Cut & fill
        </button>
      )}
    </div>
  )
}

/** The verdict and the earthworks' cost, at the top of Cut & fill and Retaining walls. */
export function EarthworksSummary({ d }: { d: Loaded }) {
  const n = useKeyNumbers(d.plan, d.survey, d.terrain, d.earth)
  const est = useEstimate(d)
  const verdict = earthworksVerdict(n)
  const cost = earthworksCost(est)
  if (!verdict && !cost) return null
  const parts = cost
    ? [
        cost.dig > 0 && `dig ${money(cost.dig)}`,
        cost.fill > 0 && `fill ${money(cost.fill)}`,
        cost.away > 0 && `${cost.awayIs === 'bring in' ? 'bring in fill' : 'take away'} ${money(cost.away)}`,
        cost.walls > 0 && `walls ${money(cost.walls)}`,
      ].filter(Boolean)
    : []
  return (
    <section className={`ew-summary${verdict && !verdict.ok ? ' attn' : ' ok'}`} aria-label="Earthworks in short">
      {verdict && <p className="ew-verdict">{verdict.text}</p>}
      {cost && (
        <p className="ew-cost small">
          Earthworks cost about <b>{money(cost.total)}</b>
          {parts.length > 0 && <span className="muted"> ({parts.join(', ')})</span>}.{' '}
          <button className="link" onClick={toCosts}>
            See Costs › Estimate
          </button>
        </p>
      )}
    </section>
  )
}
