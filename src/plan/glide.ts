// Panning and zooming the plan without redrawing it.
//
// The plan is drawn in screen pixels, so a new view means every line on it is worked out and
// painted again: the cost of one frame of a pan grows with what's on the plan (a survey picture,
// the aerial photo, ground tint, three floors of walls). While a pan or zoom is under way the
// plan as it was last drawn is moved and scaled as a picture instead, which the graphics card
// does for the same small cost whatever is on it. It is drawn afresh when the move stops, or
// has gone far enough that the picture would run out or go soft.
//
// So the picture has something to show at its edges, the drawing is kept a margin bigger than
// the canvas (its own box, so every browser paints it). The margin is put on while the plan is
// at rest, not as a move starts: painting the bigger drawing is the slow step, and at the start
// of a move it showed as a pause before the plan followed the hand.

import { trace, tried } from './tryout'

/** A view of the plan: its centre in the house's frame (m) and its scale (px per m). */
export interface GlideView {
  cx: number
  cy: number
  k: number
}

/** Where the plan as drawn goes on the canvas: scaled by `s` about its top left, then moved by `tx`, `ty` (px). */
export interface GlideTransform {
  s: number
  tx: number
  ty: number
}

interface Size {
  w: number
  h: number
}

/** How much wider and taller than the canvas the drawing is made while it's moved, on each side (a share of the canvas). */
export const GLIDE_MARGIN = 0.25
/** The picture is drawn afresh once it would show this much bigger (soft) than it was drawn. */
export const GLIDE_MAX_SCALE = 2
/** How long after the last wheel or trackpad move shows the plan is drawn afresh, at the least and at the most (ms). */
const GLIDE_REST_MS = 140
const GLIDE_LONGEST_REST_MS = 1000
/** Moves of a wheel further apart than this are one at a time, each with its own drawing (ms). */
export const GLIDE_APART_MS = 400
/** Of a move that outruns its picture, the most that is spent drawing it afresh on the way: one part in this many. */
const DRAWING_SHARE = 4
/** How long a view has to stay put before the drawing gets its margin (ms). */
export const GLIDE_WARM_MS = 350

/** A point of the house's frame on the canvas, in the view `v` with the page turned by `rho`. */
function onCanvas(p: [number, number], v: GlideView, rho: number, size: Size): [number, number] {
  const x = p[0] - v.cx
  const y = p[1] - v.cy
  const rc = Math.cos(rho)
  const rs = Math.sin(rho)
  return [(x * rc - y * rs) * v.k + size.w / 2, -(x * rs + y * rc) * v.k + size.h / 2]
}

/** What takes the plan drawn at `from` to where it is in the view `to`: every point lands where a fresh drawing would put it. */
export function glideTransform(from: GlideView, to: GlideView, rho: number, size: Size): GlideTransform {
  const s = to.k / from.k
  // The new view's centre, on the plan as drawn, goes to the middle of the canvas.
  const c = onCanvas([to.cx, to.cy], from, rho, size)
  return { s, tx: size.w / 2 - s * c[0], ty: size.h / 2 - s * c[1] }
}

/** Has the picture run out: moved or shrunk past its margin, or grown soft? */
export function glideSpent(t: GlideTransform, size: Size): boolean {
  if (t.s > GLIDE_MAX_SCALE) return true
  const mx = GLIDE_MARGIN * size.w
  const my = GLIDE_MARGIN * size.h
  // The drawing with its margin, where it is now, has to cover the canvas.
  return t.tx - t.s * mx > 0 || t.ty - t.s * my > 0 || t.tx + t.s * (size.w + mx) < size.w || t.ty + t.s * (size.h + my) < size.h
}

/**
 * How long a wheel or trackpad has to be still to have stopped (ms), its moves so far having come
 * `gap` apart and the last drawing having taken `cost`. On a computer that draws slowly the moves come
 * in slowly too: a wait shorter than the time between two of them had the plan drawn afresh for each,
 * which made the next slower still. Nor is a drawing begun sooner than it takes to make: stopping the
 * hand for one that a next move throws away is the worse of the two.
 */
export const glideRest = (gap: number, cost: number): number => Math.min(GLIDE_LONGEST_REST_MS, Math.max(GLIDE_REST_MS, Math.min(GLIDE_APART_MS, 2.5 * gap), cost))

/**
 * How long until a plan whose picture has run out may be drawn afresh part way through the move (ms):
 * straight away, unless it was drawn so lately that the move would be mostly drawing. Until then the
 * picture goes on moving, with bare paper past its edge. `cost`: what the last such drawing took, and
 * `since` how long ago it showed.
 */
export const glideWait = (cost: number, since: number): number => Math.max(0, (DRAWING_SHARE - 1) * cost - since)

/** The plan's drawing, the canvas sheets and the layer over it (src/plancanvas), and what's pinned on the plan beside them. */
const DRAWN = ':scope > .plan-svg, :scope > .plan-canvas, :scope > .plan-over'
const PINNED = ':scope > .plan-ground-pin, :scope > .cm-pin'

/** Where a canvas not painted again since the view changed goes from where it was painted. */
const unders = new WeakMap<Element, GlideTransform>()
const placedAt = new WeakMap<Element, GlideTransform | null>()
export const after = (t: GlideTransform, u: GlideTransform | null): GlideTransform => (u ? { s: t.s * u.s, tx: t.s * u.tx + t.tx, ty: t.s * u.ty + t.ty } : t)
export function putUnder(el: HTMLElement, u: GlideTransform | null): void {
  if (u) unders.set(el, u)
  else unders.delete(el)
  const t = placedAt.get(el.parentElement!) ?? null
  el.style.transform = t || u ? css(after(t ?? { s: 1, tx: 0, ty: 0 }, u)) : ''
}
const css = (t: GlideTransform) => `translate(${t.tx}px, ${t.ty}px) scale(${t.s})`

const MARGIN_STYLES = ['position', 'left', 'top', 'width', 'height', 'transform', 'transformOrigin', 'willChange'] as const

/**
 * The canvas a plan drawing fills: the drawing itself, or what it sits in while it has its
 * margin (when it is bigger than the canvas, and starts above and left of it). What measures
 * the plan on the page measures this.
 */
export const canvasOf = (svg: Element): Element => ((svg as HTMLElement).dataset?.glide && svg.parentElement) || svg

/** The margin a drawing has at the moment (px), as warmGlide gave it: its zero is this far in from its corner. */
export function glideMargin(el: HTMLElement | SVGElement): { x: number; y: number } {
  const [w, h] = el.dataset.glide?.split('x').map(Number) ?? [0, 0]
  return { x: Math.round(GLIDE_MARGIN * w), y: Math.round(GLIDE_MARGIN * h) }
}

/**
 * Give the drawing its margin ahead of a move, where it is: a quarter bigger all round, so a pan
 * has edges to show from its first frame. Done while nothing is happening, since painting the
 * bigger drawing is the one slow step of a move.
 */
export function warmGlide(stage: HTMLElement): void {
  const w = stage.clientWidth
  const h = stage.clientHeight
  if (!w || !h) return
  const mx = Math.round(GLIDE_MARGIN * w)
  const my = Math.round(GLIDE_MARGIN * h)
  const key = `${w}x${h}`
  for (const el of stage.querySelectorAll<SVGSVGElement>(DRAWN)) {
    if (el.dataset.glide === key || (el.tagName === 'CANVAS' && tried('nomargin'))) continue
    trace('warm')
    el.dataset.glide = key
    // (A canvas works its margin out as it paints.)
    if (el.tagName !== 'CANVAS') el.setAttribute('viewBox', `${-mx} ${-my} ${w + 2 * mx} ${h + 2 * my}`)
    el.style.position = 'absolute'
    el.style.left = `${-mx}px`
    el.style.top = `${-my}px`
    el.style.width = `${w + 2 * mx}px`
    el.style.height = `${h + 2 * my}px`
    el.style.transformOrigin = `${mx}px ${my}px`
    el.style.willChange = 'transform'
  }
}

/** A drawing new to the stage (a canvas, when the plan goes back onto them after a print or a picture) has the margin the others have: put on as a pan began, it had to be painted then. */
export function joinGlide(stage: HTMLElement): void {
  if (stage.querySelector('.plan-svg[data-glide]')) warmGlide(stage)
}

/** Take the margin off: the drawing is the canvas's size again. For views that change frame by frame without a picture (moving the house, a zoom button), which would paint the margin every frame. */
export function coolGlide(stage: HTMLElement): void {
  for (const el of stage.querySelectorAll<SVGSVGElement>(DRAWN)) {
    if (!el.dataset.glide) continue
    trace('cool')
    unders.delete(el)
    delete el.dataset.glide
    el.removeAttribute('viewBox')
    for (const k of MARGIN_STYLES) el.style[k] = ''
  }
  for (const el of stage.querySelectorAll<HTMLElement>(PINNED)) el.style.translate = ''
}

/**
 * Move the plan as drawn (null puts it back where it was drawn, keeping its margin for the next
 * move). `stage` is the canvas: the element the plan's drawing fills. Set straight on the page,
 * not through React: a move costs no redraw.
 */
export function placeGlide(stage: HTMLElement, t: GlideTransform | null): void {
  const still = !t || (Math.abs(t.s - 1) < 1e-9 && Math.abs(t.tx) < 1e-6 && Math.abs(t.ty) < 1e-6)
  if (!still) warmGlide(stage)
  placedAt.set(stage, still ? null : t)
  for (const el of stage.querySelectorAll<SVGSVGElement>(DRAWN)) {
    if (still) {
      if (el.dataset.glide) el.style.transform = unders.has(el) ? css(unders.get(el)!) : ''
    } else el.style.transform = css(after(t, unders.get(el) ?? null))
  }
  // What's pinned on the plan keeps its size and goes where its point goes.
  for (const el of stage.querySelectorAll<HTMLElement>(PINNED)) {
    if (still) {
      el.style.translate = ''
      continue
    }
    const x = el.offsetLeft
    const y = el.offsetTop
    el.style.translate = `${(t.s - 1) * x + t.tx}px ${(t.s - 1) * y + t.ty}px`
  }
}
