import { beforeEach, describe, expect, it, vi } from 'vitest'
import { countHint, foldHint, HINT_SESSIONS, hintOpen, resetHints } from '../FoldingHint'

// A device's storage (tests run without a browser's).
const store = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) })

describe('the plan tip folds after a few sessions (U5)', () => {
  beforeEach(() => resetHints())

  it('shows in full until it has been seen in HINT_SESSIONS sessions', () => {
    expect(hintOpen('Draw a wall')).toBe(true)
    countHint('Draw a wall')
    countHint('Draw a wall') // the same session counts once
    expect(hintOpen('Draw a wall')).toBe(true)
  })

  it('folds at once from its ×, and only that tip', () => {
    foldHint('Draw a wall')
    expect(hintOpen('Draw a wall')).toBe(false)
    expect(hintOpen('Place a door')).toBe(true)
    expect(HINT_SESSIONS).toBeGreaterThan(1)
  })
})
