// What the plan editor says at its foot: how each tool works, and what a click or a key waits for.

import type { Vec2 } from '../lib/geom'
import type { RoofMode, Tool } from '../plan/store'
import { FREE_KEY } from '../pointer/snapping'

/** The Area tool as Design › Driveway's (FL-15). */
export const DRIVEWAY_HINT = 'Click the corners of the driveway, from the garage to the street. Type a length in mm and press Enter for an exact side. Click the first point or press Enter to close it.'
export const GUARDED_HINT = 'Drag to pan, scroll to zoom. Click something to select it; once selected, it can be dragged.'
/** Said after the stair tool's first click. */
export const STAIR_NEXT = 'Now click which way it goes up.'
/** Select in Earthworks: the house's shape stays as Design drew it (TI-04). */
export const PLACE_SELECT_HINT = 'Drag the house to move it, whole (Shift keeps it straight, Esc puts it back). Drag empty ground to pan. The house’s shape is changed in Design › Plan.'
export const EARTH_SELECT_HINT = 'Click to select. Retaining walls, slabs and pools can be dragged here; the house’s shape is changed in Design › Plan. Drag empty ground to pan.'

/** Where nothing can be drawn (the phone's View, a shared project): how to look. */
export const VIEW_HINT = {
  desk: 'Click a room, wall or roof to read its numbers. Drag to pan, scroll to zoom.',
  phone: 'Tap a room, wall or roof to read its numbers. One finger pans, two zoom.',
}

export const HINTS: Record<Tool, string> = {
  select: 'Click to select: a room by its floor, and again for its slab or roof. Where walls sit on one another, click again for the next. Drag a wall to move it, or its end handles to reshape. Delete removes; right-click for more. Drag empty space to pan.',
  wall: `Click to start a wall, click again for each corner. Type a length in mm and press Enter (3000<45 sets the angle too). Double-click or Esc to finish. Walls that close round a space make a room. Hold Shift to keep it square, ${FREE_KEY} to turn off snapping. For a whole room in one go, Shift+W. Or press and drag to draw a wall from end to end.`,
  retaining: "Click the retaining wall's start, then each corner (or type a length in mm and press Enter). Double-click or Esc to finish. Its panel asks once which side it holds back and how high.",
  door: 'Click on a wall to add a door.',
  window: 'Click on a wall to add a window.',
  opening: 'Click on a wall to add an opening with no door, such as an archway.',
  garage: 'Click on a wall to add a garage door.',
  room: 'Click inside a room to name it. A space the walls close round with no room yet gets one.',
  area: 'Click the corners of a slab, driveway, deck or garden. Type a length in mm and press Enter for an exact side. Click the first point or press Enter to close it.',
  roof: 'Click inside the walls to roof that building. Select a roof to set its type, pitch and gable ends.',
  stair: `Click where the stair starts, then click the direction it goes up. Hold ${FREE_KEY} for any angle.`,
  furniture:
    `Pick a piece from the list and click to place it, or drag it from the list. Its back snaps flush to a nearby wall. Q turns it 90° (Shift+Q the other way), or drag its round handle. Hold ${FREE_KEY} to turn off snapping.`,
  measure: `Click a point, then another to read the distance and height; keep clicking for a chain. It snaps to wall faces and corners. Double-click or Enter finishes. Shift keeps it square, ${FREE_KEY} turns off snapping. Esc ends the tool.`,
  sketch: 'Click to sketch. Sketch lines change nothing; everything snaps to them.',
  // The landscaping tools say their own (src/landscape/useLandscapeLayer.tsx).
  path: 'Click the start of the path, then each bend.',
  steps: 'Click one end of the steps, then the other.',
  bed: 'Click each corner of the garden bed.',
  fence: 'Click the start of the fence, then each corner.',
  note: 'Click the plan to add a note; click a note to change or delete it. Esc finishes.',
  move: `Drag to move the house on the block. Shift keeps it straight, ${FREE_KEY} stops it snapping to the boundary, Esc puts it back. Type exact distances to the boundary, rotation and floor level in Design › Ground › Place.`,
}

/** What the Roof tool does in each of its two ways. */
export const ROOF_HINTS: Record<RoofMode, string> = {
  building: HINTS.roof,
  outline: 'Click the corners of the roof outline (type a length in mm and press Enter for an exact side). Click the first corner or press Enter to close it.',
}

/** Said when Enter is pressed on a typed length with no direction to draw it in (draw-16). */
export const pointFirst = (what: 'wall' | 'side') => `Point the way the ${what} goes, then press Enter.`

/** Arrow keys as a step on the screen: x to the right, y down. */
export const ARROW_KEYS: Record<string, Vec2> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
