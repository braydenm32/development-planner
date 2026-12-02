// nav-phone-04: the hooks that ask "is this a phone?" (and a wide window, a turned phone) keep one
// screen-size listener while their component re-renders, as the plan editor does on every pointer
// move, and still follow the screen when it changes.

import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fakePage, fakePages } from '../../__tests__/fakePage'
import { useWideForAside } from '../../costs/useEstimate'
import { DOCK_QUERY, useDockable } from '../../shell/dock'
import { PHONE_QUERY, usePhone, useSideways } from '../device'

/** A screen whose media queries match as `now` says, counting the listeners added and removed. */
function screen(now: Record<string, boolean>) {
  const heard = new Map<string, Set<() => void>>()
  const on = (q: string) => heard.get(q) ?? heard.set(q, new Set()).get(q)!
  const count = { added: 0, removed: 0 }
  vi.stubGlobal('matchMedia', (q: string) => ({
    get matches() {
      return now[q] ?? false
    },
    addEventListener: (_: string, cb: () => void) => {
      count.added++
      on(q).add(cb)
    },
    removeEventListener: (_: string, cb: () => void) => {
      count.removed++
      on(q).delete(cb)
    },
  }))
  return {
    count,
    change(q: string, matches: boolean) {
      now[q] = matches
      for (const cb of on(q)) cb()
    },
  }
}

function Reads({ move }: { move: number }) {
  const phone = usePhone()
  const sideways = useSideways()
  const dockable = useDockable(false)
  const aside = useWideForAside()
  return <>{`${move}: phone ${phone}, sideways ${sideways}, dockable ${dockable}, aside ${aside}`}</>
}

describe('the screen-size hooks', () => {
  fakePages()

  it('keep their listeners through re-renders, and follow the screen', async () => {
    const s = screen({ [DOCK_QUERY]: true })
    const page = fakePage()
    await page.render(<Reads move={0} />)
    expect(page.text()).toBe('0: phone false, sideways false, dockable true, aside false')
    expect(s.count).toEqual({ added: 4, removed: 0 })
    for (let move = 1; move <= 10; move++) await page.render(<Reads move={move} />)
    expect(s.count).toEqual({ added: 4, removed: 0 })
    await act(() => s.change(PHONE_QUERY, true))
    expect(page.text()).toBe('10: phone true, sideways false, dockable true, aside false')
    await page.unmount()
    expect(s.count).toEqual({ added: 4, removed: 4 })
  })
})
