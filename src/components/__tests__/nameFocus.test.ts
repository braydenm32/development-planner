// The Room tool's click on a room asks for its name only when nobody has named it yet: a named
// room leaves the keyboard alone, so the next shortcut key picks a tool and doesn't replace the name.

import { beforeEach, describe, expect, it } from 'vitest'
import { askNameIfUnnamed, useNameAsk } from '../nameFocus'

beforeEach(() => useNameAsk.setState({ id: null, n: 0 }))

describe('the Room tool asking for a name', () => {
  it('asks for one a room still called "Room 3", or blank', () => {
    expect(askNameIfUnnamed({ id: 'r3', name: 'Room 3' }, false)).toBe(true)
    expect(useNameAsk.getState()).toEqual({ id: 'r3', n: 1 })
    expect(askNameIfUnnamed({ id: 'r4', name: ' ' }, false)).toBe(true)
    expect(useNameAsk.getState()).toEqual({ id: 'r4', n: 2 })
  })

  it('leaves a named or typed room alone, so the Name box doesn’t take the keyboard', () => {
    expect(askNameIfUnnamed({ id: 'k', name: 'Kitchen' }, false)).toBe(false)
    expect(askNameIfUnnamed({ id: 'b', name: 'Bedroom 2', type: 'bedroom' }, false)).toBe(false)
    // A "Room 3" that has been given a type is named by it.
    expect(askNameIfUnnamed({ id: 'r', name: 'Room 3', type: 'bedroom' }, false)).toBe(false)
    expect(useNameAsk.getState()).toEqual({ id: null, n: 0 })
  })

  it('never asks on a phone, or for no room', () => {
    expect(askNameIfUnnamed({ id: 'r3', name: 'Room 3' }, true)).toBe(false)
    expect(askNameIfUnnamed(undefined, false)).toBe(false)
    expect(useNameAsk.getState().n).toBe(0)
  })
})
