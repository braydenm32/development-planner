// The retaining wall card's own number boxes read what was typed as every Num does: "1,2" is 1.2,
// a value out of range stays in the box in red with the reason, and Esc goes back to the card.

import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fakePage, fakePages, type FakeNode } from '../../__tests__/fakePage'
import { LevelBox, NumberBox } from '../RetainingBoxes'

type On = { onFocus: (e: object) => void; onBlur: () => void; onChange: (e: object) => void; onKeyDown: (e: object) => void }
type Input = FakeNode & { select: () => void; blur: () => void; parentElement?: object }

describe('the retaining wall card’s number boxes (panels-03)', () => {
  fakePages()
  /** The wall's height box (metres, 0.05 to 10), or an RL box, mounted as the card has it. */
  function mount(box: 'height' | 'level', value: number | undefined = 1) {
    const page = fakePage()
    const onCommit = vi.fn()
    page.render(
      box === 'height' ? (
        <NumberBox label="Height" value={value} decimals={2} unit="m" min={0.05} max={10} onCommit={onCommit} />
      ) : (
        <LevelBox label="Top of wall RL" value={value} placeholder="follows ground" onCommit={onCommit} />
      ),
    )
    const input = page.box.all().find(n => n.nodeName === 'INPUT') as Input
    input.select = vi.fn()
    input.blur = vi.fn()
    const on = () => {
      const key = Object.keys(input).find(k => k.startsWith('__reactProps$'))!
      return (input as unknown as Record<string, On>)[key]
    }
    const field = page.box.all().find(n => n.nodeName === 'SPAN')!
    const type = (text: string) => {
      act(() => on().onFocus({ target: input }))
      act(() => on().onChange({ target: { value: text } }))
    }
    const leave = () => act(() => on().onBlur())
    const key = (k: string) => act(() => on().onKeyDown({ key: k, target: input }))
    return { page, input, field, onCommit, type, leave, key, value: () => (input as unknown as { value: string }).value }
  }

  it('reads a decimal comma as a point: 1,2 is 1.2 m, not 1', () => {
    const { type, leave, onCommit } = mount('height')
    type('1,2')
    leave()
    expect(onCommit).toHaveBeenCalledWith(1.2)
  })

  it('reads an RL typed with a decimal comma: 52,125 is RL 52.125', () => {
    const { type, leave, onCommit } = mount('level', 50)
    type('52,125')
    leave()
    expect(onCommit).toHaveBeenCalledWith(52.125)
  })

  it('keeps a height out of range in the box, in red with the range, and changes nothing', () => {
    const { type, leave, onCommit, page, field, input, value } = mount('height')
    // Bare millimetres in a metres box are read as metres, as in every other metres box.
    type('1200')
    leave()
    expect(onCommit).not.toHaveBeenCalled()
    expect(value()).toBe('1200')
    expect(page.text()).toContain('Max 10 m')
    expect(field.attributes.class).toContain('invalid')
    expect(input.attributes['aria-invalid']).toBe('true')
  })

  it('says why on Enter and keeps the cursor in the box', () => {
    const { type, key, onCommit, page, input } = mount('height')
    type('0')
    expect(page.text()).not.toContain('Min')
    key('Enter')
    expect(page.text()).toContain('Min 0.05 m')
    expect(input.blur).not.toHaveBeenCalled()
    expect(onCommit).not.toHaveBeenCalled()
  })

  it('still takes an emptied RL box as natural ground', () => {
    const { type, leave, onCommit } = mount('level', 50)
    type('')
    leave()
    expect(onCommit).toHaveBeenCalledWith(undefined)
  })

  it('Esc puts the value back and goes to the card, not the page', () => {
    const { type, key, leave, onCommit, input, value } = mount('height')
    const card = { tabIndex: -1, hasAttribute: () => true, focus: vi.fn() }
    input.parentElement = { closest: () => card }
    type('3')
    key('Escape')
    expect(card.focus).toHaveBeenCalled()
    expect(input.blur).not.toHaveBeenCalled()
    // Focus going to the card leaves the box.
    leave()
    expect(onCommit).not.toHaveBeenCalled()
    expect(value()).toBe('1.00')
  })
})
