// Opening a builder's plan PDF in the browser with the pdf.js the app already reads drawings
// with (src/site/pdfLoad.ts): a small picture of every page to pick the floor plan from, then
// the picked page drawn large with its words and line work read off it.

import type { Vec2 } from '../lib/geom'
import { pdfjs } from '../site/pdfLoad'
import { pathsFromOps, textsFromItems, type OpCodes, type VectorPage } from '../site/pdfVector'

export interface PageThumb {
  page: number
  /** A small picture of the page (object URL). */
  url: string
  /** "Floor Plan", from its title block, when it says. */
  title: string | null
  /** The page reads as a floor plan: its title says so. */
  floorPlan: boolean
}

export interface PlanPdf {
  name: string
  pages: PageThumb[]
  bytes: Uint8Array
}

export interface PlanPage {
  page: number
  /** The page drawn large (object URL), the way up it's read; the line work is turned to match. */
  url: string
  vector: VectorPage
}

/** Most pages offered: a plan set is rarely longer, and each picture takes memory. */
const MAX_PAGES = 30
const THUMB_PX = 220
const PAGE_PX = 2400

type Doc = Awaited<ReturnType<Awaited<ReturnType<typeof pdfjs>>['getDocument']>['promise']>

async function open(bytes: Uint8Array) {
  const lib = await pdfjs()
  // pdf.js takes the bytes over to its worker: give it a copy, so they can be read again.
  const task = lib.getDocument({ data: bytes.slice() })
  return { lib, task, doc: (await task.promise) as Doc }
}

/** The page's own turn (degrees clockwise): drawing programs often keep a page on its side and turn it to read. */
const turnOf = (rotate: number) => ((Math.round(rotate / 90) % 4) + 4) % 4

/**
 * A page's words and line work turned with it: `rotate` degrees clockwise, as pdf.js draws the
 * page, still in points from the bottom left corner with y up.
 */
export function turnVector(v: VectorPage, rotate: number): VectorPage {
  const turn = turnOf(rotate)
  if (!turn) return v
  const { width: w, height: h } = v
  const at = ([x, y]: Vec2): Vec2 => (turn === 1 ? [y, w - x] : turn === 2 ? [w - x, h - y] : [h - y, x])
  return {
    ...v,
    width: turn === 2 ? w : h,
    height: turn === 2 ? h : w,
    texts: v.texts.map(t => {
      const [x, y] = at([t.x, t.y])
      // Kept between −180 and 180, as the words come (textsFromItems).
      const angle = t.angle - turn * 90
      return { ...t, x, y, angle: angle <= -180 ? angle + 360 : angle }
    }),
    paths: v.paths.map(p => ({ ...p, pts: p.pts.map(at) })),
  }
}

/** The page drawn as a picture the way up it's read, its longest side `longPx`: an object URL. */
async function draw(page: Awaited<ReturnType<Doc['getPage']>>, longPx: number): Promise<string> {
  const view = page.view
  const scale = longPx / Math.max(view[2] - view[0], view[3] - view[1])
  const viewport = page.getViewport({ scale, rotation: turnOf(page.rotate) * 90 })
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(viewport.width)
  canvas.height = Math.round(viewport.height)
  await page.render({ canvas, viewport, background: '#ffffff' }).promise
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('The page could not be drawn.'))), 'image/png'))
  return URL.createObjectURL(blob)
}

/** What a title block calls its drawing: "Drawing title: Floor Plan". */
function drawingTitle(words: string[]): string | null {
  const text = words.join(' ')
  const m = /drawing\s*(?:title|name)?\s*:\s*([A-Za-z][A-Za-z0-9 \-–]{2,40}?)(?=\s+(?:scale|paper|drawing|date|sheet|project|rev)\b|$)/i.exec(text)
  return m ? m[1].trim() : null
}

const isFloorPlanTitle = (t: string | null) => !!t && /floor\s*plan|\bplan\b.*\bfloor\b|^ground floor|^plan$/i.test(t) && !/setout|set out|roof|site/i.test(t)

/** Open a PDF and draw a small picture of each page. */
export async function openPlanPdf(file: File): Promise<PlanPdf> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const { task, doc } = await open(bytes)
  try {
    const pages: PageThumb[] = []
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n++) {
      const page = await doc.getPage(n)
      const url = await draw(page, THUMB_PX)
      const words = ((await page.getTextContent()).items as { str?: string }[]).map(i => i.str ?? '').filter(Boolean)
      const title = drawingTitle(words)
      pages.push({ page: n, url, title, floorPlan: isFloorPlanTitle(title) })
    }
    return { name: file.name, pages, bytes }
  } finally {
    void task.destroy()
  }
}

/** Draw one page large and read its words and line work. */
export async function readPlanPage(pdf: PlanPdf, n: number): Promise<PlanPage> {
  const { lib, task, doc } = await open(pdf.bytes)
  try {
    const page = await doc.getPage(n)
    const view = page.view
    const url = await draw(page, PAGE_PX)
    const content = await page.getTextContent()
    const ops = await page.getOperatorList()
    const { paths, imageCover } = pathsFromOps(ops.fnArray, ops.argsArray, lib.OPS as unknown as OpCodes, view)
    const vector: VectorPage = { width: view[2] - view[0], height: view[3] - view[1], texts: textsFromItems(content.items as unknown[], view), paths, imageCover }
    return { page: n, url, vector: turnVector(vector, page.rotate) }
  } finally {
    void task.destroy()
  }
}
