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

/** What the canvas sheets of the plan need of a page besides (src/plancanvas), for a test file that turns their switch on: canvases that take whatever is drawn on them. */
function sheetPage() {
  const under = (n: FakeNode | null, is: (n: FakeNode) => boolean): FakeNode | null => (!n || is(n) ? n : under(n.parentNode, is))
  const classed = (name: string) => (n: FakeNode) => (n.attributes.class ?? '').split(' ').includes(name)
  const does: Record<string, (...a: never[]) => unknown> = {
    measureText: () => ({ actualBoundingBoxAscent: 100, fontBoundingBoxAscent: 12, fontBoundingBoxDescent: 4 }),
  }
  /** One canvas: what is on it is told by the canvas element, `shown`. */
  const drawingOn = (shown: string[]) => {
    const note = (what?: string) => void (what !== undefined && shown.push(what))
    const own: typeof does = {
      ...does,
      clearRect: () => void shown.splice(0),
      fill: (p: { d?: string }) => note(p.d),
      stroke: (p: { d?: string }) => note(p.d),
      fillText: (words: string) => note(words),
      drawImage: (img: { src?: string; shown?: string[] }) => void (img.shown ? shown.push(...img.shown) : note(img.src)),
    }
    return new Proxy({} as Record<string, unknown>, { get: (t, k: string) => t[k] ?? own[k] ?? (() => {}) })
  }
  Object.assign(FakeNode.prototype, {
    closest(this: FakeNode, q: string) {
      if (q === '.plan-editor') return under(this, classed('plan-editor'))
      return q === '[data-lift][visibility="hidden"]' ? under(this, n => 'data-lift' in n.attributes && n.attributes.visibility === 'hidden') : null
    },
    querySelector(this: FakeNode, q: string) {
      return q === ':scope > .plan-svg' ? (this.childNodes.find(classed('plan-svg')) ?? null) : null
    },
    compareDocumentPosition(this: FakeNode, o: FakeNode) {
      let root: FakeNode = o
      while (root.parentNode) root = root.parentNode
      const all = root.all()
      return all.indexOf(this) < all.indexOf(o) ? 4 : 2
    },
    remove(this: FakeNode) {
      this.parentNode?.removeChild(this)
    },
    getContext(this: FakeNode & { shown?: string[]; drawing?: object }) {
      return (this.drawing ??= drawingOn((this.shown = [])))
    },
  })
  // What is drawn aside is on the canvas it is laid on.
  const aside = () => {
    const shown: string[] = []
    const canvas = { shown, getContext: () => Object.assign(drawingOn(shown), { canvas }) }
    return canvas
  }
  Object.assign(document, { createElement: aside })
  // Every picture is in as soon as it is asked for.
  vi.stubGlobal('Image', class { complete = true; naturalWidth = 1 })
  vi.stubGlobal('Node', class { static DOCUMENT_POSITION_FOLLOWING = 4 })
  vi.stubGlobal('Path2D', class { d?: string; constructor(d?: string) { this.d = d } addPath(p: { d?: string }) { this.d = p.d } moveTo() {} lineTo() {} arc() {} rect() {} roundRect() {} closePath() {} })
  vi.stubGlobal('getComputedStyle', () => ({ width: '800px', height: '600px', getPropertyValue: (p: string) => ({ fill: 'black', stroke: 'black' })[p] ?? '' }))
}
/** Set by a test file that wants them on every page. */
export const sheets = { on: false }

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
  if (sheets.on) sheetPage()
}

/** The plan editor as the app sets it up on the test block, with the earthworks it is handed. */
export const editor = (earth: Earth | null = null, showGround = false) => (
  <PlanEditor survey={survey} terrain={terrain} up="house" onUpChange={() => {}} showGround={showGround} onShowGroundChange={() => {}} earth={earth} />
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

/** Where one of the house's outside walls is drawn on the canvas: the points of its outline (px), moved along as what it is in is (all of the house is by a pan, while it is on a canvas: src/planedit/paper.ts). */
export function wallAt(svg: FakeNode, nth = 0): [number, number][] {
  const wall = svg.all().filter(n => n.nodeName === 'path' && /^wall external/.test(n.attributes.class ?? ''))[nth]
  let [x, y] = [0, 0]
  for (let n = wall.parentNode; n && n !== svg; n = n.parentNode) {
    const by = /^translate\((-?[\d.]+) (-?[\d.]+)\)$/.exec(n.attributes.transform ?? '')
    if (by) [x, y] = [x + Number(by[1]), y + Number(by[2])]
  }
  return [...wall.attributes.d.matchAll(/(-?[\d.]+)[ ,]+(-?[\d.]+)/g)].map(m => [Number(m[1]) + x, Number(m[2]) + y])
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
