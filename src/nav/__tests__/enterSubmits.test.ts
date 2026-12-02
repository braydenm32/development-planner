// Enter in a small form's choice or box presses its one obvious button; elsewhere it's left alone.

import { describe, expect, it, vi } from 'vitest'
import type { KeyboardEvent } from 'react'
import { enterSubmits } from '../enterSubmits'

function press(target: { tagName: string; type?: string }, primary: { disabled?: boolean } | null, key = 'Enter', mods: Partial<Record<'shiftKey' | 'ctrlKey', boolean>> = {}) {
  const click = vi.fn()
  const preventDefault = vi.fn()
  const sheet = { querySelector: () => (primary && !primary.disabled ? { click } : null) }
  const e = { key, ...mods, nativeEvent: { isComposing: false }, defaultPrevented: false, target, currentTarget: sheet, preventDefault } as unknown as KeyboardEvent<HTMLElement>
  enterSubmits(e)
  return { clicked: click.mock.calls.length > 0, prevented: preventDefault.mock.calls.length > 0 }
}

describe('Enter in a small form', () => {
  it('presses its primary button from a choice or a box', () => {
    expect(press({ tagName: 'INPUT', type: 'radio' }, {})).toEqual({ clicked: true, prevented: true })
    expect(press({ tagName: 'INPUT', type: 'checkbox' }, {}).clicked).toBe(true)
    expect(press({ tagName: 'INPUT', type: 'text' }, {}).clicked).toBe(true)
  })

  it('leaves buttons, lists, other keys and a button that can’t be pressed alone', () => {
    expect(press({ tagName: 'BUTTON' }, {}).clicked).toBe(false)
    expect(press({ tagName: 'SELECT' }, {}).clicked).toBe(false)
    expect(press({ tagName: 'TEXTAREA' }, {}).clicked).toBe(false)
    expect(press({ tagName: 'INPUT', type: 'file' }, {}).clicked).toBe(false)
    expect(press({ tagName: 'INPUT', type: 'radio' }, {}, ' ').clicked).toBe(false)
    expect(press({ tagName: 'INPUT', type: 'radio' }, {}, 'Enter', { shiftKey: true }).clicked).toBe(false)
    expect(press({ tagName: 'INPUT', type: 'radio' }, { disabled: true })).toEqual({ clicked: false, prevented: false })
  })
})
