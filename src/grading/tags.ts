// Where each suggested wall's tag goes on the screen: beside its line, over the batter side, and
// clear of the tags already placed, so neighbouring walls' tags don't sit on each other.

import type { Vec2 } from '../lib/geom'
import { wallText } from './suggest'

/** The tag's label, and its width (px) with and without its Add and Dismiss buttons. An implied wall is no question, and can't be dismissed. */
export function tagSize(height: number, buttons: boolean, implied = false, open = false) {
  // The earth it holds back, to 10 mm, as its row, the wall's panel and the strip give it.
  const label = open ? `Open edge ${height.toFixed(2)} m` : implied ? `Implied ${height.toFixed(2)} m wall` : `${wallText(height)} wall?`
  const w = label.length * 6.4 + 30
  // Add alone on an implied wall; Add and Dismiss on a suggestion; Add and Slope on an open edge.
  return { label, w, total: w + (buttons ? (open ? 86 : implied ? 38 : 68) : 0) }
}

export interface Box {
  x0: number
  y0: number
  x1: number
  y1: number
}

const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1

/**
 * The middle of each tag's label, in screen pixels: along its line from the middle out towards the
 * ends, on the batter side first and then the other, the first spot that's free; where none is,
 * the spot that overlaps the others least. `avoid`: what covers the plan there (the view buttons,
 * the tool rail), which a tag keeps out from under too. `words`: the plan's own names (rooms, painted
 * ground) and the wall picked, which it keeps off where there's a free spot.
 */
export function placeTags(lines: { A: Vec2; B: Vec2; height: number; implied?: boolean; open?: boolean }[], buttons: boolean, view?: Box, avoid: Box[] = [], words: Box[] = []): Vec2[] {
  const placed: Box[] = []
  const area = (a: Box, b: Box) => (overlaps(a, b) ? (Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * (Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)) : 0)
  return lines.map(({ A, B, height, implied, open }) => {
    const { w, total } = tagSize(height, buttons, implied, open)
    const dx = B[0] - A[0]
    const dy = B[1] - A[1]
    const l = Math.hypot(dx, dy) || 1
    // The levelled ground is on the left of a→b on the site. The plan is drawn turned but never
    // mirrored, so it's on the left on the screen too: with y down, that's (dy, −dx).
    const n: Vec2 = [dy / l, -dx / l]
    const box = (c: Vec2): Box => ({ x0: c[0] - w / 2 - 2, y0: c[1] - 12, x1: c[0] - w / 2 + total + 2, y1: c[1] + 12 })
    // Kept inside the part of the plan nothing covers, so Add and Dismiss are never under the
    // view buttons or off the screen (final check, problem 4): it slides along, away from its line a little.
    const inView = (c: Vec2): Vec2 => {
      if (!view) return c
      const b = box(c)
      // Right and bottom first, then left and top: a tag wider than the view keeps its start in sight.
      let x = c[0] - Math.max(0, b.x1 - view.x1)
      x += Math.max(0, view.x0 - (b.x0 + x - c[0]))
      let y = c[1] - Math.max(0, b.y1 - view.y1)
      y += Math.max(0, view.y0 - (b.y0 + y - c[1]))
      return [x, y]
    }
    // What a spot overlaps: the tags so far, and (weighed heavier, as a tap there hits the button instead) what covers the plan.
    const cost = (c: Vec2) => {
      const b = box(c)
      return placed.reduce((sum, p) => sum + area(p, b), 0) + avoid.reduce((sum, p) => sum + 4 * area(p, b), 0) + words.reduce((sum, p) => sum + area(p, b) / 2, 0)
    }
    // A spot under the view buttons (AP-10) can also slide out to their left, or down below them.
    const spots = (c: Vec2): Vec2[] => {
      const b = box(c)
      const out: Vec2[] = [c]
      for (const a of avoid) {
        if (!overlaps(a, b)) continue
        out.push(inView([c[0] - (b.x1 - a.x0), c[1]]), inView([c[0], c[1] + (a.y1 - b.y0)]))
      }
      return out
    }
    // The first spot clear of every tag so far; failing that, the one that overlaps least.
    let best = null as Vec2 | null
    let least = Infinity
    // -1 is the batter's side, outside the levelled ground (n points into it): the tag sits by its
    // dashed line out there, not over the house's room names; the house side only when that's full.
    // Further out from the line only when nowhere close is clear.
    const look = (offs: number[]) => {
      for (const t of [0.5, 0.35, 0.65, 0.2, 0.8, 0.05, 0.95])
        for (const side of [-1, 1])
          for (const off of offs)
            for (const c of spots(inView([A[0] + dx * t + n[0] * off * side, A[1] + dy * t + n[1] * off * side]))) {
              const hit = cost(c)
              if (hit < least) {
                least = hit
                best = c
              }
              if (!hit) return
            }
    }
    look([16, 40, 64])
    if (least > 0) look([88, 112])
    const at = best ?? inView([(A[0] + B[0]) / 2 - n[0] * 16, (A[1] + B[1]) / 2 - n[1] * 16])
    placed.push(box(at))
    return at
  })
}
