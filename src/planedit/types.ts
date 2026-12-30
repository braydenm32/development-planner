// What the plan editor's parts hand one another: the view, what is being drawn, and the drag under way.

import type { Vec2 } from '../lib/geom'
import type { Pt } from '../phone/gestures'
import type { Furniture, Plan, Wall } from '../plan/model'
import type { Selection } from '../plan/store'

export interface View {
  cx: number
  cy: number
  /** pixels per metre */
  k: number
  /** The fit request this view belongs to; a newer request re-fits. */
  token?: number
}

export interface Draft {
  key: string
  chain: Vec2[]
  /** Corners of an area or roof outline being drawn. */
  areaPts: Vec2[]
  typed: string
  /** Bottom of a stair being placed. */
  stairStart: Vec2 | null
}

export const emptyDraft = (key: string): Draft => ({ key, chain: [], areaPts: [], typed: '', stairStart: null })

export type Drag =
  | { type: 'pan'; sx: number; sy: number; start: View }
  | { type: 'joint'; level: string; from: Vec2; anchor: Vec2 | null; exclude: Set<string> }
  /** `cycle`: the walls under the press, when the wall was already selected, so a click without a drag steps to the next. */
  | { type: 'wall'; id: string; start: Plan; startWorld: Vec2; dir: Vec2; cycle?: Wall[] }
  | { type: 'opening'; id: string; wall: Wall }
  | { type: 'room'; id: string; offset: Vec2 }
  | { type: 'areaVertex'; id: string; index: number }
  /** `rings`: the house's outline in its own frame, for the snap to the boundary; it doesn't change as the house moves. */
  | { type: 'move'; startWorld: Vec2; startPlacement: Plan['placement']; start: View; rings: Vec2[][]; plan: Plan }
  | { type: 'roofVertex'; id: string; index: number }
  /** The house turned by its handle (TI-12), about its middle at `at` on the screen, from a pointer at `a0` (radians); `sides`: the block's sides' directions, to square to. */
  | { type: 'houseTurn'; startPlacement: Plan['placement']; start: View; plan: Plan; at: Pt; a0: number; sides: number[] }
  | { type: 'stair'; id: string; offset: Vec2 }
  | { type: 'furniture'; item: Furniture; offset: Vec2 }
  | { type: 'furnitureTurn'; id: string }
  /** Several items moving together; a click that doesn't move picks just `solo`. */
  | { type: 'group'; start: Plan; startWorld: Vec2; sels: Selection[]; solo: Selection }
  /** A box on empty ground, from a corner, to pick what's inside (Shift or Ctrl/⌘ and drag). */
  | { type: 'box'; from: Vec2; fromPx: Pt; add: boolean }
  | { type: 'brush' }
  /** A rectangle room being dragged out, corner to corner (src/components/RectRoom.tsx keeps the corners). */
  | { type: 'rect' }
  /** A sketch line or kept measurement, or one of its points (src/sketch/useSketchLayer.tsx keeps which). */
  | { type: 'sketch' }
  /** A path, steps, bed or fence, or one of its points (src/landscape/useLandscapeLayer.tsx keeps which). */
  | { type: 'land' }
  /**
   * A press with a tool that draws point to point (src/pointer/dragDraw.ts): a click until it moves
   * past `slop`, then a drag that draws from `world` to the release. `pending`: the run under way
   * was ended, and the press point goes down on the next move; `placedFirst`: it went down.
   */
  | { type: 'draw'; sx: number; sy: number; world: Vec2; slop: number; started: boolean; pending: boolean; placedFirst: boolean }
