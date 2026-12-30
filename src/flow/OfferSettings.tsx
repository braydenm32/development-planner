// The one retaining wall suggester's setting: on or off, and how high earth may stand before a
// wall is suggested, for both the walls dashed on the plan (src/grading/walls.ts) and the card
// while rooms are drawn (src/flow/store.ts); and the rooms told "Don't ask for this room". Kept in
// this browser; shown at the foot of Design › Ground › Retaining walls.

import { Num } from '../components/fields'
import { setFlowSettings, useFlow } from './store'

export function OfferSettings() {
  const s = useFlow(x => x.settings)
  return (
    <>
      <label className="check">
        <input type="checkbox" checked={s.offers} onChange={e => setFlowSettings({ offers: e.target.checked })} />
        Suggest retaining walls
      </label>
      {s.offers && (
        <Num label="Where earth would stand more than" unit="mm" value={s.offerAt} min={0.1} max={5} onCommit={offerAt => setFlowSettings({ offerAt })} />
      )}
      <p className="muted small">
        One suggester: the walls dashed on the plan (where an earth slope (a batter) would be taller than this, reach the boundary, come within 1 m of a side or rear one, run into the
        house, or spread more than 3 m), and the card while you draw a room on a slab whose floor is more than this below or above the ground on one side.
        {s.quiet.length > 0 && ' '}
        {s.quiet.length > 0 && (
          <button type="button" className="link" onClick={() => setFlowSettings({ quiet: [] })}>
            Ask again for the rooms you said not to
          </button>
        )}
      </p>
    </>
  )
}
