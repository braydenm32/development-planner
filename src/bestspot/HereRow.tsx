// The line over the best spots: "Where it is now: 56", from ./here.ts. Best spot and Fit a
// builder's plan both head their lists with it.

import { hereLine } from './here'

export function HereRow(p: { here: Parameters<typeof hereLine>[0]; spots: Parameters<typeof hereLine>[1]; now: Parameters<typeof hereLine>[2] }) {
  const h = hereLine(p.here, p.spots, p.now)
  return (
    <p className="best-spot-here">
      <b>
        {h.label}: {h.score}
      </b>
      {h.note && ` (${h.note})`}
    </p>
  )
}
