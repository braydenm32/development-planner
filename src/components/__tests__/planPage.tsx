// The plan editor mounted as the app mounts it, with just enough of a page, for the tests of what the
// pointer does on it. Made-up block and house only.

import { act, type ReactNode } from 'react'
import { vi } from 'vitest'
import { fakePage, FakeNode } from '../../__tests__/fakePage'
import { loadBlock } from '../../phone/__tests__/block'
import { TouchCanvas, type TouchCanvasInfo } from '../../phone/device'
import type { Earth } from '../../plan/useEarthworks'
import { PlanEditor } from '../PlanEditor'

const { survey, terrain } = loadBlock()

/** The page's listeners on each element, as the plan adds them (the wheel's). */
export const heard = new WeakMap<object, Map<string, (e: unknown) => void>>()

/** What the plan reads of its canvas and the page, besides what the fake page keeps: an 800 × 600 canvas. */
export function canvasPage() {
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
    // Only what a drag hides in the plan is ever looked for here (src/planedit/Carried.tsx).
    querySelectorAll(this: FakeNode, q: string) {
      return q.startsWith('[data-lift]') ? this.all().filter(n => 'data-lift' in n.attributes && (!q.includes('[visibility]') || 'visibility' in n.attributes)) : []
    },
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
  vi.stubGlobal(
    'MutationObserver',
    class {
      observe() {}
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

/** The plan editor as the app sets it up on the test block, with the earthworks it is handed. */
export const editor = (earth: Earth | null = null) => (
  <PlanEditor survey={survey} terrain={terrain} up="house" onUpChange={() => {}} showGround={false} onShowGroundChange={() => {}} earth={earth} />
)

/** The plan editor on the test house, and its canvas (`svg.plan-svg`). `ui`: something round it, in place of the editor alone. */
export async function mount(touch: TouchCanvasInfo | null = null, ui: ReactNode = editor()) {
  const page = fakePage()
  // Elements with a style, a class list and data, as the plan's own effects use them.
  const doc = page.box.ownerDocument as unknown as Record<string, (...a: string[]) => FakeNode>
  for (const make of ['createElement', 'createElementNS']) {
    const was = doc[make]
    doc[make] = (...a: string[]) =>
      Object.assign(was(...a), { style: { setProperty() {}, removeProperty() {} }, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false } })
  }
  Object.assign(document, { body: { style: { setProperty() {}, removeProperty() {} } } })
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
export const pointer = (x: number, y: number, pointerType = 'mouse') => ({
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
