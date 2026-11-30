// The hint at the foot of the plan (U5): each tool's tip shows in full for its first few
// sessions, then folds to a small ? that opens it again. A × folds it at once. Notices (a
// warning, a traced feature added) aren't hints and never fold.

import { useEffect, useState, type ReactNode } from 'react'

const KEY = 'hints-seen-v1'
/** Sessions a tip shows in full before it folds. */
export const HINT_SESSIONS = 3
/** Tips already counted this session. */
const counted = new Set<string>()

function readSeen(): Record<string, number> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return v && typeof v === 'object' ? v : {}
  } catch {
    return {}
  }
}

function writeSeen(v: Record<string, number>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v))
  } catch {
    // Private windows: the tip just keeps showing.
  }
}

/** Whether a tip still shows in full. */
export const hintOpen = (text: string) => (readSeen()[text] ?? 0) < HINT_SESSIONS

/** Count a session for this tip (once a session). */
export function countHint(text: string) {
  if (counted.has(text)) return
  counted.add(text)
  const seen = readSeen()
  seen[text] = (seen[text] ?? 0) + 1
  writeSeen(seen)
}

/** Fold a tip for good (its ×). */
export function foldHint(text: string) {
  const seen = readSeen()
  seen[text] = HINT_SESSIONS
  writeSeen(seen)
}

/** For tests: forget every count. */
export function resetHints() {
  counted.clear()
  writeSeen({})
}

export function FoldingHint({ text }: { text: ReactNode }) {
  // Only plain tips fold; one carrying a link (Go to Design) always shows.
  const key = typeof text === 'string' ? text : null
  const [open, setOpen] = useState(() => !key || hintOpen(key))
  useEffect(() => {
    if (!key) return setOpen(true)
    // Read before counting, so a tip's last full session still shows it.
    setOpen(hintOpen(key))
    countHint(key)
  }, [key])
  if (!open)
    return (
      <button type="button" className="hint-open" aria-label="Show the tip for this tool" title="Show the tip for this tool" onClick={() => setOpen(true)}>
        ?
      </button>
    )
  return (
    <span className="muted hint-full">
      {text}
      {key && (
        <button
          type="button"
          className="hint-fold"
          aria-label="Hide this tip"
          title="Hide this tip"
          onClick={() => {
            foldHint(key)
            setOpen(false)
          }}
        >
          ×
        </button>
      )}
    </span>
  )
}
