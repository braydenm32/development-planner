// Where the plan's ground is written. Everything on the plan is worked out in screen pixels, so a pan
// has all of it written out again a little further along: a third of a million letters of contours and
// tint, for a drawing that is the same but for where it is. While the ground is on canvases
// (src/plancanvas) it stays as it was written, on paper that is moved along under the window: a pan
// changes no mark of it, and only what came in at the edges is painted.

import type { Vec2 } from '../lib/geom'
import { panBy } from '../phone/gestures'
import { glideTransform } from '../plan/glide'
import { onScreen } from './onScreen'
import type { View } from './types'

interface Size {
  w: number
  h: number
}

/** The ground's own screen: as the plan's, but for `along`, how far from there it is seen (px). */
export type Paper = Pick<ReturnType<typeof onScreen>, 'S' | 'path' | 'viewSig'> & { along: readonly [number, number]; v: View; on: unknown }

/** How far the paper goes along before the ground is written afresh, in windows. What is cut to the window is cut this much wider (GroundOverlay, PlanGrid). */
export const PAPER = 1.5

const STILL = [0, 0] as const
/** Without the last few digits, which are only how a computer adds up. */
const tidy = (n: number) => Math.round(n * 1e4) / 1e4

/**
 * The paper for a view: the one before, moved along, while the view has only been panned. `on`: what else
 * it is good for (the house where it stands on the block: moved, all of the block's lines are where they
 * were on the screen, and not on the paper).
 */
export function paperFor(was: Paper | null, v: View, rho: number, size: Size, on: unknown): Paper {
  const now = onScreen(v, rho, size)
  if (was && was.on === on && was.v.k === v.k && was.viewSig.endsWith(now.viewSig.slice(`${v.cx} ${v.cy}`.length))) {
    const [a, b] = [onScreen(was.v, rho, size).S([v.cx, v.cy]), now.S([v.cx, v.cy])]
    const along = [tidy(b[0] - a[0]), tidy(b[1] - a[1])] as const
    if (Math.abs(along[0]) <= PAPER * size.w && Math.abs(along[1]) <= PAPER * size.h) return along[0] === was.along[0] && along[1] === was.along[1] ? was : { ...was, along }
  }
  return { S: now.S, path: now.path, viewSig: now.viewSig, along: STILL, v, on }
}

/**
 * Where a pan comes to rest: to a whole pixel of the screen from where the plan was last drawn, so a
 * canvas moved there is as sharp as it was, and as everything drawn over it. At most half a pixel off.
 */
export function restOn(drawn: View, to: View, rho: number, size: Size, dpr: number): View {
  const { s, tx, ty } = glideTransform(drawn, to, rho, size)
  if (s !== 1) return to
  const off = (n: number) => Math.round(n * dpr) / dpr - n
  const by: Vec2 = [off(tx), off(ty)]
  return Math.abs(by[0]) < 1e-6 && Math.abs(by[1]) < 1e-6 ? to : panBy(to, rho, by)
}
