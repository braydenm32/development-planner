// The Wall tool's Rectangle room, kept out of PlanEditor itself (as the sketch layer and the
// section lines are): drag from one corner to the opposite one, or click each, and four walls
// and their room are drawn as one undo step. A typed "4000x3000" (before or after the first
// corner) and Enter or a click sets the size exactly. PlanEditor hands it presses, clicks and keys, and renders `over`.

import { useState, type ReactNode } from 'react'
import type { Vec2 } from '../lib/geom'
import { MIN_RECT_SIDE, rectangleWalls, rectSizeKey, roomsMadeNote, typedRectangle } from '../plan/autoRooms'
import type { Plan } from '../plan/model'
import type { SnapResult } from '../plan/snap'
import { usePlan, type Tool } from '../plan/store'
import { rectCentre, useWallFace } from '../plan/wallFace'
import { setWallMode, useWallMode } from '../plan/wallMode'
import { FREE_KEY, snapFree } from '../pointer/snapping'
import { mm } from '../shell/format'
import { Following } from '../pointer/Following'
import type { LiveValue } from '../pointer/liveValue'

export interface RectRoomArgs {
  level: string
  tool: Tool
  /** House frame to screen pixels. */
  S: (p: Vec2) => Vec2
  snapAt: (raw: Vec2, o: { free: boolean }) => SnapResult
  /** Where the pointer is, snapped. */
  cursor: LiveValue<SnapResult | null>
  /** A phone in View: nothing is drawn. */
  viewOnly: boolean
  /** A phone: its hints talk of taps. */
  phone: boolean
  path: (pts: Vec2[]) => string
  tag: (at: Vec2, lines: string[]) => ReactNode
  dim: (a: Vec2, b: Vec2, offset: number, key: string) => ReactNode
  /** A rectangle's walls went in: `before` is the plan without them. */
  made: (before: Plan) => void
}

const HINT = {
  start: 'Drag from one corner of the room to the opposite one, or click each: four walls and their room in one go. ' + FREE_KEY + ' turns off snapping.',
  next: 'Click the opposite corner, or type width x depth in mm (4000x3000) and press Enter. Esc starts again.',
  typedFirst: 'Click where the room’s first corner goes: the size you typed runs from there towards the pointer. Esc clears it.',
  // A finger pans, so on a phone it's two taps.
  phoneStart: 'Tap one corner of the room, then the opposite one: four walls and their room in one go.',
  phoneNext: 'Tap the opposite corner.',
}

export function useRectRoom({ level, tool, S, snapAt, cursor, viewOnly, phone, path, tag, dim, made }: RectRoomArgs) {
  const mode = useWallMode(s => s.mode)
  const thickness = usePlan(s => s.wallStyle.thickness)
  // Drawn by a face (src/plan/wallFace.ts): the corners are the outside corners, or the room's clear ones.
  const face = useWallFace(s => s.face)
  const active = tool === 'wall' && mode === 'rect' && !viewOnly
  // The corner put down, and what's typed for the size: dropped with the tool, the level or the mode.
  const key = `${active}|${level}`
  const [state, setState] = useState<{ key: string; from: Vec2 | null; pressed: boolean; typed: string }>({ key, from: null, pressed: false, typed: '' })
  const { from, pressed, typed } = state.key === key ? state : { from: null, pressed: false, typed: '' }
  // Dropped for good: coming back to the tool starts afresh, never from a corner left behind (journey-02).
  if (state.key !== key) setState({ key, from: null, pressed: false, typed: '' })
  const set = (patch: Partial<{ from: Vec2 | null; pressed: boolean; typed: string }>) => setState({ key, from, pressed, typed, ...patch })

  // Width is the side that runs across the screen, however the plan is turned.
  const across = (() => {
    const o = S([0, 0])
    const x = S([1, 0])
    return Math.abs(x[0] - o[0]) >= Math.abs(x[1] - o[1]) ? 0 : 1
  })()

  /** The opposite corner: as typed, else at the pointer. */
  const farCorner = (toward: Vec2 | null): Vec2 | null => {
    if (!from) return null
    if (typed) return toward ? typedRectangle(typed, from, toward, across) : null
    return toward
  }

  const draw = (a: Vec2, c: Vec2) => {
    const st = usePlan.getState()
    const before = st.plan
    if (!before) return
    if (Math.abs(c[0] - a[0]) < MIN_RECT_SIDE || Math.abs(c[1] - a[1]) < MIN_RECT_SIDE) {
      st.notify('That’s too small for a room: each side needs to be 300 mm or more.')
      set({ from: null, pressed: false, typed: '' })
      return
    }
    const [ca, cc] = rectCentre(face, a, c, st.wallStyle.thickness)
    st.commit(p => rectangleWalls(p, level, ca, cc, st.wallStyle))
    const after = usePlan.getState().plan!
    set({ from: null, pressed: false, typed: '' })
    if (after === before) {
      st.notify('Those walls are all there already, so nothing was drawn.')
      return
    }
    st.notify(roomsMadeNote(before, after))
    made(before)
  }

  /** A mouse press where a rectangle can start: it's a drag to the opposite corner, or a click that puts the first one down. */
  const down = (world: Vec2, e: { button: number; pointerType: string; altKey: boolean }): boolean => {
    if (!active || from || e.button !== 0 || e.pointerType === 'touch') return false
    set({ from: snapAt(world, { free: snapFree(e) }).p, pressed: true })
    return true
  }

  /** The press ends: a drag draws the rectangle, and a click leaves its first corner down. */
  const up = (world: Vec2, dragged: boolean, free: boolean) => {
    if (!from) return
    if (dragged) draw(from, snapAt(world, { free }).p)
    else {
      set({ pressed: false })
      usePlan.getState().notify(null)
    }
  }

  /** A click or tap: the first corner, then the opposite one. True when it was used. */
  const click = (world: Vec2, free: boolean): boolean => {
    if (!active) return false
    const p = snapAt(world, { free }).p
    if (!from) {
      set({ from: p })
      usePlan.getState().notify(null)
      return true
    }
    const far = farCorner(p)
    if (far) draw(from, far)
    return true
  }

  /** Keys: W and Shift+W pick how the Wall tool draws; with a corner down, the typed size, Enter and Esc. True when used. */
  const onKey = (e: KeyboardEvent): boolean => {
    if (viewOnly || e.ctrlKey || e.metaKey || e.altKey) return false
    // The plan's own keys then pick the Wall tool.
    if (e.key.toLowerCase() === 'w') setWallMode(e.shiftKey ? 'rect' : 'line')
    if (!active || pressed) return false
    // While the tool is out the size's keys are its own, before the first corner too: the size typed
    // waits for the click, and x is never a shortcut here (it once jumped to Design › Sections).
    const next = rectSizeKey(e.key, typed)
    if (next !== null) {
      if (next !== typed) set({ typed: next })
      return true
    }
    if (e.key === 'Backspace' && typed) {
      set({ typed: typed.slice(0, -1) })
      return true
    }
    if (!from) {
      if (e.key === 'Enter' && typed) {
        usePlan.getState().notify('Now click where the room’s first corner goes: the size you typed runs from there towards the pointer.')
        return true
      }
      if (e.key === 'Escape' && typed) {
        set({ typed: '' })
        return true
      }
      return false
    }
    if (e.key === 'Enter' && typed) {
      const far = farCorner(cursor.now?.p ?? [from[0] + 1, from[1] + 1])
      if (far) draw(from, far)
      else usePlan.getState().notify('Type the width, an x, then the depth, in mm (4000x3000), and press Enter.')
      return true
    }
    if (e.key === 'Escape') {
      set({ from: null, typed: '' })
      return true
    }
    return false
  }

  const preview = (far: Vec2 | null) => {
    if (!from || !far) return null
    const w = Math.abs(far[0] - from[0])
    const d = Math.abs(far[1] - from[1])
    if (w < 0.01 || d < 0.01) return null
    const x0 = Math.min(from[0], far[0])
    const x1 = Math.max(from[0], far[0])
    const y0 = Math.min(from[1], far[1])
    const y1 = Math.max(from[1], far[1])
    const h = thickness / 2
    // The centreline, from the face the corners are on: in from the outside, out from the inside.
    const gc = face === 'outside' ? -h : face === 'inside' ? h : 0
    const ring = (g: number): Vec2[] => [
      [x0 - g, y0 - g],
      [x1 + g, y0 - g],
      [x1 + g, y1 + g],
      [x0 - g, y1 + g],
    ]
    const wc = w + 2 * gc
    const dc = d + 2 * gc
    const hollow = wc > thickness && dc > thickness
    // The size shown is the face's being drawn by: overall from the outside, clear from the inside.
    const which = face === 'centre' ? '' : ` ${face}`
    const size = (across === 0 ? `${mm(w)} × ${mm(d)} mm` : `${mm(d)} × ${mm(w)} mm`) + which
    const inside = Math.max(wc - thickness, 0) * Math.max(dc - thickness, 0)
    return (
      <g className="rect-room-preview">
        <path className="wall preview" fillRule="evenodd" d={`${path(ring(gc + h))}${hollow ? path(ring(gc - h)) : ''}`} />
        {!typed && dim([x0, y0], [x1, y0], 0, 'rect-w')}
        {!typed && dim([x1, y0], [x1, y1], 0, 'rect-d')}
        {tag(far, [typed ? `${typed.replace(/[x*]/, ' × ')}▌ mm${which}` : size, `${inside.toFixed(1)} m² inside the walls`])}
      </g>
    )
  }
  /** What follows the pointer: the rectangle to it, or what there is of one so far. */
  const drawnTo = (at: SnapResult | null): ReactNode => {
    if (!active) return null
    const far = farCorner(at?.p ?? null)
    // The size being typed shows before it's complete, too.
    const typing = () => (typed && !far && at ? tag(at.p, [`${typed.replace(/[x*]/, ' × ')}▌ mm`, from ? 'width x depth, then Enter' : 'now click the first corner']) : null)
    // With a finger there's no pointer to follow: the corner tapped shows until the second tap.
    const corner = () => (from && !far ? <circle className="chain" cx={S(from)[0]} cy={S(from)[1]} r={5} /> : null)
    return preview(far) ?? typing() ?? corner()
  }

  /** The first corner, while it waits for the opposite one: Undo takes it off. */
  const drawing = active && !!from && !pressed
  const back = () => set({ from: null, typed: '' })

  return { active, down, up, click, drawing, back, key: onKey, over: <Following value={cursor}>{drawnTo}</Following>, hint: active ? (phone ? (from ? HINT.phoneNext : HINT.phoneStart) : from ? HINT.next : typed ? HINT.typedFirst : HINT.start) : null }
}
