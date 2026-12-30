// A canvas sheet of the plan: the layers on it, painted in the order they stand in the drawing, whole,
// whenever something on it looks different: a mark, a label hidden or shown again, what a drag has
// lifted off it, the sheet's size or the stylesheets. Never for what is drawn over it. It is moved as a
// picture during a pan or zoom, with the drawings beside it (src/plan/glide.ts), and so has the same
// margin round it as they have. After a zoom it is painted afresh, sharp. After a pan the same marks
// stand a little further along (planedit/paper.ts), and are painted again there from what they were made
// into the time before. (Moving the picture along on its own canvas and painting only what came in took
// far longer on a Mac: WebKit reads the whole canvas back to copy it to itself.)
//
// It paints at the end of the change that caused it, before the browser draws the page, so it never
// shows a different moment from the SVG drawings it lies between.

import { after, GLIDE_MARGIN, glideMargin, glideSpent, putUnder, type GlideTransform } from '../plan/glide'
import { trace, tried } from '../plan/tryout'
import { PLAN_HATCHES } from './hatches'
import { inksIn, type Asked, type Inks } from './ink'
import { paintPicture, type Easel } from './paint'
import { copyOf, STILL, type Mark, type Marks, type Matrix } from './picture'
import { withoutCanvas } from './switch'

/**
 * Which sheet, all under the plan's drawing: `ground` is from the block up to the rooms' floors, `tint`
 * over it the ground's tint and the grid, and `house` over that what the line where they meet is called,
 * the garden's beds and paths, the sketch lines and the house. They are apart for what changes together:
 * the tint is most of what there is to paint and seldom changes, and the house changes with every edit
 * and with what is picked.
 *
 * While something is dragged the sheets are painted at each step, with what moves drawn where it is now
 * (planedit/Carried.tsx): WebKit, which takes tens of milliseconds to draw as much as SVG, has a canvas
 * painted in one or two.
 */
export type SheetName = 'ground' | 'tint' | 'house'

/** How many times the sheets have been painted since the app opened, in all and each: read by scripts/plan-speed.mjs (src/speed/planWork.ts). */
export const painted = { times: 0, ground: 0, tint: 0, house: 0 }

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
  /** Where it is moved to from where its marks are written: the house, while it is dragged. */
  moved: Matrix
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

class Sheet {
  private readonly name: SheetName
  constructor(name: SheetName) {
    this.name = name
  }
  private layers = new Map<object, Layer>()
  /** How marks look, asked of the stylesheets: for a layer put here later too. */
  private asked: Asked = new Map()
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
  private under: GlideTransform | null = null
  private holding = false
  twin: Sheet | null = null

  hold(t: GlideTransform, size: { w: number; h: number }) {
    if (!this.canvas || !this.done || !(tried('split') || tried('kept'))) return
    const to = after(t, this.under)
    if (glideSpent(to, size)) return
    this.under = to
    this.holding = true
    putUnder(this.canvas, to)
    if (tried('split')) turns.add(this)
  }

  release() {
    if (!this.holding) return
    this.holding = false
    this.paint()
  }

  private photos = new Map<string, HTMLImageElement>()
  private queued = false
  private photoFrame = 0
  /** The hidden label the pointer is over, which shows meanwhile (App.css, .crowded:hover). */
  private pointed: Element | null = null
  /** What was left out when it was last painted, and when that was last looked at. */
  private left: Out = { layers: new Set(), marks: new Set() }
  private seen: Out = this.left

  /** Put a layer on the sheet, or its new marks. `host`: where it stands in the drawing. */
  put(layer: object, host: Element, marks: Marks, moved = STILL) {
    const was = this.layers.get(layer)
    this.layers.set(layer, { host, marks, moved, inks: was?.host === host ? was.inks : inksIn(host, this.asked) })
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
    if (!this.canvas || (this.name === 'house' && tried('two'))) return
    const now = this.leftOut()
    if (!same(now.layers, this.seen.layers) || !same(now.marks, this.seen.marks)) this.soon()
  }

  private again = () => {
    this.stale = true
    this.soon()
  }

  /** The stylesheets may say something else now: paint again if anything on the sheet looks different for it. */
  restyled = () => {
    this.asked.clear()
    if (!this.canvas) return
    // Every layer is asked, not only as far as the first that changed: each keeps its own answers.
    if ([...this.layers.values()].filter(l => l.inks.again(l.marks)).length) this.again()
  }

  /** The canvas it is painted on, for as long as it's on the page. Returns what ends that. */
  mount(canvas: HTMLCanvasElement): () => void {
    this.canvas = canvas
    this.done = null
    // Nobody was listening for a change of theme meanwhile.
    this.asked.clear()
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
  private soon(): void {
    if (this.name === 'house' && this.twin && tried('two')) {
      this.twin.stale = true
      return this.twin.soon()
    }
    if (this.queued) return
    this.queued = true
    queueMicrotask(() => {
      this.queued = false
      this.paint()
    })
  }

  private all(): Layer[] {
    return [...this.layers.values(), ...(this.name === 'tint' && this.twin && tried('two') ? this.twin.layers.values() : [])]
  }

  private leftOut(): Out {
    const layers = new Set<Layer>()
    const marks = new Set<Mark>()
    for (const l of this.all()) {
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
    if (this.name === 'house' && this.twin && tried('two')) {
      if (canvas.width > 1) canvas.width = canvas.height = 1
      this.done = null
      return
    }
    if (this.holding) {
      const b = getComputedStyle(canvas)
      if (this.done && Number.parseFloat(b.width) === this.done.w && Number.parseFloat(b.height) === this.done.h) return
      this.holding = false
    }
    const began = performance.now()
    const left = (this.seen = this.leftOut())
    const all = this.all().filter(l => l.marks.length)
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
    // All of it lifted by a drag: put out of sight as it is, to be shown again when that ends. (Seen
    // through, not hidden, so the page keeps its layer: a little quicker in Safari's engine on a Mac.)
    canvas.style.opacity = layers.length ? '' : '0'
    if (!layers.length) return
    const [pw, ph] = backing(w, h, tried('coarse') ? 1 : window.devicePixelRatio || 1, mostPixels())
    const margin = glideMargin(canvas)
    const at: [number, number] = [margin.x + this.shift[0], margin.y + this.shift[1]]
    const now: Done = { w, h, pw, ph, zero: [(at[0] * pw) / w, (at[1] * ph) / h] }
    const was = this.done
    if (!this.stale && was && was.w === w && was.h === h && was.pw === pw && was.ph === ph && was.zero[0] === now.zero[0] && was.zero[1] === now.zero[1] && same(left.layers, this.left.layers) && same(left.marks, this.left.marks)) return
    const solid = this.name === 'ground' && tried('opaque')
    const ctx = canvas.getContext('2d', solid ? { alpha: false } : undefined)
    if (!ctx) return withoutCanvas()
    painted.times++
    painted[this.name]++
    this.left = left
    this.stale = false
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw
      canvas.height = ph
    }
    this.done = now
    const base: Matrix = [pw / w, 0, 0, ph / h, now.zero[0], now.zero[1]]
    const view = { x: -at[0], y: -at[1], w, h }
    // As big as the sheet is with its margin, whether it has it now or not.
    const most = (w - 2 * margin.x) * (h - 2 * margin.y) * (1 + 2 * GLIDE_MARGIN) ** 2
    const shown = new Set<string>()
    const photo = (href: string) => {
      shown.add(href)
      return this.photo(href)
    }
    layers.sort((a, b) => (a.host.compareDocumentPosition(b.host) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    if (solid) {
      ctx.fillStyle = '#fbfbf9'
      ctx.fillRect(0, 0, pw, ph)
    } else ctx.clearRect(0, 0, pw, ph)
    this.under = null
    putUnder(canvas, null)
    layers.forEach((layer, i) =>
      paintPicture({ ctx, base, view, clean: !i, moved: layer.moved, inks: layer.inks, photo, aside: (n, like) => this.aside(n, like.width, like.height), keep: this.keep, most, hatches: PLAN_HATCHES.items, without: left.marks }, layer.marks),
    )
    for (const href of this.photos.keys()) if (!shown.has(href)) this.photos.delete(href)
    if (this.keep.kept && !all.some(l => anyFaded(l.marks))) this.forget()
    // As big as the sheet each, and wanted only while it is painted.
    for (const c of this.asides) c.width = c.height = 1
    trace(`paint ${this.name}`, began)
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
  if (!sheet) on.set(name, (sheet = new Sheet(name)))
  const [tint, house] = [on.get('tint'), on.get('house')]
  if (tint && house) {
    tint.twin = house
    house.twin = tint
  }
  return sheet
}

const turns = new Set<Sheet>()
let turning = false
export function holdSheets(t: GlideTransform, size: { w: number; h: number }): void {
  for (const s of mounted) s.hold(t, size)
  if (turning || !turns.size) return
  turning = true
  const next = () => {
    const [s] = turns
    if (s) {
      turns.delete(s)
      s.release()
      requestAnimationFrame(() => requestAnimationFrame(next))
    } else turning = false
  }
  requestAnimationFrame(() => requestAnimationFrame(next))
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
