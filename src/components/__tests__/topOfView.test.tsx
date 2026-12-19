// More › Which way is up (was Top of view bearing): the list and the bearing box follow the view when it is turned
// somewhere else (North up, the house's turn handle, a section's line-up), and the box reads and
// leaves its bearing as the other number boxes do (panels-09).

import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fakePage, fakePages, type FakeNode } from '../../__tests__/fakePage'
import { OrientationControl } from '../OrientationControl'

type Handlers = { value?: string; onChange: (e: object) => void; onBlur: () => void; onKeyDown: (e: object) => void }
/** What React last handed an element: its props. */
const props = (n: FakeNode) => (n as unknown as Record<string, Handlers>)[Object.keys(n).find(k => k.startsWith('__reactProps$'))!]

/** The control on a page, shown at `up`, with what it asked the view to turn to. */
function control(up: 'house' | number) {
  const page = fakePage()
  const asked: ('house' | number)[] = []
  const show = (v: 'house' | number) => page.render(<OrientationControl value={v} onChange={v => asked.push(v)} />)
  show(up)
  const find = (tag: string) => page.box.all().find(n => n.nodeName === tag)
  return {
    show,
    asked,
    /** What the list shows: a preset's id, or 'custom' for Another bearing…. */
    list: () => props(find('SELECT')!).value,
    /** The bearing box, if it shows. */
    box: () => find('INPUT'),
    pick: (id: string) => act(() => props(find('SELECT')!).onChange({ target: { value: id } })),
    type: (text: string) => act(() => props(find('INPUT')!).onChange({ target: { value: text } })),
    key: (key: string) => act(() => props(find('INPUT')!).onKeyDown({ key, target: find('INPUT') })),
    leave: () => act(() => props(find('INPUT')!).onBlur()),
  }
}

describe('More › Which way is up', () => {
  fakePages()

  it('shows a bearing set elsewhere in its box, not Another bearing… with no box', () => {
    const c = control(0)
    expect(c.list()).toBe('n')
    expect(c.box()).toBeUndefined()
    // A section's line-up turns the view to a bearing that is no preset.
    c.show(37.2)
    expect(c.list()).toBe('custom')
    expect(c.box()!.attributes['data-settled']).toBe('')
  })

  it('goes back to North when North up is pressed after a bearing was typed', () => {
    const c = control('house')
    c.pick('custom')
    expect(c.list()).toBe('custom')
    c.type('30')
    c.leave()
    expect(c.asked).toEqual([30])
    c.show(30)
    expect(c.list()).toBe('custom')
    c.show(0)
    expect(c.list()).toBe('n')
    expect(c.box()).toBeUndefined()
  })

  it('keeps Another bearing… picked at a preset until the view turns', () => {
    const c = control(0)
    c.pick('custom')
    expect(c.list()).toBe('custom')
    expect(c.box()).toBeDefined()
    c.show('house')
    expect(c.list()).toBe('house')
    // Back to North later: North, not the box left from before.
    c.show(0)
    expect(c.list()).toBe('n')
  })

  it('reads the bearing as a number box does, and Esc leaves it as it was', () => {
    const c = control(45)
    c.type('12,5')
    c.leave()
    c.type('400')
    c.leave()
    c.type('north')
    c.leave()
    expect(c.asked).toEqual([12.5, 40])
    c.type('100')
    const blur = vi.fn()
    Object.assign(c.box()!, { blur })
    c.key('Escape')
    expect(blur).toHaveBeenCalledOnce()
    c.leave()
    expect(c.asked).toEqual([12.5, 40])
    expect(c.box()!.attributes['data-settled']).toBe('')
  })
})
