// How many sessions each plan tip has shown (src/components/FoldingHint.tsx, U5).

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
