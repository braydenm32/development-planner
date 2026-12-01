// On a stair's, door's, window's or wall's card: it's one of two drawn on top of each other
// (src/plan/drawnTwice.ts). The plan draws them as one, so the card says so, with a button to
// take the copy away when it can go without losing anything.

import { drawnTwice, type TwiceKind } from '../plan/drawnTwice'
import type { Plan } from '../plan/model'
import { removeTheCopy } from '../plan/twiceActions'

export function DrawnTwiceNote({ plan, kind, id }: { plan: Plan; kind: TwiceKind; id: string }) {
  const t = drawnTwice(plan).find(x => x.kind === kind && (x.id === id || x.of === id))
  if (!t) return null
  return (
    <div className="notice small drawn-twice" role="note">
      <p>
        <b>Drawn twice.</b> {t.text} {t.id === id ? 'This is the copy.' : 'There’s a copy on top of this one.'}
      </p>
      {t.removable && (
        <div className="row">
          <button className="secondary" onClick={() => removeTheCopy(t)}>
            Remove the copy
          </button>
        </div>
      )}
    </div>
  )
}

