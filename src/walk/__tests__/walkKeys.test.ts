// Walk-through's keys and words: which key walks which way, and the hint reworded for a finger.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { shortcutAllowed } from '../../nav/keys'
import { forTouch } from '../../phone/words'
import { WALK_HINT } from '../WalkPanel'
import { DEFAULT_VIEW } from '../../lib/storage'
import { held, padPress, taps, useWalk, walkingView, walkMove } from '../walkStore'

afterEach(() => useWalk.setState({ active: false }))

describe('walking keys', () => {
  it('walks with the arrows and W A S D, steps sideways, and turns with Q and E', () => {
    expect(['ArrowUp', 'w', 'W', 'ArrowDown', 's', 'ArrowLeft', 'a', 'ArrowRight', 'd', 'q', 'e'].map(walkMove)).toEqual([
      'forward',
      'forward',
      'forward',
      'back',
      'back',
      'left',
      'left',
      'right',
      'right',
      'turnLeft',
      'turnRight',
    ])
    expect(['r', 'Enter', ' ', 'Escape', 'PageUp'].map(walkMove)).toEqual([null, null, null, null, null])
  })

  it('takes the plain keys from the other shortcuts while it is on, and gives them back after', () => {
    const press = { key: 'w', ctrlKey: false, metaKey: false, target: null }
    // The page's own scene: no dialog open, nothing tabbed to.
    expect(shortcutAllowed(press)).toBe(true)
    useWalk.getState().set({ active: true })
    expect(shortcutAllowed(press)).toBe(false)
    expect(shortcutAllowed({ ...press, key: 'Escape' })).toBe(true)
    useWalk.getState().set({ active: false })
    expect(shortcutAllowed(press)).toBe(true)
  })
})

describe('the on-screen arrows (journey-29)', () => {
  afterEach(() => {
    vi.useRealTimers()
    held.clear()
    taps.length = 0
  })

  it('takes one set step for a quick tap, as a key press on the button does', () => {
    vi.useFakeTimers()
    const p = padPress('turnLeft')
    p.down()
    vi.advanceTimersByTime(90)
    expect(held.size).toBe(0)
    p.up()
    // The browser says the capture is lost straight after: still one tap.
    p.cancel()
    vi.advanceTimersByTime(1000)
    expect(taps).toEqual(['turnLeft'])
    expect(held.size).toBe(0)
  })

  it('keeps going while held, and stops when let go, with no extra step', () => {
    vi.useFakeTimers()
    const p = padPress('forward')
    p.down()
    vi.advanceTimersByTime(600)
    expect([...held]).toEqual(['forward'])
    p.up()
    expect(held.size).toBe(0)
    expect(taps).toEqual([])
  })

  it('does nothing for a press the system takes away', () => {
    vi.useFakeTimers()
    const p = padPress('back')
    p.down()
    p.cancel()
    vi.advanceTimersByTime(1000)
    expect(taps).toEqual([])
    expect(held.size).toBe(0)
  })
})

describe('what shows while walking (3d-19)', () => {
  it('is the house and all its levels, whatever Show leaves off, and Show’s own choices after', () => {
    const off = { ...DEFAULT_VIEW, showHouse: false, hiddenLevels: ['up'], showFurniture: false }
    expect(walkingView(off, true)).toEqual({ ...off, showHouse: true, hiddenLevels: [] })
    expect(walkingView(off, false)).toBe(off)
    expect(walkingView(DEFAULT_VIEW, true)).toBe(DEFAULT_VIEW)
  })
})

describe('the walk-through hint', () => {
  it('says tap, and leaves out the keys and the wheel, on a touch screen', () => {
    expect(forTouch(WALK_HINT, false)).toBe(WALK_HINT)
    expect(forTouch(WALK_HINT, true)).toBe('Drag to look round. Tap the floor to walk there.')
  })
})
