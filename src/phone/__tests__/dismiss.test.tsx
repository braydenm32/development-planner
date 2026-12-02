// nav-phone-05: a small popover (the Key, the level menu) closes on a tap outside it or on Escape,
// and keeps the same two page listeners while its owner re-renders, as the plan editor does on
// every pointer move, though it is handed a new close each time.

import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fakePage, fakePages, FakeNode } from '../../__tests__/fakePage'
import { useDismiss } from '../useDismiss'

type Heard = (e: { key?: string; target?: unknown }) => void

/** The page's own listeners, counted as they are added and removed. */
function page() {
  const heard = new Map<string, Heard>()
  const count = { added: 0, removed: 0 }
  vi.stubGlobal('document', {
    addEventListener: (type: string, fn: Heard) => {
      count.added++
      heard.set(type, fn)
    },
    removeEventListener: (type: string) => {
      count.removed++
      heard.delete(type)
    },
  })
  return { heard, count }
}

function Popover({ open, close }: { open: boolean; close: () => void }) {
  const ref = useDismiss(open, close)
  return (
    <div ref={ref}>
      <span>{open ? 'open' : 'shut'}</span>
    </div>
  )
}

describe('a small popover’s way out', () => {
  fakePages()

  it('keeps its listeners while its owner re-renders, and closes with the latest close', async () => {
    const doc = page()
    const closed: number[] = []
    const p = fakePage()
    await p.render(<Popover open close={() => closed.push(0)} />)
    expect(doc.count).toEqual({ added: 2, removed: 0 })
    for (let move = 1; move <= 10; move++) await p.render(<Popover open close={() => closed.push(move)} />)
    expect(doc.count).toEqual({ added: 2, removed: 0 })
    await act(() => doc.heard.get('keydown')!({ key: 'Escape' }))
    expect(closed).toEqual([10])
  })

  it('closes on a tap outside it, not inside, and lets go of the page once shut', async () => {
    const doc = page()
    const closed: string[] = []
    const p = fakePage()
    await p.render(<Popover open close={() => closed.push('closed')} />)
    await act(() => doc.heard.get('pointerdown')!({ target: p.box.firstChild?.firstChild }))
    expect(closed).toEqual([])
    await act(() => doc.heard.get('pointerdown')!({ target: new FakeNode(1, 'DIV', null) }))
    expect(closed).toEqual(['closed'])
    await act(() => doc.heard.get('keydown')!({ key: 'a' }))
    expect(closed).toEqual(['closed'])
    await p.render(<Popover open={false} close={() => closed.push('closed')} />)
    expect(doc.count).toEqual({ added: 2, removed: 2 })
  })
})
