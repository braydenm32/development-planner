// Balance's card closes on Esc, as the app's other cards do (AP-18).

import { describe, expect, it, vi } from 'vitest'
import { balanceKey, useBalanceAsk } from '../balanceAsk'

const key = (k: string) => ({ key: k, preventDefault: vi.fn(), stopPropagation: vi.fn() })

describe("Balance's card", () => {
  it('closes on Esc, and keeps the key to itself', () => {
    useBalanceAsk.setState({ open: true })
    const e = key('Escape')
    expect(balanceKey(e)).toBe(true)
    expect(useBalanceAsk.getState().open).toBe(false)
    expect(e.stopPropagation).toHaveBeenCalled()
  })

  it('leaves other keys alone, and Esc once it is shut', () => {
    useBalanceAsk.setState({ open: true })
    const tab = key('Tab')
    expect(balanceKey(tab)).toBe(false)
    expect(useBalanceAsk.getState().open).toBe(true)
    expect(tab.preventDefault).not.toHaveBeenCalled()
    useBalanceAsk.setState({ open: false })
    const esc = key('Escape')
    expect(balanceKey(esc)).toBe(false)
    expect(esc.stopPropagation).not.toHaveBeenCalled()
  })
})
