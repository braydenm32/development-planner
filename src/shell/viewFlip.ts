// A tab click that changes 2D or 3D says so (SHELL-2): each tab keeps its own view (Ground and
// Sections are drawn on the plan, Sun is seen in 3D), so stepping through an area's tabs can
// change the canvas. One short note per click, with the way back; nothing runs while drawing.

import { areaById, MORE, tabOf } from '../nav/menu'
import { canvasOf, type Route } from '../nav/route'
import { dismissToast, showToast } from '../safety/store'
import { switchView } from './useSite'

/** What the note says when going `from` → `to` changes the canvas within an area; null when it doesn't. */
export function flipNote(from: Route, to: Route): { text: string; back: string; view: 'plan' | '3d' } | null {
  if (from.kind !== 'app' || to.kind !== 'app' || from.area !== to.area || from.tab === to.tab) return null
  const was = canvasOf(from)
  const now = canvasOf(to)
  // A canvas of its own (the 3D print's preview) is its own thing, not a flip.
  if (was === now || was === 'print' || now === 'print') return null
  const area = areaById(to.area)
  const label = to.tab === MORE ? area?.more.label : area && tabOf(area, to.tab)?.label
  if (!label) return null
  return { text: `${label} opens ${now === 'plan' ? 'on the plan' : 'in 3D'}.`, back: was === '3d' ? 'Back to 3D' : 'Back to the plan', view: was }
}

/** Show the note for a tab click that changes the canvas: its button puts the view back. */
export function noteViewFlip(from: Route, to: Route) {
  const note = flipNote(from, to)
  if (!note) return
  const id = showToast({
    text: note.text,
    link: {
      label: note.back,
      go: () => {
        dismissToast(id)
        switchView(note.view)
      },
    },
  })
}
