// The tools that draw by clicking each point, said to someone who pressed and dragged instead.
// Most drawing tools draw from the press to the release (./dragDraw.ts); an outdoor area's or a
// roof outline's corners and a sketch arc's three points are clicked one by one, so with those a
// drag moves the plan, and the line says how the tool does draw. The Wall tool's Rectangle room
// pans on a drag once its first corner is down, or with a finger; its own hint says how it draws.

import type { Tool } from '../plan/store'

const HINTS: Partial<Record<Tool, string>> = {
  area: 'An area is drawn click by click: click each corner in turn. A drag moves the plan.',
  roof: 'A roof outline is drawn click by click: click each corner in turn. A drag moves the plan.',
  // Only an arc: the Sketch tool's other ways draw by a drag.
  sketch: 'An arc takes three clicks: its start, its end, then how far it bulges. A drag moves the plan.',
}

/**
 * What to say after a drag with a drawing tool, or null: only for the tools that draw from point
 * to point, and only before the first point is down (after that the person has found the way).
 */
export function dragHint(tool: Tool, o: { started: boolean; roofOutline?: boolean }): string | null {
  if (o.started) return null
  if (tool === 'roof' && !o.roofOutline) return null
  return HINTS[tool] ?? null
}

/** Whether a notice is one of these lines: the next click, which shows the person has it, takes it down. */
export const isDragHint = (notice: string | null): boolean => !!notice && Object.values(HINTS).includes(notice)
