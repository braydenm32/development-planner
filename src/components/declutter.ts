// Labels on the plan that would pile up on one another (C20): room names, outdoor area names,
// wall lengths, warning flags and contour numbers. After each drawing, a pass measures them and
// hides the lower of any two that overlap, by priority: room name > room's area and note > outdoor
// area > stair's UP > dimension > warning > "Ground meets floor" > contour number. A hidden one
// comes back under the pointer. On a phone zoomed out, the contour numbers and wall lengths wait
// until it's zoomed in, so the room names have the room.
//
// A room's label is three lines (name, area, a note such as "on piers"). The name always stays;
// the area and the note are measured on their own, so at a phone's fitted zoom they give way to a
// neighbour's name instead of printing through it (PH-16, HO-43).
//
// The sizes and marks of what is selected now (LABELS_OVER) are what is being read: they always
// stay, and a standing label under one (a wall's length under a selected roof's) gives way until
// the selection goes (overlap-12, draw-07).
//
// It works on what was drawn, by class, so the plan's own drawing code stays as it is.

import { useLayoutEffect, useRef, type RefObject } from 'react'

/** The labels, highest priority first, by the selector that finds them. */
export const LABEL_PRIORITY = [
  // With the stormwater concept's words, while Review › Stormwater is open: they are what that panel shows.
  '.room-label .room-name, .drainage-label.level, .drainage-fall text',
  '.room-label .room-area',
  '.area-label',
  'text.stair-label',
  'text.dim',
  // A stair's note, "6R to Living level": after the lengths, so a wall's length never loses to it.
  'text.stair-dest',
  '.rw-flag, text.site-label',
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
}

const overlaps = (a: Box, b: Box, pad: number) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad

/**
 * Which labels to hide: each in priority order is kept unless it overlaps one kept already.
 * `labels` are in priority order (lowest number first), each with its box. Returns the indexes hidden.
 * The rooms' own names (priority 0) always stay, even over one another: a room never loses its name.
 * So do the labels of the moment (priority OVER), which come first.
 * Lines of one label (the same `own`) sit a hair apart by design and never hide each other.
 */
export function crowded(labels: { priority: number; box: Box; own?: unknown }[], pad = 1): Set<number> {
  const order = labels.map((l, i) => ({ ...l, i })).sort((a, b) => a.priority - b.priority || a.i - b.i)
  const kept: { box: Box; own?: unknown }[] = []
  const hidden = new Set<number>()
  for (const l of order) {
    // A label with nothing to show (an empty text) takes no room.
    if (l.box.w <= 0 || l.box.h <= 0) continue
    if (l.priority > 0 && kept.some(k => !(l.own !== undefined && k.own === l.own) && overlaps(k.box, l.box, pad))) hidden.add(l.i)
    else kept.push({ box: l.box, own: l.own })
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
export function useLabelDeclutter(svg: RefObject<SVGSVGElement | null>, far: boolean, busy = false) {
  const last = useRef('')
  useLayoutEffect(() => {
    const el = svg.current
    if (!el) return
    el.classList.toggle('labels-far', far)
    const pass = () => {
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
      if (now === last.current) return
      last.current = now
      const labels = nodes.map((n, i) => {
        // Already hidden for the zoom (display: none) measures as nothing.
        const r = n.getBoundingClientRect()
        // A room's lines, and a stair's UP or DN and its note, are one label each.
        return { priority: priorities[i], box: { x: r.left, y: r.top, w: r.width, h: r.height }, own: n.closest('.room-label, .stair-words') ?? undefined }
      })
      const hide = crowded(labels)
      nodes.forEach((n, i) => n.classList.toggle('crowded', hide.has(i)))
    }
    if (!busy) return pass()
    const t = setTimeout(pass, BUSY_REST_MS)
    return () => clearTimeout(t)
  })
}

/** How long the plan stays as drawn, mid-drag, before its labels are sorted out again. */
const BUSY_REST_MS = 140

/** About how wide one character of a room's name is on the plan (12 px, semibold), in px. */
const NAME_CHAR_PX = 7

/**
 * A room's name as it fits across the room, `roomPx` wide on screen: whole where it fits,
 * otherwise cut at a word with "…" ("Kitchen…"), never shorter than its first word. On a phone at
 * its fitted zoom a long name otherwise runs out over the walls into the next room (PH-16).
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
  return words.length > 1 ? `${words[0]}…` : name
}
