// Present: stepping through the camera spots by key and swipe, and where Front and Aerial stand.

import { beforeEach, describe, expect, it } from 'vitest'
import { AERIAL_ELEVATION, FRONT_ELEVATION, presetPose, type Frame } from '../../phone/camera'
import { presentKey, SPOTS, stepSpot, swipeStep } from '../spots'
import { usePresent } from '../store'

describe('the camera spots', () => {
  it('are front, street, back and aerial, each a camera preset', () => {
    expect(SPOTS.map(s => s.id)).toEqual(['front', 'street', 'back', 'aerial'])
    // Street view stays put; the rest turn slowly round the house.
    expect(SPOTS.filter(s => !s.orbits).map(s => s.id)).toEqual(['street'])
  })
  it('go round and round', () => {
    expect(stepSpot(0, 1)).toBe(1)
    expect(stepSpot(3, 1)).toBe(0)
    expect(stepSpot(0, -1)).toBe(3)
    expect(stepSpot(2, -5)).toBe(1)
  })
})

describe('keys while presenting', () => {
  it('arrows, Page keys and Space step; Home, End and numbers jump; Esc leaves', () => {
    expect(presentKey('ArrowRight')).toEqual({ step: 1 })
    expect(presentKey(' ')).toEqual({ step: 1 })
    expect(presentKey('PageDown')).toEqual({ step: 1 })
    expect(presentKey('ArrowLeft')).toEqual({ step: -1 })
    expect(presentKey('PageUp')).toEqual({ step: -1 })
    expect(presentKey('Home')).toEqual({ to: 0 })
    expect(presentKey('End')).toEqual({ to: SPOTS.length - 1 })
    expect(presentKey('2')).toEqual({ to: 1 })
    expect(presentKey('Escape')).toEqual({ leave: true })
  })
  it('leaves zoom and anything else to the view', () => {
    expect(presentKey('+')).toBeNull()
    expect(presentKey('-')).toBeNull()
    expect(presentKey('9')).toBeNull()
    expect(presentKey('0')).toBeNull()
    expect(presentKey('a')).toBeNull()
  })
})

describe('swipes', () => {
  it('a quick sideways swipe to the left moves on, to the right goes back', () => {
    expect(swipeStep(-120, 10, 300)).toBe(1)
    expect(swipeStep(120, -10, 300)).toBe(-1)
  })
  it('a short, slow or mostly up-and-down drag is not a swipe', () => {
    expect(swipeStep(-30, 0, 200)).toBe(0)
    expect(swipeStep(-200, 0, 2000)).toBe(0)
    expect(swipeStep(-100, 90, 200)).toBe(0)
  })
})

describe('the store', () => {
  beforeEach(() => usePresent.setState({ on: false, spot: 0, n: 0 }))
  it('starts at the front and steps on; going to a spot again still moves the camera', () => {
    usePresent.getState().step(1)
    usePresent.getState().start()
    expect(usePresent.getState()).toMatchObject({ on: true, spot: 0 })
    usePresent.getState().step(-1)
    expect(usePresent.getState().spot).toBe(3)
    const n = usePresent.getState().n
    usePresent.getState().goTo(3)
    expect(usePresent.getState().n).toBe(n + 1)
    usePresent.getState().goTo(99)
    expect(usePresent.getState().spot).toBe(3)
    usePresent.getState().stop()
    expect(usePresent.getState().on).toBe(false)
  })
})

describe('Front and Aerial', () => {
  // A house 10 m across at the origin, the street to the south (bearing 180°: +z in the scene).
  const frame: Frame = { target: [0, 2, 0], radius: 8, blockRadius: 25, street: 180 }
  const angle = (p: { position: number[]; target: number[] }) => {
    const d = p.position.map((v, i) => v - p.target[i])
    return (Math.atan2(d[1], Math.hypot(d[0], d[2])) * 180) / Math.PI
  }
  it('Front stands square on to the street, a little above eye height', () => {
    const p = presetPose('front', frame, 40, 1.6)
    expect(p.position[0]).toBeCloseTo(0)
    expect(p.position[2]).toBeGreaterThan(0)
    expect(angle(p)).toBeCloseTo(FRONT_ELEVATION)
  })
  it('Aerial looks down from high over a front corner, further out than Front', () => {
    const a = presetPose('aerial', frame, 40, 1.6)
    const f = presetPose('front', frame, 40, 1.6)
    expect(angle(a)).toBeCloseTo(AERIAL_ELEVATION)
    expect(Math.abs(a.position[0])).toBeGreaterThan(1)
    expect(a.position[2]).toBeGreaterThan(0)
    const dist = (p: typeof a) => Math.hypot(...p.position.map((v, i) => v - p.target[i]))
    expect(dist(a)).toBeGreaterThan(dist(f))
  })
})
