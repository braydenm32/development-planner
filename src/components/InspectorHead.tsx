// The one inspector's header (R3): the kind of thing picked, its name, Delete and Close, the
// same for a wall, a roof, a pad or a tree. The body below it is that kind's own editor.

import { Icon } from '../nav/icons'
import type { InspectorHeadText } from './inspector'

interface Props {
  head: InspectorHeadText
  /** Delete it (Undo brings it back); left out where it can't be changed here (View, Share). */
  onDelete?: () => void
  /** What the Delete button says when it takes more than the one thing ("Delete all 3 pieces"). */
  deleteLabel?: string
  onClose: () => void
}

export function InspectorHead({ head, onDelete, deleteLabel = 'Delete', onClose }: Props) {
  return (
    <header className="inspector-head">
      <div className="inspector-title">
        <span className="inspector-kind">{head.kind}</span>
        {/* Focus lands here when the card opens from the keyboard and what had it goes (AP-08). */}
        <h2 tabIndex={-1}>{head.name}</h2>
      </div>
      {onDelete && (
        <button type="button" className="plain small danger inspector-delete" onClick={onDelete} title={`${deleteLabel} (Delete)`}>
          {deleteLabel}
        </button>
      )}
      <button type="button" className="icon-button inspector-close" onClick={onClose} aria-label="Close (clear the selection)" title="Close (Esc)">
        <Icon name="x" size={16} />
      </button>
    </header>
  )
}
