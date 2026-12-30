// Labels on the plan that would pile up on one another (C20): room names, outdoor area names,
// wall lengths, warning flags and contour numbers. After each drawing, a pass measures them and
// hides the lower of any two that overlap, by priority (LABEL_PRIORITY): what the person wrote or
// asked for first (room names, notes, setbacks), contour numbers last. A hidden one comes back
// under the pointer. On a phone zoomed out, the contour numbers and wall lengths wait
// until it's zoomed in, so the room names have the room.
//
// A room's label is three lines (name, area, a note such as "on piers"). The name always stays;
// the area and the note are measured on their own, so at a phone's fitted zoom they give way to a
// neighbour's name instead of printing through it (PH-16, HO-43). And no name is wider than its
// room: it goes on two lines, or is cut short with "…", its tooltip the whole of it (overlap-15).
//
// The sizes and marks of what is selected now (LABELS_OVER) are what is being read: they always
// stay, and a standing label under one (a wall's length under a selected roof's) gives way until
// the selection goes (overlap-12, draw-07).
//
// It works on what was drawn, by class, so the plan's own drawing code stays as it is.

import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { checkSheets } from '../plancanvas/sheet'

/** The labels, highest priority first, by the selector that finds them. */
export const LABEL_PRIORITY = [
  // With the stormwater concept's words, while Review › Stormwater is open: they are what that panel
  // shows. And notes, which are somebody's own words, and a setback that is over the boundary (overlap-16).
  '.room-label .room-name, .drainage-label, .drainage-fall text, .plan-note text, .setback.over .setback-label',
  '.room-label .room-area',
  // The setbacks, on the plan only while they are asked for.
  '.setback:not(.over) .setback-label',
  '.area-label .room-name',
  '.area-label .room-area',
  'text.stair-label',
  // A measurement kept along a wall says what the wall's own length would (draw-08).
  '.kept-measure-label, .kept-measure-total',
  'text.dim',
  // A stair's note, "6R to Living level": after the lengths, so a wall's length never loses to it.
  'text.stair-dest',
  'text.land-tag',
  '.rw-flag, text.site-label',
  // The live section's name on its line; its panel says it too (journey-24).
  '.sstrip-cut text.tag',
  'text.ground-meets-label',
  'text.contour-label',
] as const

/**
 * Labels of the moment, on the plan only while something is selected: the lengths of a selected
 * roof's or outdoor area's sides and a selected door's gaps to its wall's ends, a selected roof's
 * end markers (G, H, low), and a piece of furniture's gaps to the walls. They never hide, and
 * anything but a room's name hides under them.
 */
export const LABELS_OVER = ['text.live-dim', 'g.roof-marker', 'text.clearance-label'] as const

/** The priority of a label of the moment: before every standing label. */
export const OVER = -1

export interface Box {
  x: number
  y: number
  w: number
  h: number
  /** Its corners in order, for a label written at a slant, which fills little of its upright box. */
  corners?: Pt[]
}

type Pt = [number, number]

const cornersOf = (b: Box): Pt[] =>
  b.corners ?? [
    [b.x, b.y],
    [b.x + b.w, b.y],
    [b.x + b.w, b.y + b.h],
    [b.x, b.y + b.h],
  ]

/** Whether some line along a side of `a` leaves all of `b` on its far side: two convex shapes with one between them don't meet. */
function parted(a: Pt[], b: Pt[], pad: number): boolean {
  return a.some((p, i) => {
    const q = a[(i + 1) % a.length]
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1
    const n: Pt = [-(q[1] - p[1]) / l, (q[0] - p[0]) / l]
    const at = (c: Pt) => c[0] * n[0] + c[1] * n[1]
    const [as, bs] = [a.map(at), b.map(at)]
    return Math.min(...as) >= Math.max(...bs) + pad || Math.min(...bs) >= Math.max(...as) + pad
  })
}

const overlaps = (a: Box, b: Box, pad: number) =>
  a.x < b.x + b.w + pad &&
  b.x < a.x + a.w + pad &&
  a.y < b.y + b.h + pad &&
  b.y < a.y + a.h + pad &&
  !((a.corners || b.corners) && (parted(cornersOf(a), cornersOf(b), pad) || parted(cornersOf(b), cornersOf(a), pad)))

/**
 * Which labels to hide: each in priority order is kept unless it overlaps one kept already.
 * `labels` are in priority order (lowest number first), each with its box. Returns the indexes hidden.
 * The rooms' own names (priority 0) always stay, even over one another: a room never loses its name.
 * So do the labels of the moment (priority OVER), which come first.
 * Lines of one label (the same `own`) sit a hair apart by design and never hide each other; where
 * its first line (`lead`) hides, the rest go with it (an outdoor area's size without its name).
 */
export function crowded(labels: { priority: number; box: Box; own?: unknown; lead?: boolean }[], pad = 1): Set<number> {
  const order = labels.map((l, i) => ({ ...l, i })).sort((a, b) => a.priority - b.priority || a.i - b.i)
  const kept: { box: Box; own?: unknown }[] = []
  const hidden = new Set<number>()
  const nameless = new Set<unknown>()
  for (const l of order) {
    // A label with nothing to show (an empty text) takes no room.
    if (l.box.w <= 0 || l.box.h <= 0) continue
    if (nameless.has(l.own)) {
      hidden.add(l.i)
      continue
    }
    if (l.priority > 0 && kept.some(k => !(l.own !== undefined && k.own === l.own) && overlaps(k.box, l.box, pad))) {
      hidden.add(l.i)
      if (l.lead && l.own !== undefined) nameless.add(l.own)
    } else kept.push({ box: l.box, own: l.own })
  }
  return hidden
}

/** On a phone, below this many pixels to the metre the contour numbers and wall lengths hide. */
export const PHONE_LABELS_K = 26

/**
 * What decides where a label sits and how big it is, read without making the browser lay the plan
 * out: its own markup (with the mark this pass leaves on it, so a label drawn afresh without it is
 * measured again) and the transforms of the groups it is in.
 */
function written(n: Element, root: Element): string {
  let out = n.outerHTML
  for (let p = n.parentElement; p && p !== root; p = p.parentElement) {
    const t = p.getAttribute('transform')
    if (t) out += `|${t}`
  }
  return out
}

/**
 * Hide the plan's crowded labels after every drawing of it; `far` hides the small numbers altogether.
 * Measuring a label makes the browser lay the plan out there and then, so it is only done when a
 * label has changed or moved since the last pass: moving the pointer over the plan redraws it many
 * times a second with every label where it was. While `busy` (a drag in progress, when every move
 * shifts a label) the pass waits for the drawing to stay as it is for a beat.
 */
export function useLabelDeclutter(svg: RefObject<SVGElement | null>, far: boolean, busy = false) {
  const last = useRef('')
  // A font that comes in after the plan was drawn changes the labels' sizes; nothing else would sort them out again.
  useEffect(() => {
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined
    if (!fonts?.addEventListener) return
    const again = () => sortLabels(svg.current)
    fonts.addEventListener('loadingdone', again)
    return () => fonts.removeEventListener('loadingdone', again)
  }, [svg])
  useLayoutEffect(() => {
    const el = svg.current
    if (!el) return
    el.classList.toggle('labels-far', far)
    const pass = (afresh = false) => {
      const nodes: Element[] = []
      const priorities: number[] = []
      el.querySelectorAll(LABELS_OVER.join(',')).forEach(n => {
        nodes.push(n)
        priorities.push(OVER)
      })
      LABEL_PRIORITY.forEach((sel, priority) => {
        el.querySelectorAll(sel).forEach(n => {
          nodes.push(n)
          priorities.push(priority)
        })
      })
      // The plan's own classes and the fonts being in decide sizes too.
      const now = `${el.getAttribute('class') ?? ''}|${typeof document !== 'undefined' && document.fonts ? document.fonts.status : ''}|${nodes.map(n => written(n, el)).join('\n')}`
      if (now === last.current && !afresh) return
      last.current = now
      const labels = nodes.map((n, i) => {
        // Already hidden for the zoom (display: none) measures as nothing.
        const r = n.getBoundingClientRect()
        // A room's lines, an outdoor area's, and a stair's UP or DN and its note, are one label each.
        const own = n.closest('.room-label, .area-label, .stair-words, .kept-measure') ?? undefined
        return { priority: priorities[i], box: { x: r.left, y: r.top, w: r.width, h: r.height, corners: slanted(n) }, own, lead: own?.classList.contains('area-label') && n.classList.contains('room-name') }
      })
      const hide = crowded(labels)
      nodes.forEach((n, i) => n.classList.toggle('crowded', hide.has(i)))
      // Labels drawn on a canvas are found and measured by the unseen copies they leave here (src/plancanvas).
      checkSheets()
    }
    passes.set(el, pass)
    if (!busy) return pass()
    const t = setTimeout(() => pass(), BUSY_REST_MS)
    return () => clearTimeout(t)
  })
}

/** Each plan's pass over its labels, as it was last drawn. */
const passes = new WeakMap<SVGElement, (afresh?: boolean) => void>()

/** Sort the labels out again after a piece of the plan has drawn itself, without the rest (src/planedit/MarkLayers.tsx). `afresh` where labels may have been put in again just as they were first drawn, which looks like nothing new. */
export function sortLabels(svg: SVGElement | null, afresh = false) {
  if (svg) passes.get(svg)?.(afresh)
}

/** How long the plan stays as drawn, mid-drag, before its labels are sorted out again. */
const BUSY_REST_MS = 140

/** The corners on the screen of a label turned to neither level nor upright; none for the rest, whose box says it all. */
function slanted(n: Element): Pt[] | undefined {
  const deg = Number(/rotate\((-?[\d.]+)/.exec(n.getAttribute('transform') ?? '')?.[1] ?? 0)
  const off = Math.abs(deg) % 90
  if (off < 2 || off > 88) return undefined
  const g = n as SVGGraphicsElement
  const m = g.getScreenCTM?.()
  if (!m) return undefined
  const b = g.getBBox()
  return cornersOf({ x: b.x, y: b.y, w: b.width, h: b.height }).map(([x, y]) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f])
}

/** About how wide one character of a room's name is on the plan (12 px, semibold), in px. */
const NAME_CHAR_PX = 7
/** How far apart the lines of a name are, in px. */
export const NAME_LINE_PX = 14

/**
 * A room's name as it fits across the room, `roomPx` wide on screen: whole where it fits,
 * otherwise cut at a word with "…" ("Kitchen…"), and within its first word only where that alone is
 * wider than the room ("Laun…"). A long name otherwise runs out over the walls into the next room
 * and prints through its name (PH-16, overlap-15). Something always shows: a room never loses its name.
 */
export function fitName(name: string, roomPx: number, charPx = NAME_CHAR_PX): string {
  const fits = (s: string) => s.length * charPx <= roomPx
  if (fits(name)) return name
  const words = name.split(/\s+/)
  for (let n = words.length - 1; n > 1; n--) {
    // "Kitchen and…" says less than "Kitchen…".
    if (/^(and|&|of|the|to|with)$/i.test(words[n - 1])) continue
    const cut = `${words.slice(0, n).join(' ')}…`
    if (fits(cut)) return cut
  }
  const first = words.length > 1 ? `${words[0]}…` : name
  return fits(first) ? first : `${words[0].slice(0, Math.max(1, Math.floor(roomPx / charPx) - 1))}…`
}

/** Words in lines of at most `chars` letters each (a longer word has a line to itself). */
export function wrapWords(text: string, chars: number): string[] {
  const lines: string[] = []
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1]
    if (last !== undefined && last.length + 1 + w.length <= chars) lines[lines.length - 1] = `${last} ${w}`
    else lines.push(w)
  }
  return lines.length ? lines : [text]
}

/** The lines a room's name is written in: one where it fits across the room, up to `most` where they all do, else one cut short (fitName). */
export function nameLines(name: string, roomPx: number, most = 2): string[] {
  const chars = Math.floor(roomPx / NAME_CHAR_PX)
  if (name.length <= chars) return [name]
  const lines = wrapWords(name, chars)
  return lines.length <= most && lines.every(l => l.length <= chars) ? lines : [fitName(name, roomPx)]
}

/** The clear run through a point across a shape on the screen, and up and down it: [left, right, top, bottom], or null outside it. */
export function clearRun(pts: Pt[], [x, y]: Pt): [number, number, number, number] | null {
  let [l, r, t, b] = [-Infinity, Infinity, -Infinity, Infinity]
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]
    const q = pts[(i + 1) % pts.length]
    if (p[1] > y !== q[1] > y) {
      const cx = p[0] + ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1])
      if (cx <= x) l = Math.max(l, cx)
      else r = Math.min(r, cx)
    }
    if (p[0] > x !== q[0] > x) {
      const cy = p[1] + ((q[1] - p[1]) * (x - p[0])) / (q[0] - p[0])
      if (cy <= y) t = Math.max(t, cy)
      else b = Math.min(b, cy)
    }
  }
  return [l, r, t, b].every(Number.isFinite) ? [l, r, t, b] : null
}

/**
 * How a room's name is written at `at` (the middle of its label on the screen) in the room's shape
 * there: its lines, and where their middle goes, which is `at` unless that would put them on a wall.
 */
export function placeName(name: string, shape: Pt[] | null, at: Pt): { lines: string[]; x: number } {
  const run = shape && clearRun(shape, at)
  if (!run) return { lines: [name], x: at[0] }
  const [l, r, t] = run
  const lines = nameLines(name, r - l - 2 * NAME_PAD, at[1] - t > 2 * NAME_LINE_PX + 4 ? 2 : 1)
  const half = (Math.max(...lines.map(s => s.length)) * NAME_CHAR_PX) / 2 + NAME_PAD
  return { lines, x: r - l < 2 * half ? (l + r) / 2 : Math.min(Math.max(at[0], l + half), r - half) }
}

/** The room left between a name and the walls either side of it, in px. */
const NAME_PAD = 2
