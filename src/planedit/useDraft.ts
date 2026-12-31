// What is being drawn with the tool out now, before it is in the plan: the corners put down so far,
// a length being typed, the foot of a stair. It belongs to one tool on one level.

import { useState } from 'react'
import type { Vec2 } from '../lib/geom'
import { emptyDraft, type Draft } from './types'

export type Drafting = ReturnType<typeof useDraft>

export function useDraft(draftKey: string) {
  const [draftState, setDraft] = useState<Draft>(emptyDraft(draftKey))
  const draft = draftState.key === draftKey ? draftState : emptyDraft(draftKey)
  // Leaving the tool or the level drops what was being drawn for good: coming back to the tool
  // starts afresh, never from a corner left behind (journey-02).
  if (draftState.key !== draftKey) setDraft(draft)
  const { chain, areaPts, typed, stairStart } = draft
  const updateDraft = (fn: (d: Draft) => Partial<Draft>) =>
    setDraft(prev => {
      const cur = prev.key === draftKey ? prev : emptyDraft(draftKey)
      return { ...cur, ...fn(cur) }
    })
  const setChain = (c: Vec2[]) => updateDraft(() => ({ chain: c, typed: '' }))
  const setAreaPts = (a: Vec2[]) => updateDraft(() => ({ areaPts: a, typed: '' }))
  const setTyped = (fn: (t: string) => string) => updateDraft(d => ({ typed: fn(d.typed) }))
  return { chain, areaPts, typed, stairStart, updateDraft, setChain, setAreaPts, setTyped }
}
