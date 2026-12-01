// When the 3D view may stop drawing (src/look/RestWhenIdle.tsx).

import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { differs, mayRest, REST_AFTER_FRAMES, REST_AFTER_MS, REST_FRAMES_AFTER_MS, stirs } from '../rest'

describe('resting the 3D view', () => {
  it('rests only once nothing has stirred for a moment', () => {
    expect(mayRest(1000, 1000)).toBe(false)
    expect(mayRest(1000 + REST_AFTER_MS, 1000)).toBe(false)
    expect(mayRest(1001 + REST_AFTER_MS, 1000)).toBe(true)
  })

  it('rests sooner once the camera has stayed still for a few frames, as on a computer that draws slowly', () => {
    const t = 1000 + REST_FRAMES_AFTER_MS + 1
    expect(mayRest(t, 1000, REST_AFTER_FRAMES - 1)).toBe(false)
    expect(mayRest(t, 1000, REST_AFTER_FRAMES)).toBe(true)
    // …but not before a move asked for has had its moment to start.
    expect(mayRest(1000 + REST_FRAMES_AFTER_MS, 1000, 10)).toBe(false)
  })

  it('wakes only for a press, a touch, the wheel or a drag on the view itself', () => {
    for (const type of ['pointerdown', 'wheel', 'touchstart']) {
      expect(stirs(type, true), type).toBe(true)
      // A click in a panel, or typing, draws nothing new (audit: every click took seconds with 3D showing).
      expect(stirs(type, false), type).toBe(false)
    }
    expect(stirs('pointermove', true, 0)).toBe(false)
    expect(stirs('pointermove', true, 1)).toBe(true)
    expect(stirs('keydown', true)).toBe(false)
    expect(stirs('resize', false)).toBe(false)
  })

  it('counts a camera as moved by anything that could show, and not by the tail of the orbit easing', () => {
    const a = new THREE.Matrix4().makeTranslation(10, 5, -20)
    expect(differs(a, a.clone())).toBe(false)
    expect(differs(a, new THREE.Matrix4().makeTranslation(10, 5, -20 + 1e-7))).toBe(false)
    expect(differs(a, new THREE.Matrix4().makeTranslation(10, 5.001, -20))).toBe(true)
    expect(differs(new THREE.Matrix4(), new THREE.Matrix4().makeRotationY(0.001))).toBe(true)
  })
})
