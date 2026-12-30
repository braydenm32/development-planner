// A canvas sheet of the plan: the layers on it, painted in order, whole, whenever one of them, the
// sheet's size or the stylesheets change. It is moved as a picture during a pan or zoom, with the
// drawings beside it (src/plan/glide.ts), and so has the same margin round it as they have.
//
// It paints at the end of the change that caused it, before the browser draws the page, so it never
// shows a different moment from the SVG drawings it lies between.

import { glideMargin } from '../plan/glide'
import { inksIn, type Inks } from './ink'
import { paintPicture } from './paint'
import type { Marks, Matrix } from './picture'

/** Which sheet: `live` is what follows the pointer, just under the plan's top sheet. */
export type SheetName = 'live'

/** As many pixels as one canvas is made: older iPads and iPhones show nothing at all for more than 4096 × 4096. */
const MOST_PIXELS = 4096 * 4096

/** Canvas pixels to a screen pixel's worth of page: the screen's own, less where the canvas would come out too big. */
export const sharpness = (w: number, h: number, dpr: number, most = MOST_PIXELS): number => Math.min(dpr, Math.sqrt(most / Math.max(1, w * h)))

interface Layer {
  order: number
  marks: Marks
  inks: Inks
}

class Sheet {
  private layers = new Map<object, Layer>()
  private canvas: HTMLCanvasElement | null = null
  private asides: HTMLCanvasElement[] = []
  private photos = new Map<string, HTMLImageElement>()
  private queued = false

  /** Put a layer on the sheet, or its new marks. `host`: where in the drawing its SVG would be, which is where its styles are read. */
  put(layer: object, host: Element, order: number, marks: Marks) {
    const was = this.layers.get(layer)
    this.layers.set(layer, { order, marks, inks: was?.inks ?? inksIn(host) })
    this.soon()
  }

  take(layer: object) {
    if (this.layers.delete(layer)) this.soon()
  }

  /** The canvas it is painted on, for as long as it's on the page. Returns what ends that. */
  mount(canvas: HTMLCanvasElement): () => void {
    this.canvas = canvas
    const paint = () => this.paint()
    const restyled = () => {
      for (const l of this.layers.values()) l.inks.forget()
      this.soon()
    }
    // Told of a new size before the page is drawn at it.
    const sized = new ResizeObserver(paint)
    sized.observe(canvas)
    const themed = new MutationObserver(restyled)
    for (const el of [document.documentElement, document.body]) themed.observe(el, { attributes: true, attributeFilter: ['class', 'data-theme'] })
    const asked = ['(prefers-color-scheme: dark)', '(prefers-contrast: more)', '(forced-colors: active)', 'print'].map(q => matchMedia(q))
    for (const q of asked) q.addEventListener('change', restyled)
    window.addEventListener('resize', restyled)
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
    this.soon()
    return () => {
      sized.disconnect()
      themed.disconnect()
      for (const q of asked) q.removeEventListener('change', restyled)
      window.removeEventListener('resize', restyled)
      document.fonts?.removeEventListener?.('loadingdone', paint)
      screen?.removeEventListener('change', moved)
      if (this.canvas === canvas) this.canvas = null
      this.asides = []
      this.photos.clear()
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

  private paint() {
    const canvas = this.canvas
    if (!canvas) return
    const layers = [...this.layers.values()].filter(l => l.marks.length).sort((a, b) => a.order - b.order)
    const [w, h] = [canvas.clientWidth, canvas.clientHeight]
    // Nothing on it: no memory held for it either.
    if (!layers.length || !w || !h) {
      if (canvas.width > 1) canvas.width = canvas.height = 1
      this.asides = []
      return
    }
    const s = sharpness(w, h, window.devicePixelRatio || 1)
    const [pw, ph] = [Math.round(w * s), Math.round(h * s)]
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw
      canvas.height = ph
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, pw, ph)
    const margin = glideMargin(canvas)
    const base: Matrix = [pw / w, 0, 0, ph / h, (margin.x * pw) / w, (margin.y * ph) / h]
    const view = { x: -margin.x, y: -margin.y, w, h }
    for (const l of layers) paintPicture({ ctx, base, view, inks: l.inks, photo: this.photo, aside: n => this.aside(n, pw, ph) }, l.marks)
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

  private photo = (href: string): HTMLImageElement | null => {
    let img = this.photos.get(href)
    if (!img) {
      img = new Image()
      img.onload = () => this.soon()
      img.src = href
      this.photos.set(href, img)
    }
    return img.complete && img.naturalWidth ? img : null
  }
}

const sheets = new WeakMap<Element, Map<SheetName, Sheet>>()

/** A plan's sheet, by the element its drawings fill. */
export function sheetOn(stage: Element, name: SheetName): Sheet {
  let on = sheets.get(stage)
  if (!on) sheets.set(stage, (on = new Map()))
  let sheet = on.get(name)
  if (!sheet) on.set(name, (sheet = new Sheet()))
  return sheet
}
