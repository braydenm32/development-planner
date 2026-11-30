// When the 3D view may stop drawing (src/look/RestWhenIdle.tsx).

import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { differs, mayRest, REST_AFTER_MS } from '../rest'

describe('resting the 3D view', () => {
  it('rests only once nothing has stirred for a moment', () => {
    expect(mayRest(1000, 1000)).toBe(false)
    expect(mayRest(1000 + REST_AFTER_MS, 1000)).toBe(false)
    expect(mayRest(1001 + REST_AFTER_MS, 1000)).toBe(true)
  })

  it('counts a camera as moved by anything that could show, and not by the tail of the orbit easing', () => {
    const a = new THREE.Matrix4().makeTranslation(10, 5, -20)
    expect(differs(a, a.clone())).toBe(false)
    expect(differs(a, new THREE.Matrix4().makeTranslation(10, 5, -20 + 1e-7))).toBe(false)
    expect(differs(a, new THREE.Matrix4().makeTranslation(10, 5.001, -20))).toBe(true)
    expect(differs(new THREE.Matrix4(), new THREE.Matrix4().makeRotationY(0.001))).toBe(true)
  })
})
