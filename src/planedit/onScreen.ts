// Points of the plan on the screen and back, from where it is looked at. And the same plan with its house
// moved or turned on the block, the block staying where it is on the screen: how a drag of the house is shown.

import type { Vec2 } from '../lib/geom'
import { planTurn } from '../lib/orientation'
import type { Placement } from '../plan/model'
import { centreWithBlockStill } from '../plan/placement'
import type { View } from './types'
import type { PlanScreen } from './useViewport'

/** House frame to screen pixels and back, for a view turned by `rho` (anticlockwise) on a canvas of this size. */
export function onScreen(v: View, rho: number, size: { w: number; h: number }) {
  const rc = Math.cos(rho)
  const rs = Math.sin(rho)
  const S = (p: Vec2): Vec2 => {
    const x = p[0] - v.cx
    const y = p[1] - v.cy
    return [(x * rc - y * rs) * v.k + size.w / 2, -(x * rs + y * rc) * v.k + size.h / 2]
  }
  const W = (sx: number, sy: number): Vec2 => {
    const qx = (sx - size.w / 2) / v.k
    const qy = -(sy - size.h / 2) / v.k
    return [qx * rc + qy * rs + v.cx, -qx * rs + qy * rc + v.cy]
  }
  const path = (pts: Vec2[], close = true) =>
    pts.length ? `M${pts.map(p => S(p).map(n => n.toFixed(1)).join(' ')).join('L')}${close ? 'Z' : ''}` : ''
  /** The view as one word: what is worked out for the screen is worked out again only when it changes. */
  const viewSig = `${v.cx} ${v.cy} ${v.k} ${rho} ${size.w} ${size.h}`
  return { v, rho, rc, rs, k: v.k, S, W, path, viewSig }
}

/** The screen with the house put at `to` instead of `from`, and the block left where it is. */
export function screenAt(screen: PlanScreen, up: 'house' | number, from: Placement, to: Placement): PlanScreen {
  const at = (v: View) => {
    const [cx, cy] = centreWithBlockStill([v.cx, v.cy], from, to)
    return onScreen({ ...v, cx, cy }, planTurn(up, to.rotation), screen.size)
  }
  const paper = at(screen.paper.v)
  return { ...screen, ...at(screen.v), paper: { ...screen.paper, v: paper.v, S: paper.S, path: paper.path, viewSig: paper.viewSig } }
}

/** What moves a drawing of the house made for one screen to where another has it: an SVG transform. */
export function carryTo(from: PlanScreen, to: PlanScreen): string {
  const [p0, p1] = [from.S([0, 0]), from.S([1, 0])]
  const [q0, q1] = [to.S([0, 0]), to.S([1, 0])]
  const a = Math.atan2(q1[1] - q0[1], q1[0] - q0[0]) - Math.atan2(p1[1] - p0[1], p1[0] - p0[0])
  if (Math.abs(a) < 1e-9) return `translate(${(q0[0] - p0[0]).toFixed(2)} ${(q0[1] - p0[1]).toFixed(2)})`
  const [c, s] = [Math.cos(a), Math.sin(a)]
  return `matrix(${c.toFixed(8)} ${s.toFixed(8)} ${(-s).toFixed(8)} ${c.toFixed(8)} ${(q0[0] - c * p0[0] + s * p0[1]).toFixed(3)} ${(q0[1] - s * p0[0] - c * p0[1]).toFixed(3)})`
}
