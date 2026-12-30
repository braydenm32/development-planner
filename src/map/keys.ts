// The aerial map from the keyboard, and without dragging: what each key and the wheel does, the
// lot that sits under the cross in the middle of the map (the one Enter picks), and when the lots
// in view are fetched again.

import { pointInPolygon } from '../lib/geom'
import { wheelPan, type WheelLike } from '../pointer/wheel'
import { tileLonLat, tileXY, type LonLat } from './geo'
import type { Lot } from './services'

export const TILE = 256
export const MIN_ZOOM = 15
export const MAX_ZOOM = 20

/** Pixels the map moves for one arrow key or one press of a move button; Shift moves it further. */
export const PAN_STEP = 80
const PAN_FAR = 240

export type MapKey = { pan: [number, number] } | { zoom: 1 | -1 } | { pick: true }

/** What a key pressed on the map does; null for a key the map leaves alone (Tab, letters, Esc). */
export function mapKey(key: string, shift = false): MapKey | null {
  const d = shift ? PAN_FAR : PAN_STEP
  switch (key) {
    case 'ArrowLeft':
      return { pan: [-d, 0] }
    case 'ArrowRight':
      return { pan: [d, 0] }
    case 'ArrowUp':
      return { pan: [0, -d] }
    case 'ArrowDown':
      return { pan: [0, d] }
    case '+':
    case '=':
      return { zoom: 1 }
    case '-':
    case '_':
      return { zoom: -1 }
    case 'Enter':
    case ' ':
      return { pick: true }
    default:
      return null
  }
}

/**
 * What the lots in view are fetched for: the zoom, the middle and the map's size, both ways. The
 * full-screen map can change height alone (a taller window, a phone's address bar hiding).
 */
export const lotsViewKey = (view: { zoom: number; center: LonLat }, width: number, height: number) =>
  `${view.zoom}|${view.center[0].toFixed(5)}|${view.center[1].toFixed(5)}|${width}|${height}`

/** The lot the middle of the map is over, if any. */
export function lotAt(center: LonLat, lots: Lot[]): Lot | null {
  return lots.find(l => pointInPolygon(center[0], center[1], l.ring)) ?? null
}

/** What a screen reader hears as the map moves under the cross. */
export function crossWords(lot: Lot | null, lotsShown: boolean): string {
  if (!lotsShown) return 'Zoom in to see the lots.'
  return lot ? `${lot.label} is under the cross. Enter picks it.` : 'No lot under the cross.'
}

/** What the wheel has added up so far, kept between its events. */
export interface WheelMemo {
  /** When a two-finger scroll last moved the map (the event's timeStamp, ms). */
  pannedAt: number
  /** Wheel or pinch pixels towards the next zoom level (below 0 is in), and when the last came (ms). */
  zoom: number
  at: number
}

export const newWheelMemo = (): WheelMemo => ({ pannedAt: -Infinity, zoom: 0, at: -Infinity })

/** A wheel's pixels for one zoom level: a mouse wheel's notch (100 to 120 px; three lines in Firefox). */
const ZOOM_PX = 100
/** A pause this long (ms) starts the count to the next level afresh. */
const WHEEL_PAUSE = 300

/**
 * What one wheel event over the map does. Two fingers on a trackpad, or a sideways scroll, move it
 * the way a drag would (src/pointer/wheel.ts tells them apart); a wheel or a pinch zooms one level
 * for each notch's worth added up, so a trackpad's many small events don't each jump a level.
 */
export function mapWheel(e: WheelLike & { timeStamp: number }, memo: WheelMemo, pageHeight = 800): MapKey | null {
  const by = wheelPan(e, e.timeStamp - memo.pannedAt)
  if (by) {
    memo.pannedAt = e.timeStamp
    memo.zoom = 0
    // The map's middle moves the other way from what's under the fingers.
    return { pan: [-by[0] || 0, -by[1] || 0] }
  }
  const px = e.deltaMode === 1 ? (e.deltaY * ZOOM_PX) / 3 : e.deltaMode === 2 ? e.deltaY * pageHeight : e.deltaY
  if (!Number.isFinite(px) || px === 0) return null
  if (e.timeStamp - memo.at > WHEEL_PAUSE || Math.sign(px) !== Math.sign(memo.zoom)) memo.zoom = 0
  memo.at = e.timeStamp
  memo.zoom += px
  if (Math.abs(memo.zoom) < ZOOM_PX) return null
  const zoom = memo.zoom < 0 ? 1 : -1
  memo.zoom = 0
  return { zoom }
}

/** Two fingers put down on the map: how far apart (px), at which zoom, and the spot between them. */
export interface Pinch {
  zoom: number
  apart: number
  spot: LonLat
}

/** How far towards the next zoom level (1 is a whole one) a pinch goes before the map steps to it: over a half, so it doesn't flicker between two. */
const PINCH_STEP = 0.6

/**
 * Where a pinch has the map now: the spot that was between the fingers still between them, and one
 * zoom level in or out each time they are twice as far apart or half (the photo comes in whole levels).
 */
export function pinchView(from: Pinch, now: { apart: number; mid: [number, number]; zoom: number; width: number; height: number }): { center: LonLat; zoom: number } {
  const want = from.zoom + Math.log2(now.apart / from.apart)
  const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.abs(want - now.zoom) >= PINCH_STEP ? Math.round(want) : now.zoom))
  const [x, y] = tileXY(from.spot, zoom)
  return { center: tileLonLat(x + (now.width / 2 - now.mid[0]) / TILE, y + (now.height / 2 - now.mid[1]) / TILE, zoom), zoom }
}
