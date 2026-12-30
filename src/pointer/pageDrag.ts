// A press on a drawing never becomes the browser's own drag of the page's text. With text selected on
// the page (everything, or a line of a panel dragged over and on across the plan) a press on it and a
// move is, to a browser, that text being picked up: it stops telling the page where the pointer is, and
// whatever was being dragged on the plan stays where it was, every time, until the selection goes.
// Text in a panel can still be dragged, into a box say.

/** What is dragged on by hand: the plan, the live section, the map, the 3D view and the photo. */
const DRAWINGS = 'svg, canvas, .plan-editor, .map-surface'

let pressed: EventTarget | null = null

const onDrawing = (t: EventTarget | null): boolean => {
  // (A piece of text has no closest of its own.)
  const n = t as (Partial<Element> & { parentElement?: Element | null }) | null
  return !!(n?.closest ? n.closest(DRAWINGS) : n?.parentElement?.closest(DRAWINGS))
}

/** Listen on a window; returns what stops it. */
export function noPageDrag(w: EventTarget): () => void {
  const down = (e: Event) => (pressed = e.target)
  // Where it was pressed says it, not only what the browser calls the thing dragged: for selected text that can be another piece of the page.
  const start = (e: Event) => {
    if (onDrawing(pressed) || onDrawing(e.target)) e.preventDefault()
  }
  w.addEventListener('pointerdown', down, { capture: true })
  w.addEventListener('dragstart', start, { capture: true })
  return () => {
    w.removeEventListener('pointerdown', down, { capture: true })
    w.removeEventListener('dragstart', start, { capture: true })
  }
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') noPageDrag(window)
