// A press on a drawing is the drawing's, never the start of selecting the page's words or of dragging
// them off. Safari and the Mac app select words from a press on the plan (those of the panels beside it
// too), though the stylesheets say the plan has none to select, and count the drawing itself as part of
// what is selected, words or none. A press on something selected and a move is, to any browser, that
// being picked up: it stops telling the page where the pointer is, and whatever was to be dragged on
// the plan stays where it was, every time, until the selection goes. Words in a panel, and in a box typed in on the plan, are left as they are.

/** What is dragged on by hand: the plan, the live section, the map, the 3D view and the photo. */
const DRAWINGS = 'svg, canvas, .plan-editor, .map-surface'
const TYPED = 'input, textarea, [contenteditable]'

/** Whether a piece of the page (a piece of its text has no `closest` of its own) is a drawing, or on one. */
const onDrawing = (t: EventTarget | null): boolean => {
  const n = t as (Partial<Element> & { parentElement?: Element | null }) | null
  const el = n?.closest ? (n as Element) : n?.parentElement
  return !!el?.closest(DRAWINGS) && !el.closest(TYPED)
}

/** Listen on a window; returns what stops it. */
export function noPageDrag(w: EventTarget): () => void {
  let pressed: EventTarget | null = null
  const down = (e: Event) => (pressed = e.target)
  // Where it was pressed says it, not only what the browser says is selected or dragged: that can be another piece of the page.
  const start = (e: Event) => {
    if (onDrawing(pressed) || onDrawing(e.target)) e.preventDefault()
  }
  // (Selecting without a press, Select all in a box say, isn't this: a press is over once it is let go.)
  const up = () => (pressed = null)
  const on = { capture: true }
  const heard: [string, (e: Event) => void][] = [['pointerdown', down], ['pointerup', up], ['pointercancel', up], ['dragstart', start], ['selectstart', start]]
  for (const [type, fn] of heard) w.addEventListener(type, fn, on)
  return () => heard.forEach(([type, fn]) => w.removeEventListener(type, fn, on))
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') noPageDrag(window)
