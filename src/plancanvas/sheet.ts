// A canvas sheet of the plan: the layers on it, painted in the order they stand in the drawing, whole,
// whenever something on it looks different: a mark, a label hidden or shown again, what a drag has
// lifted off it, the sheet's size or the stylesheets. Never for what is drawn over it. It is moved as a
// picture during a pan or zoom, with the drawings beside it (src/plan/glide.ts), and so has the same
// margin round it as they have. After a zoom it is painted afresh, sharp. After a pan the same marks
// stand a little further along (planedit/paper.ts): what is painted is moved there, and only the strips
// that came in at its edges are painted.
//
// It paints at the end of the change that caused it, before the browser draws the page, so it never
// shows a different moment from the SVG drawings it lies between.

import { glideMargin } from '../plan/glide'
import { PLAN_HATCHES } from './hatches'
import { inksIn, type Inks } from './ink'
import { paintPicture, strips, type Easel } from './paint'
import { copyOf, type Box, type Mark, type Marks, type Matrix } from './picture'
import { withoutCanvas } from './switch'

/**
 * Which sheet, both under the plan's drawing: `ground` is from the block up to the rooms' floors, and
 * `tint` over it the ground's tint and the grid. The tint changes with nearly every edit and is hidden
 * all through a drag, and is most of what there is to paint: on a sheet of its own it isn't painted for
 * the contours, nor they for it, and hiding it paints nothing.
 */
export type SheetName = 'ground' | 'tint'

/** How many times the sheets have been painted since the app opened, a pan's strips included: read by scripts/plan-speed.mjs (src/speed/planWork.ts). */
export const painted = { times: 0 }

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

/** What of a sheet isn't shown: layers a drag has lifted, and labels with no room. */
interface Out {
  layers: ReadonlySet<Layer>
  marks: ReadonlySet<Mark>
}

/** What is on a canvas now: how it was sized, and where on it (canvas pixels) the marks' zero is. */
interface Done {
  w: number
  h: number
  pw: number
  ph: number
  zero: [number, number]
}

/** Whether a sheet can be moved along by this much and stay as sharp: a whole number of its pixels, to the eye. */
const wholePixels = (n: number) => Math.abs(n - Math.round(n)) < 0.02

/** The most of a sheet that is painted in strips: past this it may as well be painted whole. */
const MOST_IN_STRIPS = 0.6

class Sheet {
  private layers = new Map<object, Layer>()
  private canvas: HTMLCanvasElement | null = null
  private asides: HTMLCanvasElement[] = []
  /** The ground's tint before it fades (Faded, picture.ts): as big as the sheet at the most. */
  private keep: Easel['keep'] = {
    fresh: (w, h) => {
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      return c.getContext('2d')!
    },
  }
  /** How far along the sheet its marks stand: a pan since they were written (screen px). */
  private shift: readonly [number, number] = [0, 0]
  /** What is on the canvas; null for nothing. */
  private done: Done | null = null
  /** Something on it is different from what was painted. */
  private stale = true
  private photos = new Map<string, HTMLImageElement>()
  private queued = false
  private photoFrame = 0
  /** The hidden label the pointer is over, which shows meanwhile (App.css, .crowded:hover). */
  private pointed: Element | null = null
  /** What was left out when it was last painted, and when that was last looked at. */
  private left: Out = { layers: new Set(), marks: new Set() }
  private seen: Out = this.left

  /** Put a layer on the sheet, or its new marks. `host`: where it stands in the drawing. */
  put(layer: object, host: Element, marks: Marks) {
    const was = this.layers.get(layer)
    this.layers.set(layer, { host, marks, inks: was?.host === host ? was.inks : inksIn(host) })
    this.again()
  }

  take(layer: object) {
    if (this.layers.delete(layer)) this.again()
  }

  /** Move all of it along: a pan of marks that stay as they were written. */
  place(shift: readonly [number, number]) {
    if (shift[0] === this.shift[0] && shift[1] === this.shift[1]) return
    this.shift = shift
    this.soon()
  }

  /** Paint again if what is left out of it (labels with no room, what a drag has lifted) isn't what it was. */
  check() {
    if (!this.canvas) return
    const now = this.leftOut()
    if (!same(now.layers, this.seen.layers) || !same(now.marks, this.seen.marks)) this.soon()
  }

  private again = () => {
    this.stale = true
    this.soon()
  }

  /** The stylesheets may say something else now: paint again if anything on the sheet looks different for it. */
  restyled = () => {
    if (!this.canvas) return
    // Every layer is asked, not only as far as the first that changed: each keeps its own answers.
    if ([...this.layers.values()].filter(l => l.inks.again(l.marks)).length) this.again()
  }

  /** The canvas it is painted on, for as long as it's on the page. Returns what ends that. */
  mount(canvas: HTMLCanvasElement): () => void {
    this.canvas = canvas
    this.done = null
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
    document.fonts?.addEventListener?.('loadingdone', this.repaint)
    // Dragged to a sharper or a coarser screen: asked afresh each time, as the question names the sharpness.
    let screen: MediaQueryList | null = null
    const moved = () => {
      screen?.removeEventListener('change', moved)
      if (screen) this.again()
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
      document.fonts?.removeEventListener?.('loadingdone', this.repaint)
      screen?.removeEventListener('change', moved)
      stage?.removeEventListener('pointerover', over)
      stage?.removeEventListener('pointerout', over)
      cancelAnimationFrame(this.photoFrame)
      // WebKit holds on to a canvas's memory for a while after it has gone, unless it is made small.
      canvas.width = canvas.height = 0
      if (this.canvas === canvas) this.canvas = null
      this.done = null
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

  private leftOut(): Out {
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

  /** All of it, whatever is there. */
  repaint = () => {
    this.stale = true
    this.paint()
  }

  /** Make the canvas show what is on the sheet now: whatever of that it doesn't already. */
  private paint() {
    const canvas = this.canvas
    if (!canvas) return
    const left = (this.seen = this.leftOut())
    const all = [...this.layers.values()].filter(l => l.marks.length)
    const layers = all.filter(l => !left.layers.has(l))
    // Its size on the page, to the part of a pixel, however it is being moved.
    const box = getComputedStyle(canvas)
    const [w, h] = [Number.parseFloat(box.width) || 0, Number.parseFloat(box.height) || 0]
    // Nothing on it: no memory held for it either.
    if (!all.length || !w || !h) {
      if (canvas.width > 1) canvas.width = canvas.height = 1
      this.done = null
      this.forget()
      return
    }
    // All of it lifted by a drag: put out of sight as it is, to be shown again when that ends.
    canvas.style.visibility = layers.length ? '' : 'hidden'
    if (!layers.length) return
    const [pw, ph] = backing(w, h, window.devicePixelRatio || 1, mostPixels())
    const margin = glideMargin(canvas)
    const at: [number, number] = [margin.x + this.shift[0], margin.y + this.shift[1]]
    const now: Done = { w, h, pw, ph, zero: [(at[0] * pw) / w, (at[1] * ph) / h] }
    const was = this.done
    const asIs = !this.stale && !!was && was.w === w && was.h === h && was.pw === pw && was.ph === ph && same(left.layers, this.left.layers) && same(left.marks, this.left.marks)
    const by = was ? [now.zero[0] - was.zero[0], now.zero[1] - was.zero[1]] : [0, 0]
    if (asIs && !by[0] && !by[1]) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return withoutCanvas()
    painted.times++
    this.left = left
    this.stale = false
    // A pan: what is there is moved along, and the strips that came in are painted.
    const whole: Box = [0, 0, pw, ph]
    let bare = [whole]
    if (asIs && by.every(wholePixels)) {
      const [x, y] = by.map(Math.round)
      const come = strips(whole, [x, y, x + pw, y + ph])
      if (come.reduce((n, [l, t, r, b]) => n + (r - l) * (b - t), 0) <= MOST_IN_STRIPS * pw * ph) {
        bare = come
        // (Where it is to the pixel, so that many small pans don't add up to a part of one.)
        now.zero = [was!.zero[0] + x, was!.zero[1] + y]
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.globalCompositeOperation = 'copy'
        ctx.drawImage(canvas, x, y)
        ctx.globalCompositeOperation = 'source-over'
      }
    }
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw
      canvas.height = ph
    }
    this.done = now
    const base: Matrix = [pw / w, 0, 0, ph / h, now.zero[0], now.zero[1]]
    const viewOf = ([l, t, r, b]: Box) => ({ x: ((l - now.zero[0]) * w) / pw, y: ((t - now.zero[1]) * h) / ph, w: ((r - l) * w) / pw, h: ((b - t) * h) / ph })
    const shown = new Set<string>()
    const photo = (href: string) => {
      shown.add(href)
      return this.photo(href)
    }
    layers.sort((a, b) => (a.host.compareDocumentPosition(b.host) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
    for (const strip of bare) {
      const [l, t, r, b] = strip
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      if (strip !== whole) {
        ctx.beginPath()
        ctx.rect(l, t, r - l, b - t)
        ctx.clip()
      }
      ctx.clearRect(l, t, r - l, b - t)
      layers.forEach((layer, i) =>
        paintPicture({ ctx, base, view: viewOf(strip), all: viewOf(whole), clean: !i, inks: layer.inks, photo, aside: (n, like) => this.aside(n, like.width, like.height), keep: this.keep, hatches: PLAN_HATCHES.items, without: left.marks }, layer.marks),
      )
      ctx.restore()
    }
    for (const href of this.photos.keys()) if (!shown.has(href)) this.photos.delete(href)
    if (this.keep.kept && !all.some(l => anyFaded(l.marks))) this.forget()
    // As big as the sheet each, and wanted only while it is painted.
    for (const c of this.asides) c.width = c.height = 1
  }

  /** Hold no memory for a tint that isn't there. */
  private forget() {
    const c = this.keep.kept?.ctx.canvas
    if (c) c.width = c.height = 1
    this.keep.kept = undefined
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
        this.photoFrame = requestAnimationFrame(this.repaint)
      }
      img.src = href
      this.photos.set(href, img)
    }
    return img.complete && img.naturalWidth ? img : null
  }
}

const same = <T>(a: ReadonlySet<T>, b: ReadonlySet<T>) => a.size === b.size && [...a].every(x => b.has(x))

const anyFaded = (marks: Marks): boolean => marks.some(m => m && (m.t === 'faded' || (m.t === 'group' && anyFaded(m.marks))))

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
  if (!sheet) on.set(name, (sheet = new Sheet()))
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
  for (const s of mounted) s.repaint()
}
