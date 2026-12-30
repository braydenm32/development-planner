// A wheel, a trackpad or a pinch over the plan (src/planedit/useGlide.ts): the plan as drawn is moved as a
// picture and drawn afresh once, when it stops, however slowly the moves come in; one that runs its
// picture out is drawn on the way, but never so often that it is mostly drawing. Made-up block and house only.

import { act } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakePages, type FakeNode } from '../../__tests__/fakePage'
import { house } from '../../phone/__tests__/block'
import { usePlan } from '../../plan/store'
import { loadParts } from '../../shell/lazily'
import { canvasPage, heard, mount, pointer } from './planPage'

const wallPath = (svg: FakeNode) => svg.all().find(x => x.nodeName === 'path' && /^wall external/.test(x.attributes.class ?? ''))!.attributes.d
const points = (d: string) => [...d.matchAll(/(-?[\d.]+)[ ,]+(-?[\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])])
const width = (d: string) => Math.max(...points(d).map(p => p[0])) - Math.min(...points(d).map(p => p[0]))

describe('the plan moved by a wheel or trackpad', () => {
  fakePages()
  beforeAll(() => loadParts())
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })
  let t = 0
  /** How long each fresh drawing keeps the page busy (ms). */
  let drawing = 0
  beforeEach(() => {
    canvasPage()
    t = 10_000
    drawing = 0
    vi.spyOn(performance, 'now').mockImplementation(() => t)
    vi.stubGlobal('requestAnimationFrame', (fn: () => void) => setTimeout(fn, 16))
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id))
    vi.stubGlobal('navigator', { maxTouchPoints: 0 })
    usePlan.getState().load(house())
    usePlan.getState().select(null)
  })

  /** The plan, with its drawings counted as time goes by. */
  async function open() {
    const { svg, on } = await mount()
    const seen = { drawings: 0 }
    let was = wallPath(svg)
    const look = () => {
      const now = wallPath(svg)
      if (now === was) return
      was = now
      seen.drawings++
      t += drawing
    }
    const wait = (ms: number) => {
      for (const end = t + ms; t < end; ) {
        t += 4
        act(() => void vi.advanceTimersByTime(4))
        look()
      }
    }
    const send = (type: string, e: object) => {
      const { defaultPrevented } = act2(() => {
        const ev = { type, deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, clientX: 400, clientY: 300, timeStamp: t, defaultPrevented: false, preventDefault() { this.defaultPrevented = true }, ...e }
        heard.get(svg)!.get(type)!(ev)
        return ev
      })
      look()
      return defaultPrevented
    }
    wait(1000)
    seen.drawings = 0
    return { svg, on, seen, wait, send }
  }
  const act2 = <T,>(work: () => T): T => {
    let out!: T
    act(() => void (out = work()))
    return out
  }

  it('is drawn once for a pan, when it stops, though the moves come in slowly', async () => {
    drawing = 100
    const { svg, seen, wait, send } = await open()
    const [x0] = points(wallPath(svg))[0]
    // Each move takes this computer a tenth of a second and more to come in.
    for (let i = 0; i < 20; i++) {
      send('wheel', { deltaX: 6, deltaY: 3 })
      wait(i ? 130 : 60)
    }
    expect(seen.drawings).toBe(0)
    wait(1000)
    expect(seen.drawings).toBe(1)
    expect(points(wallPath(svg))[0][0]).toBeCloseTo(x0 - 120, 1)
  })

  it('learns from a drawing made too soon, and makes one more at the end', async () => {
    drawing = 100
    const { seen, wait, send } = await open()
    for (let i = 0; i < 20; i++) {
      send('wheel', { deltaX: 6, deltaY: 3 })
      wait(200)
    }
    expect(seen.drawings).toBe(1)
    wait(1000)
    expect(seen.drawings).toBe(2)
  })

  it('isn’t drawn for each move on a computer that takes most of a second to draw it', async () => {
    drawing = 900
    const { seen, wait, send } = await open()
    for (let i = 0; i < 20; i++) {
      send('wheel', { deltaX: 6, deltaY: 3 })
      wait(200)
    }
    expect(seen.drawings).toBe(1)
    wait(2000)
    expect(seen.drawings).toBe(2)
  })

  it('spends no more than a quarter of a long pan drawing, once its picture runs out', async () => {
    drawing = 100
    const { svg, seen, wait, send } = await open()
    const [x0] = points(wallPath(svg))[0]
    const from = t
    // 120 px a frame, where the picture has 200 px to spare each side.
    for (let i = 0; i < 100; i++) {
      send('wheel', { deltaX: 120, deltaY: 0 })
      wait(16)
    }
    expect(seen.drawings).toBeGreaterThan(2)
    expect((seen.drawings - 1) * drawing).toBeLessThanOrEqual((t - from) / 4)
    wait(1000)
    expect(points(wallPath(svg))[0][0]).toBeCloseTo(x0 - 12_000, 0)
  })

  it('draws what a finger or mouse stops on past the picture’s edge, without waiting for it to let go', async () => {
    drawing = 100
    const { svg, on, seen, wait } = await open()
    const [x0] = points(wallPath(svg))[0]
    act(() => on().onPointerDown({ ...pointer(400, 300), button: 1 }))
    for (const x of [650, 900, 1150]) {
      act(() => on().onPointerMove(pointer(x, 300)))
      wait(16)
    }
    wait(1000)
    expect(seen.drawings).toBeGreaterThan(1)
    expect(points(wallPath(svg))[0][0]).toBeCloseTo(x0 + 750, 0)
  })

  it('zooms with a pinch as WebKit tells of one, scaled as a picture and drawn once at the end', async () => {
    const { svg, seen, wait, send } = await open()
    const was = width(wallPath(svg))
    // Kept from the page, which Safari would zoom whole.
    expect(send('gesturestart', { scale: 1 })).toBe(true)
    for (let i = 1; i <= 10; i++) {
      send('gesturechange', { scale: 1 + i * 0.05 })
      wait(16)
    }
    expect(seen.drawings).toBe(0)
    send('gestureend', { scale: 1.5 })
    wait(20)
    expect(seen.drawings).toBe(1)
    expect(width(wallPath(svg))).toBeCloseTo(was * 1.5, 0)
    wait(1000)
    expect(seen.drawings).toBe(1)
  })

  it('leaves a pinch on a touch screen to the two fingers themselves', async () => {
    vi.stubGlobal('navigator', { maxTouchPoints: 5 })
    const { seen, wait, send } = await open()
    expect(send('gesturestart', { scale: 1 })).toBe(false)
    send('gesturechange', { scale: 2 })
    wait(1000)
    expect(seen.drawings).toBe(0)
  })

  it('isn’t drawn early for a pointer the browser says is where it was', async () => {
    const { on, seen, wait, send } = await open()
    send('wheel', { deltaX: 6, deltaY: 3 })
    act(() => on().onPointerMove(pointer(400, 300)))
    wait(20)
    expect(seen.drawings).toBe(0)
    act(() => on().onPointerMove(pointer(420, 300)))
    wait(20)
    expect(seen.drawings).toBe(1)
  })
})
