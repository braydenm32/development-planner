// Add all: every suggested and implied retaining wall on offer, in one go (one undo step), beside
// each one's own Add (FL-30). On Design › Ground › Retaining walls, with the list (GROUND-5).

import type { Survey } from '../lib/survey'
import { addAllSuggestions } from './actions'
import type { WallSuggestion } from './suggest'

/** The button, for two walls or more on offer (one has its own Add). */
export function AddAllWalls({ list, survey }: { list: WallSuggestion[]; survey: Pick<Survey, 'origin'> }) {
  if (list.length < 2) return null
  return (
    <div className="row">
      <button type="button" className="secondary" onClick={() => addAllSuggestions(list, survey)} aria-label={`Add all ${list.length} suggested walls as retaining walls, in one step`}>
        Add all {list.length} suggested walls
      </button>
    </div>
  )
}
