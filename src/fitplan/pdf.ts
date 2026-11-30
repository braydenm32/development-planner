// Opening a builder's plan PDF in the browser with the pdf.js the app already reads drawings
// with (src/site/pdfLoad.ts): a small picture of every page to pick the floor plan from, then
// the picked page drawn large with its words and line work read off it.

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
  /** The page drawn large (object URL), unturned so it lines up with the line work. */
  url: string
  /** Pixels of the picture per page point. */
  pxPerPoint: number
  vector: VectorPage
}

/** Most pages offered: a plan set is rarely longer, and each picture takes memory. */
export const MAX_PAGES = 30
const THUMB_PX = 220
const PAGE_PX = 2400

type Doc = Awaited<ReturnType<Awaited<ReturnType<typeof pdfjs>>['getDocument']>['promise']>

async function open(bytes: Uint8Array) {
  const lib = await pdfjs()
  // pdf.js takes the bytes over to its worker: give it a copy, so they can be read again.
  const task = lib.getDocument({ data: bytes.slice() })
  return { lib, task, doc: (await task.promise) as Doc }
}

async function draw(page: Awaited<ReturnType<Doc['getPage']>>, longPx: number): Promise<{ url: string; scale: number }> {
  const view = page.view
  const scale = longPx / Math.max(view[2] - view[0], view[3] - view[1])
  const viewport = page.getViewport({ scale, rotation: 0 })
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(viewport.width)
  canvas.height = Math.round(viewport.height)
  await page.render({ canvas, viewport, background: '#ffffff' }).promise
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('The page could not be drawn.'))), 'image/png'))
  return { url: URL.createObjectURL(blob), scale: canvas.width / (view[2] - view[0]) }
}

/** What a title block calls its drawing: "Drawing title: Floor Plan". */
export function drawingTitle(words: string[]): string | null {
  const text = words.join(' ')
  const m = /drawing\s*(?:title|name)?\s*:\s*([A-Za-z][A-Za-z0-9 \-–]{2,40}?)(?=\s+(?:scale|paper|drawing|date|sheet|project|rev)\b|$)/i.exec(text)
  return m ? m[1].trim() : null
}

export const isFloorPlanTitle = (t: string | null) => !!t && /floor\s*plan|\bplan\b.*\bfloor\b|^ground floor|^plan$/i.test(t) && !/setout|set out|roof|site/i.test(t)

/** Open a PDF and draw a small picture of each page. */
export async function openPlanPdf(file: File): Promise<PlanPdf> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const { task, doc } = await open(bytes)
  try {
    const pages: PageThumb[] = []
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n++) {
      const page = await doc.getPage(n)
      const { url } = await draw(page, THUMB_PX)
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
    const { url, scale } = await draw(page, PAGE_PX)
    const content = await page.getTextContent()
    const ops = await page.getOperatorList()
    const { paths, imageCover } = pathsFromOps(ops.fnArray, ops.argsArray, lib.OPS as unknown as OpCodes, view)
    const vector: VectorPage = { width: view[2] - view[0], height: view[3] - view[1], texts: textsFromItems(content.items as unknown[], view), paths, imageCover }
    return { page: n, url, pxPerPoint: scale, vector }
  } finally {
    void task.destroy()
  }
}
