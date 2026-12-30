// A plain note goes when you move to another tab, rather than cover what opens there; one that
// offers Undo stays its time (pre-publish audit, journey-38 and phone-26).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRouter } from '../../nav/router'
import { showToast, useSafety } from '../store'

const at = (area: string, tab: string) => useRouter.setState({ route: { kind: 'app', area, tab, view: 'plan' } as never })

describe('a note and a change of tab', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    at('design', 'plan')
  })
  afterEach(() => {
    vi.useRealTimers()
    useSafety.setState({ toast: null })
  })

  it('goes when another tab opens', () => {
    showToast({ text: 'Added 2 retaining walls.' })
    vi.advanceTimersByTime(2_000)
    at('design', 'levels')
    expect(useSafety.getState().toast).toBeNull()
  })

  it('stays when going there is what raised it', () => {
    showToast({ text: 'Here is the driveway.' })
    at('design', 'driveway')
    expect(useSafety.getState().toast?.text).toBe('Here is the driveway.')
  })

  it('stays with an Undo to offer, and on the same tab', () => {
    showToast({ text: 'Moved the house.', undo: () => {} })
    vi.advanceTimersByTime(2_000)
    at('design', 'levels')
    expect(useSafety.getState().toast).not.toBeNull()
    showToast({ text: 'Saved.' })
    vi.advanceTimersByTime(2_000)
    useRouter.setState({ route: { kind: 'app', area: 'design', tab: 'levels', view: '3d' } as never })
    expect(useSafety.getState().toast).not.toBeNull()
  })
})
