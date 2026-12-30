// The aerial map from the keyboard (AX-29): arrows move it, + and − zoom, Enter picks the lot
// under the cross, and the words a screen reader hears as it moves.

import { describe, expect, it } from 'vitest'
import { crossWords, lotAt, lotsViewKey, mapKey, mapWheel, newWheelMemo, PAN_STEP, pinchView, TILE } from '../keys'
import { tileXY, type LonLat } from '../geo'
import type { Lot } from '../services'

// Two made-up lots side by side.
const lot = (id: string, w: number): Lot => ({
  id,
  label: `Lot ${id} DP0000`,
  ring: [
    [w, -34.001],
    [w + 0.001, -34.001],
    [w + 0.001, -34],
    [w, -34],
  ],
})
const lots = [lot('1', 150), lot('2', 150.001)]

describe('keys on the map', () => {
  it('moves with the arrow keys, further with Shift', () => {
    expect(mapKey('ArrowLeft')).toEqual({ pan: [-PAN_STEP, 0] })
    expect(mapKey('ArrowDown')).toEqual({ pan: [0, PAN_STEP] })
    expect(mapKey('ArrowUp', true)).toEqual({ pan: [0, -PAN_STEP * 3] })
  })

  it('zooms with + and −, on either key of the pair', () => {
    expect(mapKey('+')).toEqual({ zoom: 1 })
    expect(mapKey('=')).toEqual({ zoom: 1 })
    expect(mapKey('-')).toEqual({ zoom: -1 })
  })

  it('picks with Enter or Space, and leaves Tab, Esc and letters to the page', () => {
    expect(mapKey('Enter')).toEqual({ pick: true })
    expect(mapKey(' ')).toEqual({ pick: true })
    for (const k of ['Tab', 'Escape', 'w', '?']) expect(mapKey(k)).toBeNull()
  })
})

describe('the lot under the cross', () => {
  it('is the lot the middle of the map is over', () => {
    expect(lotAt([150.0015, -34.0005], lots)?.id).toBe('2')
    expect(lotAt([150.0005, -34.0005], lots)?.id).toBe('1')
    expect(lotAt([149.9, -34.0005], lots)).toBeNull()
  })

  it('is read out by name, with what Enter does', () => {
    expect(crossWords(lots[0], true)).toBe('Lot 1 DP0000 is under the cross. Enter picks it.')
    expect(crossWords(null, true)).toBe('No lot under the cross.')
    expect(crossWords(null, false)).toBe('Zoom in to see the lots.')
  })
})

describe('the wheel on the map', () => {
  const ev = (deltaY: number, timeStamp: number, o: { deltaX?: number; deltaMode?: number; ctrlKey?: boolean } = {}) => ({ deltaX: 0, deltaMode: 0, ctrlKey: false, ...o, deltaY, timeStamp })

  it('moves the map with a sideways or two-finger scroll, and doesn’t zoom out', () => {
    const m = newWheelMemo()
    // Before, a sideways swipe (deltaY 0) zoomed out a level an event.
    expect(mapWheel(ev(0, 0, { deltaX: 30 }), m)).toEqual({ pan: [30, 0] })
    // The same gesture running straight on is still a move.
    expect(mapWheel(ev(12, 16), m)).toEqual({ pan: [0, 12] })
  })

  it('zooms one level a notch of a mouse wheel, in or out', () => {
    const m = newWheelMemo()
    expect(mapWheel(ev(-100, 1000), m)).toEqual({ zoom: 1 })
    expect(mapWheel(ev(120, 1100), m)).toEqual({ zoom: -1 })
    // Firefox counts in lines, three a notch.
    expect(mapWheel(ev(-3, 1200, { deltaMode: 1 }), m)).toEqual({ zoom: 1 })
  })

  it('adds up a trackpad’s or a pinch’s small steps to a level, instead of a level each', () => {
    const m = newWheelMemo()
    const got = [-20, -20, -20, -20, -20].map((d, i) => mapWheel(ev(d, 2000 + i * 16, { ctrlKey: true }), m))
    // Before, each of the five was a whole level.
    expect(got).toEqual([null, null, null, null, { zoom: 1 }])
    // A pause, or a turn the other way, starts the count afresh.
    expect(mapWheel(ev(-60, 3000, { ctrlKey: true }), m)).toBeNull()
    expect(mapWheel(ev(-60, 3500, { ctrlKey: true }), m)).toBeNull()
    expect(mapWheel(ev(60, 3516, { ctrlKey: true }), m)).toBeNull()
    expect(mapWheel(ev(60, 3532, { ctrlKey: true }), m)).toEqual({ zoom: -1 })
  })
})

describe('the lots in view', () => {
  it('are fetched again when the map changes height alone, as when it moves, zooms or widens', () => {
    const view = { zoom: 18, center: [150.893, -34.425] as [number, number] }
    const key = lotsViewKey(view, 800, 600)
    expect(lotsViewKey(view, 800, 600)).toBe(key)
    // Before, a taller map kept the key, so the strip it added had no lots to click.
    expect(lotsViewKey(view, 800, 760)).not.toBe(key)
    expect(lotsViewKey(view, 900, 600)).not.toBe(key)
    expect(lotsViewKey({ ...view, zoom: 19 }, 800, 600)).not.toBe(key)
  })
})

describe('two fingers on the map', () => {
  const spot: LonLat = [150.8931, -34.4248]
  const from = { zoom: 17, apart: 100, spot }
  const now = { apart: 100, mid: [120, 80] as [number, number], zoom: 17, width: 300, height: 200 }
  /** Where a spot is drawn on the map, in pixels. */
  const at = (v: { center: LonLat; zoom: number }) => {
    const [x, y] = tileXY(spot, v.zoom)
    const [cx, cy] = tileXY(v.center, v.zoom)
    return [(x - cx) * TILE + now.width / 2, (y - cy) * TILE + now.height / 2]
  }

  it('zooms in as they spread and out as they close, with what is between them staying there', () => {
    for (const [apart, zoom] of [[100, 17], [130, 17], [200, 18], [400, 19], [5000, 20], [50, 16], [2, 15]]) {
      const v = pinchView(from, { ...now, apart })
      expect(v.zoom).toBe(zoom)
      expect(at(v)[0]).toBeCloseTo(120, 3)
      expect(at(v)[1]).toBeCloseTo(80, 3)
    }
  })

  it('keeps the level it has stepped to while the fingers tremble half way', () => {
    expect(pinchView(from, { ...now, apart: 145 }).zoom).toBe(17)
    expect(pinchView(from, { ...now, apart: 145, zoom: 18 }).zoom).toBe(18)
  })
})
