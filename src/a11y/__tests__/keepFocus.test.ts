// Focus stays on the control just used: when a panel's redraw takes the focused control away and
// puts a new one in its place, focus goes to that one (src/a11y/keepFocus.ts). Which one it is.

import { describe, expect, it } from 'vitest'
import { sameControl, type ControlMark } from '../keepFocus'

const m = (scope: string, tag: string, name: string, nth = 0): ControlMark => ({ scope, tag, name, nth })

describe('the same control, after a redraw', () => {
  const panel = [
    m('Ground', 'SELECT', 'Edges'),
    m('Ground', 'SELECT', 'Edges', 1),
    m('Ground', 'SELECT', 'Cut slope'),
    m('Ground', 'SELECT', 'Fill slope'),
    m('Selection', 'SELECT', 'Cut slope'),
  ]

  it('is the one in the same panel, of the same kind and name', () => {
    expect(sameControl(m('Ground', 'SELECT', 'Cut slope'), panel)).toBe(2)
    expect(sameControl(m('Ground', 'SELECT', 'Fill slope'), panel)).toBe(3)
  })

  it('is the same one of several with one name (the second pad’s Edges)', () => {
    expect(sameControl(m('Ground', 'SELECT', 'Edges', 1), panel)).toBe(1)
  })

  it('is none when it went for good, or has no name to know it by', () => {
    expect(sameControl(m('Ground', 'SELECT', 'Edges', 2), panel)).toBe(-1)
    expect(sameControl(m('Levels', 'SELECT', 'Cut slope'), panel)).toBe(-1)
    expect(sameControl(m('Ground', 'INPUT', 'Cut slope'), panel)).toBe(-1)
    expect(sameControl(m('Ground', 'SELECT', ''), [m('Ground', 'SELECT', '')])).toBe(-1)
  })
})
