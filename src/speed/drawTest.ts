// The drawing test (Help › Speed): how long this computer's browser takes to draw one
// frame of the plan when a small thing in it changes, and which part of the plan the time goes on.
//
// The plan is one big drawing. Changing anything in it has the browser paint that spot again, with
// every layer under it: the survey picture, the aerial photo, the ground tint, contours, hatching.
// How much that costs differs a great deal from one browser engine to the next (the Mac desktop app
// and Safari are far slower at it than Chrome), and can't be read from the page's own timings: it's
// time spent in the browser, not in the app. So this moves a dot in the drawing for a few frames,
// times them, and does it again with one layer hidden at a time. Nothing in the plan is changed:
// the layers are hidden on the page only and put back, and the report holds times and sizes, no names.

import { create } from 'zustand'
import { paintSheets } from '../plancanvas/sheet'
import { coolGlide, warmGlide } from '../plan/glide'

export interface DrawRow {
  /** What was timed, in plain words. */
  label: string
  /** The usual time for one frame (ms): the middle of the frames timed. */
  ms: number
  /** The slowest of them (ms). */
  worst: number
}

export interface DrawTest {
  running: boolean
  /** Which step is under way, for the progress line. */
  step: string
  /** What was on the page when it ran: sizes and counts. */
  facts: string[]
  rows: DrawRow[]
  /** Why it couldn't run (the plan isn't on screen). */
  problem: string | null
}

export const useDrawTest = create<DrawTest>(() => ({ running: false, step: '', facts: [], rows: [], problem: null }))

/** A layer of the plan drawing, by what it is on the page. */
export interface DrawLayer {
  label: string
  selector: string
  /**
   * Also take the pattern off whatever the stylesheets fill with one (a retaining wall, a pier
   * floor, an easement): hiding those would leave out the wall, not just its hatch.
   */
  unhatch?: boolean
}

/** The layers hidden one at a time. */
export const DRAW_LAYERS: DrawLayer[] = [
  { label: 'survey picture', selector: 'image.site-overlay' },
  { label: 'aerial photo', selector: 'g.map-aerial' },
  { label: 'ground tint', selector: 'g.ground-overlay' },
  { label: 'contours', selector: '.contour-minor, .contour-major, .contour-label' },
  { label: 'hatching', selector: '[fill^="url(#"], .plan-grid', unhatch: true },
  { label: 'words and numbers', selector: 'text' },
]

/** The middle value of a list (0 for none). */
export function middle(xs: number[]): number {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** One timed thing from its frame times: the first frame is left out (it carries the change before it). */
export function rowOf(label: string, gaps: number[]): DrawRow {
  const kept = gaps.length > 2 ? gaps.slice(1) : gaps
  return { label, ms: Math.round(middle(kept)), worst: Math.round(Math.max(0, ...kept)) }
}

/** The test's lines for the speed report. */
export function drawTestLines(t: Pick<DrawTest, 'facts' | 'rows'>): string[] {
  if (!t.rows.length) return []
  return ['Drawing test (one frame, usual / slowest):', ...t.facts.map(f => `  ${f}`), ...t.rows.map(r => `  ${r.ms} ms / ${r.worst} ms  ${r.label}`)]
}

/** The canvases under the plan's drawing. */
const CANVASES = ':scope > canvas.plan-canvas'
const SVG_NS = 'http://www.w3.org/2000/svg'
const frame = () => new Promise<number>(resolve => requestAnimationFrame(resolve))

/** Time `n` frames, with `change` made at the start of each (so each frame has it to draw). */
async function timeFrames(change: (i: number) => void, n = 7): Promise<number[]> {
  // What was set up for this step is drawn first, outside the timing.
  await frame()
  await frame()
  let t = await frame()
  const gaps: number[] = []
  for (let i = 0; i < n; i++) {
    change(i)
    const next = await frame()
    gaps.push(next - t)
    t = next
  }
  return gaps
}

/** What was hidden, on the page only: how many things, and what puts them back. */
export interface Hidden {
  count: number
  back: () => void
}

/** Hide what matches. */
function hide(root: Element, selector: string): Hidden {
  const els = [...root.querySelectorAll<SVGElement>(selector)]
  const was = els.map(el => el.style.display)
  for (const el of els) el.style.display = 'none'
  return { count: els.length, back: () => els.forEach((el, i) => (el.style.display = was[i])) }
}

/** Take the pattern fill off everything filled with one, the stylesheets' own included, leaving the things themselves. */
function unhatch(root: Element): Hidden {
  const els = [...root.querySelectorAll<SVGElement>('*')].filter(el => getComputedStyle(el).fill.startsWith('url('))
  const was = els.map(el => el.style.fill)
  for (const el of els) el.style.fill = 'none'
  return { count: els.length, back: () => els.forEach((el, i) => (el.style.fill = was[i])) }
}

/** Several hidings as one, put back last first: something two of them hid (a contour label is text too) shows again. */
function together(parts: Hidden[]): Hidden {
  return { count: parts.reduce((n, p) => n + p.count, 0), back: () => [...parts].reverse().forEach(p => p.back()) }
}

/** Hide one layer of the plan drawing. */
export const hideLayer = (root: Element, layer: DrawLayer): Hidden => together([hide(root, layer.selector), ...(layer.unhatch ? [unhatch(root)] : [])])

/** Hide every layer at once. */
export const hideLayers = (root: Element, layers: DrawLayer[] = DRAW_LAYERS): Hidden => together(layers.map(l => hideLayer(root, l)))

/** What the plan drawing holds: sizes and counts, no names. */
function factsOf(svg: SVGSVGElement, over: SVGSVGElement | null, sheets: HTMLCanvasElement[]): string[] {
  const box = svg.getBoundingClientRect()
  const dpr = window.devicePixelRatio || 1
  const images = [...svg.querySelectorAll('image')]
  let pathChars = 0
  for (const p of svg.querySelectorAll('path')) pathChars += p.getAttribute('d')?.length ?? 0
  const big = (n: number) => n.toLocaleString('en-AU')
  return [
    `Plan drawing: ${Math.round(box.width)} × ${Math.round(box.height)} px at ${dpr}x (${big(Math.round(box.width * dpr * box.height * dpr))} screen pixels), pan margin ${svg.dataset.glide ? 'on' : 'off'}`,
    `In it: ${big(svg.querySelectorAll('*').length)} pieces, ${images.length} pictures, ${big(svg.querySelectorAll('path').length)} lines and shapes (${big(pathChars)} characters), ${big(svg.querySelectorAll('text').length)} labels`,
    ...(over ? [`Top sheet: ${big(over.querySelectorAll('*').length)} pieces`] : []),
    ...(sheets.length ? [`Under it, canvases of ${sheets.map(c => `${big(c.width)} × ${big(c.height)}`).join(', ')}: the block and contours, the ground tint and grid, and the house`] : []),
  ]
}

/**
 * Run the test on the plan that's on screen. About twenty seconds; the pointer should be left alone
 * (a move over the plan is a change of its own). Puts everything back when it ends, however it ends.
 */
export async function runDrawTest(): Promise<void> {
  if (useDrawTest.getState().running || typeof document === 'undefined') return
  const svg = document.querySelector<SVGSVGElement>('.plan-editor > svg.plan-svg')
  const over = document.querySelector<SVGSVGElement>('.plan-editor > svg.plan-over')
  const stage = svg?.parentElement
  // The layers from the block up to the roofs, where the plan has them on canvases (src/plancanvas).
  const sheets = [...(stage?.querySelectorAll<HTMLCanvasElement>(CANVASES) ?? [])]
  if (!svg || !stage || !stage.clientWidth) {
    useDrawTest.setState({ problem: 'Open the plan in 2D first (Design › Plan), then open Help › Speed again.', rows: [], facts: [] })
    return
  }
  const rows: DrawRow[] = []
  const undo: (() => void)[] = []
  const say = (step: string) => useDrawTest.setState({ step, rows: [...rows] })
  useDrawTest.setState({ running: true, problem: null, rows: [], facts: factsOf(svg, over, sheets), step: 'Starting' })
  const hadMargin = !!svg.dataset.glide
  const w = stage.clientWidth
  const h = stage.clientHeight

  // The dot that moves: small, in the middle of the plan, drawn last (over everything).
  const dotIn = (parent: SVGSVGElement) => {
    const dot = document.createElementNS(SVG_NS, 'circle')
    dot.setAttribute('r', '4')
    dot.setAttribute('cy', String(h / 2))
    dot.setAttribute('fill', '#d0342c')
    dot.setAttribute('pointer-events', 'none')
    parent.appendChild(dot)
    undo.push(() => dot.remove())
    return { move: (i: number) => dot.setAttribute('cx', String(w / 2 - 20 + (i % 8) * 5)), remove: () => dot.remove() }
  }
  const time = async (label: string, change: (i: number) => void) => {
    say(label)
    rows.push(rowOf(label, await timeFrames(change)))
  }

  try {
    await time('Nothing changing', () => {})
    if (over) {
      const d = dotIn(over)
      await time('A dot moving on the top sheet (where the Wall tool draws)', d.move)
      d.remove()
    }
    const dot = dotIn(svg)
    await time('A dot moving in the plan drawing', dot.move)

    // The same, with one layer hidden at a time.
    for (const layer of DRAW_LAYERS) {
      const hidden = hideLayer(svg, layer)
      if (hidden.count) {
        undo.push(hidden.back)
        await time(`  … with the ${layer.label} hidden`, dot.move)
        hidden.back()
      }
    }
    if (sheets.length) {
      const hidden = hide(stage, CANVASES)
      undo.push(hidden.back)
      await time('  … with the canvases under it hidden', dot.move)
      hidden.back()
    }
    const all = together([hideLayers(svg), ...(sheets.length ? [hide(stage, CANVASES)] : [])])
    undo.push(all.back)
    await time('  … with all of those hidden', dot.move)
    all.back()

    // With the pan margin the other way: the drawing a quarter bigger all round and on a layer of its own, or not.
    if (hadMargin) coolGlide(stage)
    else warmGlide(stage)
    undo.push(() => (hadMargin ? warmGlide(stage) : coolGlide(stage)))
    await time(`  … ${hadMargin ? 'without' : 'with'} the pan margin`, dot.move)
    if (hadMargin) warmGlide(stage)
    else coolGlide(stage)

    if (sheets.length) await time('The canvases under the plan drawing painted again', paintSheets)

    // Everything on the plan painted again: what a click that changes the plan costs.
    const sheet = document.createElementNS(SVG_NS, 'rect')
    for (const [k, v] of Object.entries({ x: -w, y: -h, width: 3 * w, height: 3 * h, fill: '#000', 'pointer-events': 'none' })) sheet.setAttribute(k, String(v))
    sheet.setAttribute('fill-opacity', '0.004')
    svg.appendChild(sheet)
    undo.push(() => sheet.remove())
    const flick = (i: number) => sheet.setAttribute('fill-opacity', i % 2 ? '0.004' : '0.008')
    await time('The whole plan drawn again', flick)
    if (hadMargin) coolGlide(stage)
    else warmGlide(stage)
    await time(`  … ${hadMargin ? 'without' : 'with'} the pan margin`, flick)
  } finally {
    // Last set up, first put back.
    for (const back of undo.reverse()) back()
    await frame()
    useDrawTest.setState({ running: false, step: '', rows })
  }
}
