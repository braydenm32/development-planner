// What floats over the plan and takes taps there: the view buttons, the tool rail, the Key, the section strip, and the
// tool's hint box and the level chip (TI-16). Measured
// where they really are, since on a phone the view buttons go into two or three columns when the
// sheet leaves them little height (AP-10), so what the plan puts under a finger (a suggested
// wall's Add and Dismiss) can keep out from under them.

import { canvasOf } from '../plan/glide'
import { useEffect, useState, type RefObject } from 'react'

export interface Box {
  x0: number
  y0: number
  x1: number
  y1: number
}

/** What covers the plan, in the plan's own pixels. */
export const COVERS = '.canvas-controls > *, .tool-rail, .view-edit, .plan-actions > *, .sstrip, .plan-status, .level-chip'

/** The boxes of `els` relative to `to`, those with any size. */
export function boxesIn(to: { left: number; top: number }, els: { getBoundingClientRect: () => { left: number; top: number; right: number; bottom: number; width: number; height: number } }[]): Box[] {
  const out: Box[] = []
  for (const e of els) {
    const r = e.getBoundingClientRect()
    if (r.width > 0 && r.height > 0) out.push({ x0: r.left - to.left, y0: r.top - to.top, x1: r.right - to.left, y1: r.bottom - to.top })
  }
  return out
}

const same = (a: Box[], b: Box[]) => a.length === b.length && a.every((x, i) => Math.abs(x.x0 - b[i].x0) < 1 && Math.abs(x.y0 - b[i].y0) < 1 && Math.abs(x.x1 - b[i].x1) < 1 && Math.abs(x.y1 - b[i].y1) < 1)

/**
 * The boxes over the plan `svg`, kept up to date as the window, the sheet or the buttons change.
 * `on` false measures nothing (no suggestions to place).
 */
export function useCovers(svg: RefObject<Element | null>, on: boolean): Box[] {
  const [boxes, setBoxes] = useState<Box[]>([])
  useEffect(() => {
    if (!on || typeof ResizeObserver === 'undefined') return
    const shell = svg.current?.closest('.shell-main') ?? null
    const measure = () => {
      const el = svg.current
      if (!el || !shell) return
      const next = boxesIn(canvasOf(el).getBoundingClientRect(), [...shell.querySelectorAll(COVERS)])
      setBoxes(prev => (same(prev, next) ? prev : next))
    }
    measure()
    const ro = new ResizeObserver(measure)
    if (svg.current) ro.observe(svg.current)
    for (const e of shell?.querySelectorAll(`.canvas-controls, ${COVERS}`) ?? []) ro.observe(e)
    // A sheet dragged taller moves the buttons without resizing the plan.
    const mo = new MutationObserver(measure)
    if (shell) mo.observe(shell, { attributes: true, attributeFilter: ['style', 'class'], subtree: false })
    window.addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      mo.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [svg, on])
  return on ? boxes : []
}

/** Whether a tab (or anything in a row that scrolls sideways) is cut off by the row's edges (AP-20). */
export const cutOff = (item: { left: number; right: number }, row: { left: number; right: number }) => item.left < row.left - 0.5 || item.right > row.right + 0.5
