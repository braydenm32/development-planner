// The hint at the foot of the plan (U5): each tool's tip shows in full for its first few
// sessions, then folds to a small ? that opens it again. A × folds it at once. Notices (a
// warning, a traced feature added) aren't hints and never fold.

import { useEffect, useState, type ReactNode } from 'react'
import { countHint, foldHint, hintOpen } from './hintSeen'

export function FoldingHint({ text }: { text: ReactNode }) {
  // Only plain tips fold; one carrying a link (Go to Design) always shows. A new tip starts afresh.
  const key = typeof text === 'string' ? text : null
  return <Tip key={key ?? ''} text={text} tipKey={key} />
}

function Tip({ text, tipKey }: { text: ReactNode; tipKey: string | null }) {
  // Read before counting, so a tip's last full session still shows it.
  const [open, setOpen] = useState(() => !tipKey || hintOpen(tipKey))
  useEffect(() => {
    if (tipKey) countHint(tipKey)
  }, [tipKey])
  if (!open)
    return (
      <button type="button" className="hint-open" aria-label="Show the tip for this tool" title="Show the tip for this tool" onClick={() => setOpen(true)}>
        ?
      </button>
    )
  return (
    <span className="muted hint-full">
      {text}
      {tipKey && (
        <button
          type="button"
          className="hint-fold"
          aria-label="Hide this tip"
          title="Hide this tip"
          onClick={() => {
            foldHint(tipKey)
            setOpen(false)
          }}
        >
          ×
        </button>
      )}
    </span>
  )
}
