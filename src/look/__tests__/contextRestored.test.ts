// When the graphics card gives a dropped 3D view back: a resting view draws again, and the sky's
// reflection is made again. Listened for on the canvas, and let go of with the view. Mounted in a
// react-three-fiber root with no canvas, as the model download does (src/export/model3d.ts).

import '../../lib/threeConsole'
import { createRoot, type RootState } from '@react-three/fiber'
import { createElement as h } from 'react'
import type * as THREE from 'three'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { onContextRestored, useRestores } from '../contextRestored'
import { RestWhenIdle } from '../RestWhenIdle'

const tick = () => new Promise(r => setTimeout(r, 0))
const restore = (canvas: EventTarget) => canvas.dispatchEvent(new Event('webglcontextrestored'))

/** A root whose renderer draws nothing, on a stand-in canvas. */
async function mount(canvas: EventTarget, el: Parameters<ReturnType<typeof createRoot>['render']>[0]) {
  const root = createRoot({} as HTMLCanvasElement)
  await root.configure({
    gl: { domElement: canvas, render() {}, setSize() {}, setPixelRatio() {}, dispose() {}, shadowMap: {} } as unknown as THREE.WebGLRenderer,
    size: { width: 100, height: 100, top: 0, left: 0 },
    dpr: 1,
    frameloop: 'never',
  })
  const store = root.render(el)
  await tick()
  return { root, store }
}

beforeAll(() => {
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => {})
})
afterAll(() => vi.unstubAllGlobals())

describe('a 3D view given back by the graphics card', () => {
  it('is listened for until let go of', () => {
    const canvas = new EventTarget()
    const fn = vi.fn()
    const stop = onContextRestored(canvas, fn)
    restore(canvas)
    expect(fn).toHaveBeenCalledTimes(1)
    stop()
    restore(canvas)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('draws a resting view again, and stops listening when the view goes', async () => {
    const canvas = new EventTarget()
    const { root, store } = await mount(canvas, h(RestWhenIdle))
    const invalidate = vi.fn()
    store.setState({ invalidate } as Partial<RootState>)
    await tick()
    invalidate.mockClear()
    restore(canvas)
    expect(invalidate).toHaveBeenCalledTimes(1)
    root.unmount()
    await tick()
    restore(canvas)
    expect(invalidate).toHaveBeenCalledTimes(1)
  })

  it('gives the sky a new key, so its reflection is made again', async () => {
    const canvas = new EventTarget()
    const keys: number[] = []
    const Probe = () => {
      keys.push(useRestores(canvas))
      return null
    }
    const { root } = await mount(canvas, h(Probe))
    restore(canvas)
    await tick()
    restore(canvas)
    await tick()
    expect([...new Set(keys)]).toEqual([0, 1, 2])
    root.unmount()
    await tick()
  })
})
