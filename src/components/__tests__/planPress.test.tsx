// A press on the plan, mounted as the app mounts it, with just enough of a page: a value typed in
// the card is kept before the press picks (panels-01), and a press just after a wheel pan is read
// on the plan as it is seen (editor-02). Made-up block and house only.

import { act, type ReactNode } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakePage, fakePages, FakeNode } from '../../__tests__/fakePage'
import { house, loadBlock } from '../../phone/__tests__/block'
import { TouchCanvas, type TouchCanvasInfo } from '../../phone/device'
import { updateWall } from '../../plan/ops'
import { usePlan, type Selection } from '../../plan/store'
import { loadParts } from '../../shell/lazily'
import { PlanEditor } from '../PlanEditor'

const { survey, terrain } = loadBlock()

/** The page's listeners on each element, as the plan adds them (the wheel's). */
const heard = new WeakMap<object, Map<string, (e: unknown) => void>>()

/** What the plan reads of its canvas and the page, besides what the fake page keeps: an 800 × 600 canvas. */
function canvasPage() {
  Object.defineProperty(FakeNode.prototype, 'parentElement', {
    configurable: true,
    get(this: FakeNode) {
      return this.parentNode
    },
  })
  Object.assign(FakeNode.prototype, {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600 }),
    clientWidth: 800,
    clientHeight: 600,
    setPointerCapture() {},
    releasePointerCapture() {},
    hasPointerCapture: () => false,
    closest: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    getAttribute(this: FakeNode, k: string) {
      return this.attributes[k] ?? null
    },
    addEventListener(this: object, type: string, fn: (e: unknown) => void) {
      if (!heard.has(this)) heard.set(this, new Map())
      heard.get(this)!.set(type, fn)
    },
  })
  vi.stubGlobal(
    'ResizeObserver',
    class {
      seen: () => void
      constructor(seen: () => void) {
        this.seen = seen
      }
      observe() {
        this.seen()
      }
      disconnect() {}
    },
  )
  // Nothing waits: the plan's timers (the wheel's glide landing, its settling) go only when a test says.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => {})
  vi.stubGlobal('addEventListener', () => {})
  vi.stubGlobal('removeEventListener', () => {})
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
}

/** The plan editor on the test house, and its canvas (`svg.plan-svg`). */
async function mount(touch: TouchCanvasInfo | null = null) {
  const page = fakePage()
  // Elements with a style, a class list and data, as the plan's own effects use them.
  const doc = page.box.ownerDocument as unknown as Record<string, (...a: string[]) => FakeNode>
  for (const make of ['createElement', 'createElementNS']) {
    const was = doc[make]
    doc[make] = (...a: string[]) =>
      Object.assign(was(...a), { style: { setProperty() {}, removeProperty() {} }, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false } })
  }
  const ui: ReactNode = <PlanEditor survey={survey} terrain={terrain} up="house" onUpChange={() => {}} showGround={false} onShowGroundChange={() => {}} earth={null} />
  page.render(<TouchCanvas.Provider value={touch}>{ui}</TouchCanvas.Provider>)
  // What the plan fetches as it opens comes in.
  await act(async () => {})
  const svg = page.box.all().find(n => n.nodeName === 'svg' && /\bplan-svg\b/.test(n.attributes.class ?? ''))!
  type Handlers = Record<'onPointerDownCapture' | 'onPointerDown' | 'onPointerMove' | 'onPointerUp', (e: object) => void>
  /** The canvas's handlers, as React last handed them. */
  const on = (): Handlers => {
    const key = Object.keys(svg).find(k => k.startsWith('__reactProps$'))!
    return (svg as unknown as Record<string, Handlers>)[key]
  }
  return { page, svg, on }
}

/** A pointer event at a spot on the canvas. */
const pointer = (x: number, y: number, pointerType = 'mouse') => ({
  clientX: x,
  clientY: y,
  pointerId: 1,
  pointerType,
  button: 0,
  buttons: 1,
  shiftKey: false,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  timeStamp: 1000,
  preventDefault() {},
  stopPropagation() {},
})

/** Where a wall of the house is drawn on the canvas: the middle of its outline (px). */
function drawnAt(svg: FakeNode, n: number): [number, number] {
  const d = svg.all().filter(x => x.nodeName === 'path' && /^wall external/.test(x.attributes.class ?? ''))[n].attributes.d
  const xy = [...d.matchAll(/(-?[\d.]+)[ ,]+(-?[\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])])
  return [xy.reduce((s, p) => s + p[0], 0) / xy.length, xy.reduce((s, p) => s + p[1], 0) / xy.length]
}

const wall = (id: string) => usePlan.getState().plan!.walls.find(w => w.id === id)!

/** A text box being typed in, noting what was picked when it was left; leaving it does `keep`, as the card's boxes do. */
function typingIn(keep = () => {}) {
  const box = {
    tagName: 'INPUT',
    type: 'text',
    leftWith: [] as (Selection | null)[],
    blur: () => {
      box.leftWith.push(usePlan.getState().selection)
      keep()
    },
  }
  ;(document as unknown as { activeElement: object }).activeElement = box
  return box
}

describe('a press on the plan while a box in the card is being typed in (panels-01)', () => {
  fakePages()
  // The plan's layers that load when first drawn are here already, as they are once the app has warmed up.
  beforeAll(() => loadParts())
  afterEach(() => vi.useRealTimers())
  beforeEach(() => {
    canvasPage()
    usePlan.getState().load(house())
    usePlan.getState().select({ type: 'wall', id: 'e' })
  })

  it('leaves the box before the press picks, with a mouse', async () => {
    const { svg, on } = await mount()
    const box = typingIn()
    const south = drawnAt(svg, 0)
    act(() => on().onPointerDownCapture(pointer(...south)))
    act(() => on().onPointerDown(pointer(...south)))
    expect(box.leftWith).toEqual([{ type: 'wall', id: 'e' }])
    expect(usePlan.getState().selection).toEqual({ type: 'wall', id: 's' })
  })

  it('starts a drag of the wall from the plan with what was typed, so it is kept and undoes as a step of its own', async () => {
    usePlan.getState().select({ type: 'wall', id: 's' })
    const { svg, on } = await mount()
    typingIn(() => usePlan.getState().commit(p => updateWall(p, 's', { thickness: 0.2 })))
    const south = drawnAt(svg, 0)
    // The browser runs the capture step, draws what it changed, then the press itself.
    act(() => on().onPointerDownCapture(pointer(...south)))
    act(() => on().onPointerDown(pointer(...south)))
    act(() => on().onPointerMove(pointer(south[0], south[1] + 40)))
    act(() => on().onPointerUp(pointer(south[0], south[1] + 40)))
    const south1 = wall('s')
    expect(south1.thickness).toBe(0.2)
    expect(south1.a[1]).toBeLessThan(-0.1)
    // Undo takes back the drag, then the thickness: one press each.
    act(() => usePlan.getState().undo())
    expect(wall('s').thickness).toBe(0.2)
    expect(wall('s').a[1]).toBe(0)
    act(() => usePlan.getState().undo())
    expect(wall('s').thickness).toBe(0.3)
  })

  it('leaves it on a finger’s tap, not as the finger lands, which could be a pan or a pinch', async () => {
    const { svg, on } = await mount({ phone: true, viewOnly: false, projectKey: 'p' })
    const box = typingIn()
    const south = drawnAt(svg, 0)
    act(() => on().onPointerDownCapture(pointer(...south, 'touch')))
    act(() => on().onPointerDown(pointer(...south, 'touch')))
    expect(box.leftWith).toEqual([])
    act(() => on().onPointerUp(pointer(...south, 'touch')))
    expect(box.leftWith).toEqual([{ type: 'wall', id: 'e' }])
    expect(usePlan.getState().selection).toEqual({ type: 'wall', id: 's' })
  })
})

describe('a press just after a wheel or trackpad pan, before the plan is drawn where it went (editor-02)', () => {
  fakePages()
  beforeAll(() => loadParts())
  afterEach(() => vi.useRealTimers())
  beforeEach(() => {
    canvasPage()
    usePlan.getState().load(house())
    usePlan.getState().select(null)
  })

  it('picks what is seen under the pointer, not what was there before the pan', async () => {
    const { svg, on } = await mount()
    const south = drawnAt(svg, 0)
    // Two fingers on a trackpad move the plan up 60 px; it glides as a picture, not yet drawn there.
    const wheel = heard.get(svg)!.get('wheel')!
    act(() => wheel({ deltaX: 1, deltaY: 60, deltaMode: 0, ctrlKey: false, clientX: 400, clientY: 300, timeStamp: 500, preventDefault() {} }))
    expect(drawnAt(svg, 0)).toEqual(south)
    // The south wall, where it is seen now. Drawn where it was, that spot is inside the house.
    const seen: [number, number] = [south[0] - 1, south[1] - 60]
    act(() => on().onPointerDownCapture(pointer(...seen)))
    act(() => on().onPointerDown(pointer(...seen)))
    expect(usePlan.getState().selection).toEqual({ type: 'wall', id: 's' })
    // And the plan is drawn where it was seen.
    expect(drawnAt(svg, 0)[0]).toBeCloseTo(seen[0], 6)
    expect(drawnAt(svg, 0)[1]).toBeCloseTo(seen[1], 6)
  })

  it('moves a wall picked up then by as much as the pointer moves, not by the pan as well', async () => {
    usePlan.getState().select({ type: 'wall', id: 's' })
    const { svg, on } = await mount()
    const south = drawnAt(svg, 0)
    // A small pan, so the spot is on the wall both where it is drawn and where it is seen.
    const wheel = heard.get(svg)!.get('wheel')!
    act(() => wheel({ deltaX: 1, deltaY: 6, deltaMode: 0, ctrlKey: false, clientX: 400, clientY: 300, timeStamp: 500, preventDefault() {} }))
    const seen: [number, number] = [south[0] - 1, south[1] - 6]
    act(() => on().onPointerDownCapture(pointer(...seen)))
    act(() => on().onPointerDown(pointer(...seen)))
    act(() => on().onPointerMove(pointer(seen[0], seen[1] + 30)))
    act(() => on().onPointerUp(pointer(seen[0], seen[1] + 30)))
    // 30 px down the screen, where the pointer went: not 36, with the pan's 6 as well.
    expect(drawnAt(svg, 0)[1]).toBeCloseTo(seen[1] + 30, 0)
  })
})
