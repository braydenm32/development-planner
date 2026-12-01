// The plan holds still: it moves only when the person moves it, or asks for a fit (Fit house,
// Fit block, a project opening). A card, panel, toast or the live section opening or closing,
// drawing the first walls, a delete, undo and redo, and a change of level all leave every point
// of the plan under the same pixel of the page. These are the sums the plan view uses for that.

import type { Vec2 } from '../lib/geom'
import type { Insets } from '../components/canvasFrame'
import { anchorView, screenToWorld, worldToScreen, type Pt } from '../phone/gestures'

export interface HeldView {
  cx: number
  cy: number
  k: number
}

/** Where the plan's canvas sits on the page, and its size (px). */
export interface CanvasBox {
  l: number
  t: number
  w: number
  h: number
}

/**
 * The canvas has changed size or place on the page (a panel beside it opened or closed): the
 * same view, moved so every point of the plan stays under the same pixel of the page.
 */
export function keepOnPage<V extends HeldView>(v: V, rho: number, from: CanvasBox, to: CanvasBox): V {
  if (from.l === to.l && from.t === to.t && from.w === to.w && from.h === to.h) return v
  const corner = screenToWorld(v, rho, from, [0, 0])
  return anchorView(v, rho, to, corner, [from.l - to.l, from.t - to.t], v.k) as V
}

/**
 * Whether all these points (house frame) show in the part of the canvas nothing covers, with
 * `pad` pixels to spare. A jump to something (a list's row, Go to fix) moves the plan only when not.
 */
export function allInView(v: HeldView, rho: number, size: { w: number; h: number }, insets: Insets | null, pts: Vec2[], pad = 24): boolean {
  if (!pts.length) return true
  const ins = insets ?? { l: 0, r: 0, t: 0, b: 0 }
  return pts.every(p => {
    const [x, y] = worldToScreen(v, rho, size, p as Pt)
    return x >= ins.l + pad && x <= size.w - ins.r - pad && y >= ins.t + pad && y <= size.h - ins.b - pad
  })
}
