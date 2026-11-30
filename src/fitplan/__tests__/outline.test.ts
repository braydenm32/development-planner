// Reading a house's outline from a builder's plan PDF. The plan here is made up and drawn with the
// app's own PDF writer the way a drafter's CAD export draws one: an L-shaped house at 1:100 on A3,
// its outside walls as pairs of lines with doorways and a run of sliding doors left open, inner
// walls, furniture, a tiled floor's hatching, trees, the lot boundary dashed as separate strokes,
// dimensions and a title block. Then it's read back through pdf.js as a dropped-in PDF is.

import { describe, expect, it } from 'vitest'
import { signedArea, type Vec2 } from '../../lib/geom'
import { PdfDocument, type PdfPage } from '../../share/pdfWriter'
import { pathsFromOps, textsFromItems, type OpCodes, type VectorPage, type VPath } from '../../site/pdfVector'
import { insetRing, outlineInMetres } from '../house'
import { mainAxis, readOutlines } from '../outline'
import { readTitle, titleScale } from '../scale'

const PT = 72 / 25.4
/** Where the house's lower left corner is on the paper (mm). */
const AT: Vec2 = [90, 80]
// The outside of the walls on the paper (mm): 14 m by 10 m less a 6 m by 4 m corner, at 1:100.
const OUTER: Vec2[] = [
  [0, 0],
  [140, 0],
  [140, 60],
  [80, 60],
  [80, 100],
  [0, 100],
]
const OUTER_M2 = 116
const INNER = insetRing(OUTER, 2.7)
const on = ([x, y]: Vec2): Vec2 => [AT[0] + x, AT[1] + y]

/** A wall face from a to b, with gaps left (as fractions along it). */
function face(pg: PdfPage, a: Vec2, b: Vec2, gaps: [number, number][] = []) {
  let t = 0
  const at = (u: number): Vec2 => on([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u])
  for (const [g0, g1] of [...gaps, [1, 1] as [number, number]]) {
    if (g0 > t) pg.line(at(t), at(g0))
    t = g1
  }
}

function syntheticPlan(): Uint8Array {
  const doc = new PdfDocument('Synthetic floor plan')
  const pg = doc.addPage(420, 297)
  // The sheet's border and its title block.
  pg.lineWidth(0.5).stroke([0, 0, 0]).rect(10, 10, 400, 277, 'stroke')
  pg.rect(310, 10, 100, 45, 'stroke')
  pg.line([310, 30], [410, 30])
  pg.text(314, 46, 'Drawing title: Floor plan', { size: 3 })
  pg.text(314, 38, 'Scale: 1:100 Paper size: A3', { size: 3 })
  pg.text(314, 20, 'Drawn: AB  Date: 01/11/2026', { size: 2.5 })

  // The lot boundary, dash-dot, as separate strokes and dots.
  pg.lineWidth(0.35)
  const lot: Vec2[] = [
    [50, 40],
    [280, 40],
    [280, 260],
    [50, 260],
  ]
  lot.forEach((a, i) => {
    const b = lot[(i + 1) % 4]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    for (let s = 0; s < len; s += 8) {
      const p = (u: number): Vec2 => [a[0] + ((b[0] - a[0]) * u) / len, a[1] + ((b[1] - a[1]) * u) / len]
      pg.line(p(s), p(Math.min(s + 5, len)))
      if (s + 6.5 < len) pg.line(p(s + 6.5), p(s + 6.5))
    }
  })

  // Outside walls: outer and inner faces, heavy. A front door in the bottom wall, sliding doors 2.4 m wide on the right.
  pg.lineWidth(0.5).stroke([0, 0, 0])
  const doors: Record<number, [number, number][]> = { 0: [[30 / 140, 39 / 140]], 1: [[0.25, 0.65]], 5: [[0.4, 0.49]] }
  OUTER.forEach((a, i) => face(pg, a, OUTER[(i + 1) % OUTER.length], doors[i]))
  INNER.forEach((a, i) => face(pg, a, INNER[(i + 1) % INNER.length], doors[i]))
  // Door leaves and swings, thin.
  pg.lineWidth(0.13).line(on([30, 0]), on([30, 9]))
  // Inner walls: 90 mm studs, medium.
  pg.lineWidth(0.25)
  face(pg, [60, 2.7], [60, 57.3], [[0.3, 0.45]])
  face(pg, [60.9, 2.7], [60.9, 57.3], [[0.3, 0.45]])
  face(pg, [2.7, 50], [60, 50], [[0.6, 0.75]])
  face(pg, [2.7, 50.9], [60, 50.9], [[0.6, 0.75]])

  // Furniture: a bed, a table and chairs, grey and thin.
  pg.lineWidth(0.13).stroke([0.4, 0.4, 0.4])
  pg.rect(on([10, 60])[0], on([10, 60])[1], 15, 20, 'stroke')
  pg.rect(on([90, 20])[0], on([90, 20])[1], 18, 10, 'stroke')
  for (const c of [85, 113]) pg.circle(on([c, 25])[0], on([c, 25])[1], 2, 'stroke')
  // A tiled bathroom's hatching.
  pg.lineWidth(0.1)
  for (let k = 0; k <= 20; k += 2) pg.line(on([62 + k, 30]), on([62, 30 + k]))

  // Trees in the yard, and a path.
  pg.lineWidth(0.18).stroke([0.2, 0.5, 0.2])
  pg.circle(240, 220, 15, 'stroke')
  pg.circle(70, 220, 10, 'stroke')
  pg.lineWidth(0.18).stroke([0.3, 0.3, 0.3]).rect(on([30, -40])[0], on([30, -40])[1], 9, 40, 'stroke')

  // A dimension along the bottom, with its figure.
  pg.lineWidth(0.13).stroke([0, 0, 0])
  pg.line(on([0, -8]), on([140, -8]))
  for (const x of [0, 140]) pg.line(on([x, -10]), on([x, -6]))
  pg.text(on([65, -7])[0], on([65, -7])[1], '14000', { size: 2.5 })
  pg.text(on([20, 20])[0], on([20, 20])[1], 'LIVING', { size: 3 })
  return doc.output()
}

async function readPage(bytes: Uint8Array): Promise<VectorPage> {
  const lib = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const task = lib.getDocument({ data: bytes })
  const pdf = await task.promise
  const page = await pdf.getPage(1)
  const view = page.view
  const content = await page.getTextContent()
  const ops = await page.getOperatorList()
  const { paths, imageCover } = pathsFromOps(ops.fnArray, ops.argsArray, lib.OPS as unknown as OpCodes, view)
  const out = { width: view[2] - view[0], height: view[3] - view[1], texts: textsFromItems(content.items as unknown[], view), paths, imageCover }
  await task.destroy()
  return out
}

describe('reading the outline of a made-up builder’s plan', async () => {
  const page = await readPage(syntheticPlan())
  const title = readTitle(page.texts.map(t => t.str))
  const scale = titleScale(title, page)

  it('reads its scale from the title block', () => {
    expect(title).toEqual({ scale: 100, paper: 'A3' })
    expect(scale!.metresPerPoint).toBeCloseTo(0.1 / PT, 6)
  })

  const readings = readOutlines(page, { metresPerPoint: scale!.metresPerPoint })

  it('reads the outside of the walls as its best reading, through the doorways, past the furniture, hatching, trees, boundary and title block', () => {
    expect(readings.length).toBeGreaterThan(0)
    const best = readings[0]
    expect(Math.abs(best.area - OUTER_M2)).toBeLessThan(OUTER_M2 * 0.03)
    expect(best.pts).toHaveLength(6)
    // Each corner within 15 cm of the drawing's.
    const metres = outlineInMetres(best.pts, scale!.metresPerPoint)
    const want = OUTER.map(([x, y]) => [x / 10, y / 10] as Vec2)
    for (const w of want) expect(Math.min(...metres.map(m => Math.hypot(m[0] - w[0], m[1] - w[1]))), `corner ${w}`).toBeLessThan(0.15)
    expect(signedArea(best.pts)).toBeGreaterThan(0)
  })

  it('never offers the lot or the title block as the house', () => {
    // The lot is 23 m by 22 m; the title block's boxes 10 m by 2 to 4.5 m.
    for (const r of readings) {
      expect(r.area).toBeLessThan(300)
      const xs = r.pts.map(p => p[0] / PT)
      expect(Math.min(...xs)).toBeLessThan(300)
    }
  })

  it('reads nothing at no scale, or from a blank page', () => {
    expect(readOutlines(page, { metresPerPoint: 0 })).toEqual([])
    expect(readOutlines({ ...page, paths: [] }, { metresPerPoint: scale!.metresPerPoint })).toEqual([])
  })
})

describe('the drawing’s main direction', () => {
  const line = (a: Vec2, b: Vec2): VPath => ({ pts: [a, b], closed: false, stroke: '#000000', fill: null, width: 1, dash: [], curved: false })
  it('is square for a square drawing, and follows a turned one to a tenth of a degree', () => {
    const square = [line([0, 0], [100, 0]), line([100, 0], [100, 50]), line([0, 0], [0, 50])]
    expect(Math.abs(mainAxis(square))).toBeLessThan(1e-9)
    for (const deg of [12.3, 30, 44.6, 89.95]) {
      const t = (deg * Math.PI) / 180
      const turned = square.map(l => line(...(l.pts.map(([x, y]) => [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)]) as [Vec2, Vec2])))
      const got = (mainAxis(turned) * 180) / Math.PI
      // A quarter turn either way is the same direction.
      expect(Math.min(Math.abs(got - deg), Math.abs(got - deg + 90), Math.abs(got - deg - 90)), `${deg}°`).toBeLessThan(0.1)
    }
  })
})
