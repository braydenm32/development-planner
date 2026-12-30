// Number and text boxes: Enter keeps the value where the cursor is, and a box with nothing typed
// in it leaves Undo to the app.

import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { fakePage, fakePages, type FakeNode } from '../../__tests__/fakePage'
import { settled } from '../fieldKeys'
import { Num, TextField } from '../fields'

describe('a box with nothing typed since its value was kept', () => {
  it('is marked settled, so Ctrl+Z there undoes in the app', () => {
    expect(renderToStaticMarkup(<Num label="Pitch" unit="°" value={22.5} onCommit={() => {}} />)).toContain('data-settled=""')
    expect(renderToStaticMarkup(<TextField label="Name" value="Room 1" onCommit={() => {}} />)).toContain('data-settled=""')
  })

  it('stops being settled once something different is typed', () => {
    expect(settled(null, '22.5')).toBe('')
    expect(settled('22.5', '22.5')).toBe('')
    expect(settled('25', '22.5')).toBeUndefined()
  })
})

describe('a number box whose 0 means nothing is set', () => {
  it('is empty with the words in grey, not a 0 that reads as a limit of zero', () => {
    const html = renderToStaticMarkup(<Num label="LEP floor space ratio" unit=":1" decimals={2} value={0} unset="Not set" onCommit={() => {}} />)
    expect(html).toContain('placeholder="Not set"')
    expect(html).toContain('value=""')
  })

  it('shows a value that is set, and a plain box still shows its 0', () => {
    expect(renderToStaticMarkup(<Num label="LEP floor space ratio" unit=":1" decimals={2} value={0.5} unset="Not set" onCommit={() => {}} />)).toContain('value="0.5"')
    expect(renderToStaticMarkup(<Num label="Sill height" unit="mm" value={0} onCommit={() => {}} />)).toContain('value="0"')
  })
})

describe('Enter in a number box, then another box', () => {
  fakePages()
  /** The box's input, what it selects, and its handlers as React last handed them. */
  function box() {
    const page = fakePage()
    page.render(<Num label="Width" unit="mm" value={900} onCommit={() => {}} />)
    const input = page.box.all().find(n => n.nodeName === 'INPUT')! as FakeNode & { select: () => void }
    input.select = vi.fn()
    type On = { onFocus: () => void; onBlur: () => void; onChange: (e: object) => void; onKeyDown: (e: object) => void }
    const on = () => {
      const key = Object.keys(input).find(k => k.startsWith('__reactProps$'))!
      return (input as unknown as Record<string, On>)[key]
    }
    const focus = (to: FakeNode | null) => ((document as unknown as { activeElement: FakeNode | null }).activeElement = to)
    return { input, on, focus }
  }

  it('leaves the cursor in the next box when nothing was typed (panels-05)', () => {
    const { input, on, focus } = box()
    focus(input)
    act(() => on().onFocus())
    act(() => on().onKeyDown({ key: 'Enter', target: input }))
    // Clicking Height: the cursor is already there as Width is left, and Width must not take it back.
    focus({} as FakeNode)
    act(() => on().onBlur())
    expect(input.select).not.toHaveBeenCalled()
  })

  it('still selects a kept value, ready for the next one', () => {
    const { input, on, focus } = box()
    focus(input)
    act(() => on().onFocus())
    act(() => on().onChange({ target: { value: '950' } }))
    act(() => on().onKeyDown({ key: 'Enter', target: input }))
    expect(input.select).toHaveBeenCalledTimes(1)
  })
})

describe('Esc in a name box', () => {
  fakePages()

  it('leaves the box after Enter has kept the name, so the next tool’s key can’t type over it (draw-05)', () => {
    const page = fakePage()
    const kept: string[] = []
    page.render(<TextField label="Name" value="Lounge" onCommit={v => kept.push(v)} />)
    const input = page.box.all().find(n => n.nodeName === 'INPUT')! as FakeNode & { blur: () => void; closest: () => null }
    type On = { onKeyDown: (e: object) => void }
    const on = () => (input as unknown as Record<string, On>)[Object.keys(input).find(k => k.startsWith('__reactProps$'))!]
    input.blur = vi.fn()
    input.closest = () => null
    act(() => on().onKeyDown({ key: 'Escape', target: input }))
    expect(input.blur).toHaveBeenCalledTimes(1)
    expect(kept).toEqual([])
  })
})
