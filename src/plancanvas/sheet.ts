// A canvas sheet of the plan: the layers on it, painted in the order they stand in the drawing, whole,
// whenever something on it looks different: a mark, a label hidden or shown again, what a drag has
// lifted off it, the sheet's size or the stylesheets. Never for what is drawn over it. It is moved as a
// picture during a pan or zoom, with the drawings beside it (src/plan/glide.ts), and so has the same
// margin round it as they have, and is painted afresh, sharp, when they are drawn at the new view.
//
// It paints at the end of the change that caused it, before the browser draws the page, so it never
// shows a different moment from the SVG drawings it lies between.

import { glideMargin } from '../plan/glide'
import { PLAN_HATCHES } from './hatches'
import { inksIn, type Inks } from './ink'
import { paintPicture, type Easel } from './paint'
import { copyOf, type Mark, type Marks, type Matrix } from './picture'
import { withoutCanvas } from './switch'

/** Which sheet: `ground` lies under the plan's drawing, from the block up to the grid; `live` is what follows the pointer, just under the plan's top sheet. */
export type SheetName = 'ground' | 'live'

/** How many times each sheet has been painted since the app opened: read by scripts/plan-speed.mjs (src/speed/planWork.ts). */
export const painted: Record<SheetName, number> = { ground: 0, live: 0 }

/** As many pixels as one canvas is made on a phone or tablet: WebKit there shows nothing at all for more than this, 4096 × 4096. */
const TOUCH_PIXELS = 4096 * 4096
/** And on a computer, where a canvas can be far bigger: a 6K screen at its full sharpness, with the margin for panning. */
const DESK_PIXELS = 8192 * 8192

/** (An iPad calls itself a Mac, but a Mac has no touch.) */
const mostPixels = () => (navigator.maxTouchPoints > 1 ? TOUCH_PIXELS : DESK_PIXELS)

/** Canvas pixels to a screen pixel's worth of page: the screen's own, less where the canvas would come out too big. */
export const sharpness = (w: number, h: number, dpr: number, most: number): number => Math.min(dpr, Math.sqrt(most / Math.max(1, w * h)))

/** A canvas's size for a sheet so big on the page: never more than `most` pixels, rounding included. */
export function backing(w: number, h: number, dpr: number, most: number): [number, number] {
  const s = sharpness(w, h, dpr, most)
  const fit = s < dpr ? Math.floor : Math.round
  return [Math.max(1, fit(w * s)), Math.max(1, fit(h * s))]
}

interface Layer {
  /** Its place in the drawing, which says what it lies over, and is where its styles are read. */
  host: Element
  marks: Marks
  inks: Inks
}

/** The labels' own class for one with no room (components/declutter.ts). */
const CROWDED = '.crowded'

class Sheet {
  private name: SheetName
  private layers = new Map<object, Layer>()
  private canvas: HTMLCanvasElement | null = null
  private asides: HTMLCanvasElement[] = []
  /** The ground's tint before it fades (Faded, picture.ts): as big as the sheet at the most. */
  private keep: Easel['keep'] = {
    fresh: (w, h) => {
      const c = (this.whole ??= document.createElement('canvas'))
      c.width = w
      c.height = h
      return c.getContext('2d')!
    },
  }
  private whole: HTMLCanvasElement | null = null
  private photos = new Map<string, HTMLImageElement>()
  private queued = false
  private photoFrame = 0
  /** The hidden label the pointer is over, which shows meanwhile (App.css, .crowded:hover). */
  private pointed: Element | null = null
  /** What was left out when it was last painted. */
  private left = { layers: new Set<Layer>(), marks: new Set<Mark>() }

  constructor(name: SheetName) {
    this.name = name
  }

  /** Put a layer on the sheet, or its new marks. `host`: where it stands in the drawing. */
  put(layer: object, host: Element, marks: Marks) {
    const was = this.layers.get(layer)
    this.layers.set(layer, { host, marks, inks: was?.host === host ? was.inks : inksIn(host) })
    this.soon()
  }

  take(layer: object) {
    if (this.layers.delete(layer)) this.soon()
  }

  /** Paint again if what is left out of it (labels with no room, what a drag has lifted) isn't what it was. */
  check() {
    if (!this.canvas) return
    const now = this.leftOut()
    const same = <T>(a: Set<T>, b: Set<T>) => a.size === b.size && [...a].every(x => b.has(x))
    if (!same(now.layers, this.left.layers) || !same(now.marks, this.left.marks)) this.soon()
  }

  /** The stylesheets may say something else now: paint again if anything on the sheet looks different for it. */
  restyled = () => {
    if (!this.canvas) return
    // Every layer is asked, not only as far as the first that changed: each keeps its own answers.
    if ([...this.layers.values()].filter(l => l.inks.again(l.marks)).length) this.soon()
  }

  /** The canvas it is painted on, for as long as it's on the page. Returns what ends that. */
  mount(canvas: HTMLCanvasElement): () => void {
    this.canvas = canvas
    mounted.add(this)
    const paint = () => this.paint()
    // Told of a new size before the page is drawn at it.
    const sized = new ResizeObserver(paint)
    sized.observe(canvas)
    // A theme, a tool, a phone's View or Edit: classes on the drawing or on anything round it.
    const themed = new MutationObserver(this.restyled)
    const stage = canvas.parentElement
    for (const el of [stage?.querySelector(':scope > .plan-svg'), ...around(canvas)]) if (el) themed.observe(el, { attributes: true, attributeFilter: ['class', 'data-theme'] })
    const asked = ['(prefers-color-scheme: dark)', '(prefers-contrast: more)', '(forced-colors: active)', 'print'].map(q => matchMedia(q))
    for (const q of asked) q.addEventListener('change', this.restyled)
    window.addEventListener('resize', this.restyled)
    document.fonts?.addEventListener?.('loadingdone', paint)
    // Dragged to a sharper or a coarser screen: asked afresh each time, as the question names the sharpness.
    let screen: MediaQueryList | null = null
    const moved = () => {
      screen?.removeEventListener('change', moved)
      if (screen) this.soon()
      screen = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
      screen.addEventListener('change', moved)
    }
    moved()
    const over = (e: Event) => {
      const el = e.type === 'pointerover' && e.target instanceof Element && copyOf.has(e.target) ? e.target : null
      if (el === this.pointed) return
      this.pointed = el
      this.check()
    }
    stage?.addEventListener('pointerover', over)
    stage?.addEventListener('pointerout', over)
    this.soon()
    return () => {
      mounted.delete(this)
      sized.disconnect()
      themed.disconnect()
      for (const q of asked) q.removeEventListener('change', this.restyled)
      window.removeEventListener('resize', this.restyled)
      document.fonts?.removeEventListener?.('loadingdone', paint)
      screen?.removeEventListener('change', moved)
      stage?.removeEventListener('pointerover', over)
      stage?.removeEventListener('pointerout', over)
      cancelAnimationFrame(this.photoFrame)
      // WebKit holds on to a canvas's memory for a while after it has gone, unless it is made small.
      canvas.width = canvas.height = 0
      if (this.canvas === canvas) this.canvas = null
      this.photos.clear()
      this.forget()
    }
  }

  /** Paint once whatever is being changed now has been. */
  private soon() {
    if (this.queued) return
    this.queued = true
    queueMicrotask(() => {
      this.queued = false
      this.paint()
    })
  }

  private leftOut() {
    const layers = new Set<Layer>()
    const marks = new Set<Mark>()
    for (const l of this.layers.values()) {
      if (l.host.closest('[data-lift][visibility="hidden"]')) layers.add(l)
      for (const el of l.host.querySelectorAll(CROWDED)) {
        const m = copyOf.get(el)
        if (m && !(el === this.pointed && el.closest('.plan-svg.tool-select'))) marks.add(m)
      }
    }
    return { layers, marks }
  }

  paint() {
    const canvas = this.canvas
    if (!canvas) return
    this.left = this.leftOut()
    const layers = [...this.layers.values()].filter(l => l.marks.length && !this.left.layers.has(l)).sort((a, b) => (a.host.compareDocumentPosition(b.host) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
    // Its size on the page, to the part of a pixel, however it is being moved.
    const box = getComputedStyle(canvas)
    const [w, h] = [Number.parseFloat(box.width) || 0, Number.parseFloat(box.height) || 0]
    // Nothing on it: no memory held for it either.
    if (!layers.length || !w || !h) {
      if (canvas.width > 1) canvas.width = canvas.height = 1
      this.forget()
      return
    }
    const [pw, ph] = backing(w, h, window.devicePixelRatio || 1, mostPixels())
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw
      canvas.height = ph
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return withoutCanvas()
    painted[this.name]++
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, pw, ph)
    const margin = glideMargin(canvas)
    const base: Matrix = [pw / w, 0, 0, ph / h, (margin.x * pw) / w, (margin.y * ph) / h]
    const view = { x: -margin.x, y: -margin.y, w, h }
    const shown = new Set<string>()
    const photo = (href: string) => {
      shown.add(href)
      return this.photo(href)
    }
    this.keep.used = false
    for (const l of layers) paintPicture({ ctx, base, view, inks: l.inks, photo, aside: (n, like) => this.aside(n, like.width, like.height), keep: this.keep, hatches: PLAN_HATCHES.items, without: this.left.marks }, l.marks)
    for (const href of this.photos.keys()) if (!shown.has(href)) this.photos.delete(href)
    if (!this.keep.used) this.forget()
    // As big as the sheet each, and wanted only while it is painted.
    for (const c of this.asides) c.width = c.height = 1
  }

  /** Hold no memory for a tint that isn't there. */
  private forget() {
    this.keep.kept = undefined
    if (this.whole) this.whole.width = this.whole.height = 1
    this.whole = null
  }

  private aside(n: number, w: number, h: number): CanvasRenderingContext2D {
    const c = (this.asides[n] ??= document.createElement('canvas'))
    if (c.width !== w || c.height !== h) {
      c.width = w
      c.height = h
    }
    const ctx = c.getContext('2d')!
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, w, h)
    return ctx
  }

  private photo(href: string): HTMLImageElement | null {
    let img = this.photos.get(href)
    if (!img) {
      img = new Image()
      // The tiles of an aerial photo come in a few at a time: painted once for all there are by the next frame.
      img.onload = () => {
        cancelAnimationFrame(this.photoFrame)
        this.photoFrame = requestAnimationFrame(() => this.paint())
      }
      img.src = href
      this.photos.set(href, img)
    }
    return img.complete && img.naturalWidth ? img : null
  }
}

/** An element's parents, nearest first. */
function around(el: Element): Element[] {
  const out: Element[] = []
  for (let p = el.parentElement; p; p = p.parentElement) out.push(p)
  return out
}

const sheets = new WeakMap<Element, Map<SheetName, Sheet>>()
/** Those with a canvas on the page. */
const mounted = new Set<Sheet>()

/** A plan's sheet, by the element its drawings fill. */
export function sheetOn(stage: Element, name: SheetName): Sheet {
  let on = sheets.get(stage)
  if (!on) sheets.set(stage, (on = new Map()))
  let sheet = on.get(name)
  if (!sheet) on.set(name, (sheet = new Sheet(name)))
  return sheet
}

/** Something was hidden in the plan's drawing, or shown again, on the page only: a label with no room, a part a drag has lifted. */
export function checkSheets(): void {
  for (const s of mounted) s.check()
}

/** What a stylesheet goes by changed somewhere no sheet looks: a rule that asks what else is on the plan (`:has`). Read once the page has it. */
export function restyleSheets(): void {
  if (mounted.size) queueMicrotask(() => mounted.forEach(s => s.restyled()))
}

/** Paint every sheet on the page now, though nothing on it has changed: how long that takes is a row of the drawing test (src/speed/drawTest.ts). */
export function paintSheets(): void {
  for (const s of mounted) s.paint()
}
