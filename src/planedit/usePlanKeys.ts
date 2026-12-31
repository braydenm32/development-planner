// The plan's keyboard: shortcuts, typed lengths, undo and redo, delete, and the arrows.

import { useEffect, useEffectEvent } from 'react'
import { KEY_PAN } from '../a11y/planCanvas'
import { costsUndoKey } from '../costs/store'
import { editsPlan, shortcutAllowed, singleKeysOn } from '../nav/keys'
import { clampToBounds, panBy } from '../phone/gestures'
import { copySelected, cutSelected, deleteSelected, duplicateSelected, nudgeSelected, pasteCopied, selectAllOnLevel } from '../plan/editActions'
import { isHanded, mirrorFurniture, normDeg } from '../plan/furniture'
import { stepLevel } from '../plan/levelMenu'
import { updateFurniture } from '../plan/ops'
import { usePlan, type Tool } from '../plan/store'
import { zoomPlan } from '../plan/viewMemory'
import { FLIP_KEY, flipWallSide } from '../plan/wallFace'
import type { Drags } from './drags'
import type { PlanEnv } from './env'
import { ARROW_KEYS, pointFirst, STAIR_NEXT } from './hints'
import type { Placing } from './placing'
import { typedKey } from '../pointer/typedEntry'
import { pickToolByKey } from '../shell/toolHome'
import { undoTarget } from '../shell/undoTarget'

export function usePlanKeys(env: PlanEnv, { placeWallPoint, placeRetainingPoint, closeArea, closeRoof }: Placing, { escapeDrag, endDrawing }: Drags) {
  const { byFace, roofMode, tool, touch, viewOnly } = env.now
  const { cursor } = env.hand
  const { areaPts, chain, setAreaPts, setTyped, stairStart, typed, updateDraft } = env.draft
  const { panBounds } = env.scene
  const { W, rho, setView, settle, v } = env.screen
  const { ghostAt, typedEnd } = env.aim
  const { finishChain } = env.run
  const { brush, flow, ld, mn, rectRoom, sections, site, sk } = env.tools
  const { notify } = usePlan.getState()
  // Keyboard: shortcuts, typed lengths, undo/redo, delete. One listener for the life of the plan, which
  // reads what's on screen now: added afresh after every drawing of the plan, a key pressed while the
  // pointer was moving could land in the gap between the old one coming off and the new one going on.
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    // The one rule every key handler shares: not behind a dialog or menu, not while typing (src/nav/keys.ts).
    if (!shortcutAllowed(e)) return
    // While Costs is open, Undo and Redo work on costs.
    if (costsUndoKey(e)) {
      e.preventDefault()
      return
    }
    if (e.key === 'Escape' && escapeDrag()) {
      e.preventDefault()
      return
    }
    if (e.key === 'Escape') endDrawing()
    // A drag holding the plan keeps it: an edit key's change would be lost on the next move, and the undo history scrambled.
    if (usePlan.getState().gestureStart && editsPlan(e)) {
      e.preventDefault()
      return
    }
    if (site.key(e)) {
      e.preventDefault()
      return
    }
    if (rectRoom.key(e)) {
      e.preventDefault()
      return
    }
    if (flow.key(e)) {
      e.preventDefault()
      return
    }
    if (sections.key(e)) {
      e.preventDefault()
      return
    }
    if (brush.key(e)) {
      e.preventDefault()
      return
    }
    if (mn.key(e)) {
      e.preventDefault()
      return
    }
    if (sk.key(e)) {
      e.preventDefault()
      return
    }
    if (ld.key(e)) {
      e.preventDefault()
      return
    }
    const st = usePlan.getState()
    const mod = e.ctrlKey || e.metaKey
    if ((e.key === 'PageUp' || e.key === 'PageDown') && !mod && !e.altKey && st.plan) {
      e.preventDefault()
      const next = stepLevel(st.plan, st.activeLevel, e.key === 'PageUp' ? 1 : -1)
      if (next) st.setActiveLevel(next)
      return
    }
    // The history the top bar's Undo works on (src/shell/undoTarget.ts): a tree marked for removal from Checks is the site's.
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      if (e.shiftKey) undoTarget('redo').redo()
      else undoTarget('undo').undo()
      return
    }
    if (mod && e.key.toLowerCase() === 'y') {
      e.preventDefault()
      undoTarget('redo').redo()
      return
    }
    if (mod) {
      // Select all, copy, cut, paste and duplicate; any other Ctrl/⌘ key goes on to the browser or the app (Ctrl+S saves).
      const k = e.key.toLowerCase()
      if (e.altKey || viewOnly) return
      const handled = k === 'a' ? selectAllOnLevel() : k === 'c' ? copySelected() : k === 'x' ? cutSelected() : k === 'v' ? pasteCopied(e.shiftKey) : k === 'd' ? duplicateSelected() : false
      if (handled) e.preventDefault()
      return
    }
    // + and − zoom, as the buttons do (in View on a phone too: they change nothing).
    if (e.key === '+' || e.key === '=') {
      e.preventDefault()
      zoomPlan(1)
      return
    }
    // (A minus sign in an angle being typed, 3000<-30, is part of it.)
    if ((e.key === '-' || e.key === '_') && typedKey(typed, e.key) === null) {
      e.preventDefault()
      zoomPlan(-1)
      return
    }
    // Arrows with nothing picked (or nothing that can move, where the plan is read) move the view,
    // Shift further, so the plan can be looked over without a pointer (WCAG 2.1.1).
    const pan = ARROW_KEYS[e.key]
    if (pan && (!st.selection || viewOnly) && !chain.length && !areaPts.length) {
      e.preventDefault()
      const step = e.shiftKey ? KEY_PAN.big : KEY_PAN.step
      setView(clampToBounds(panBy(v, rho, [-pan[0] * step, -pan[1] * step]), panBounds))
      settle()
      return
    }
    // View on a phone changes nothing; Esc still clears the selection.
    if (viewOnly && e.key !== 'Escape') return
    // Drawing by a face, H flips the side the wall goes (until the run's turn decides it).
    if (byFace && e.key.toUpperCase() === FLIP_KEY && !e.altKey && !typed) {
      e.preventDefault()
      flipWallSide()
      return
    }
    // A typed length sets the next wall or outline side, towards the pointer, kept square (snap.ts typedLengthEnd).
    const drawnFrom = tool === 'wall' || tool === 'retaining' ? chain.at(-1) : tool === 'area' || tool === 'roof' ? areaPts.at(-1) : undefined
    if (drawnFrom) {
      // A length, and with it an angle (3000<45) or metres (4.5m): src/pointer/typedEntry.ts.
      const next = typedKey(typed, e.key)
      if (next !== null) {
        e.preventDefault()
        setTyped(() => next)
        return
      }
      if (e.key === 'Backspace' && typed) {
        setTyped(s => s.slice(0, -1))
        return
      }
      // Mid-number, a stray letter is a slip of the finger, never a change of tool or a fit.
      if (typed && e.key.length === 1) return
      if (e.key === 'Enter' && typed) {
        const end = typedEnd(drawnFrom, cursor.now?.p ?? drawnFrom)
        // Off the plan (or still on the last corner) the pointer gives no direction: the number is kept, and what it waits for is said.
        if (!end) return typedEnd(drawnFrom, [drawnFrom[0] + 1, drawnFrom[1]]) ? st.notify(pointFirst(chain.length ? 'wall' : 'side')) : undefined
        st.notify(null)
        if (tool === 'wall') placeWallPoint(end)
        else if (tool === 'retaining') placeRetainingPoint(end)
        else setAreaPts([...areaPts, end])
        return
      }
    }
    // Before the first point a typed length has nothing to run from: the tool keeps the digits (0
    // isn't Fit while it's out) and says to click first. Rectangle room keeps its own (RectRoom.tsx).
    if (!drawnFrom && /^[0-9.]$/.test(e.key) && (tool === 'wall' || tool === 'retaining' || tool === 'area' || (tool === 'roof' && roofMode === 'outline'))) {
      e.preventDefault()
      st.notify(tool === 'area' || tool === 'roof' ? 'Click the first corner, then type each side’s length.' : 'Click where the wall starts, then type its length.')
      return
    }
    if (e.key === 'Escape') {
      if (chain.length) finishChain()
      else if (areaPts.length) setAreaPts([])
      else if (stairStart) {
        updateDraft(() => ({ stairStart: null }))
        if (usePlan.getState().notice === STAIR_NEXT) notify(null)
      }
      // With nothing under way, Esc goes back to Select from any tool; from Select it clears the selection.
      else if (tool !== 'select') st.setTool('select')
      else st.select(null)
      return
    }
    if (e.key === 'Enter' && (tool === 'area' || tool === 'roof') && areaPts.length >= 3) {
      if (tool === 'area') closeArea(areaPts)
      else closeRoof(areaPts)
      return
    }
    if (e.key.toLowerCase() === 'q') {
      // Turn the piece about to be placed, or the selected one, a quarter turn: clockwise, as its card counts it.
      const turn = e.shiftKey ? 90 : -90
      const sel = st.selection
      const f = sel?.type === 'furniture' ? st.plan?.furniture.find(x => x.id === sel.id) : undefined
      if (ghostAt(cursor.now)) st.setFurnitureDefaults({ ...st.furnitureDefaults, rotation: normDeg(st.furnitureDefaults.rotation + turn) })
      else if (f) st.commit(p => updateFurniture(p, f.id, { rotation: normDeg(f.rotation + turn) }))
      return
    }
    // H mirrors a handed piece (a corner sofa, a bath) left to right.
    if (e.key.toLowerCase() === 'h' && !e.altKey && st.selection?.type === 'furniture') {
      const id = st.selection.id
      const f = st.plan?.furniture.find(x => x.id === id)
      if (f && isHanded(f)) st.commit(p => mirrorFurniture(p, id))
      return
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && st.selection) {
      deleteSelected()
      return
    }
    // Arrows nudge what is selected 10 mm (Shift: 100 mm), the way the screen points. Shift here
    // is "bigger", not "snapping off", since no drag is under way.
    const arrow = ARROW_KEYS[e.key]
    if (arrow && st.selection && !chain.length && !areaPts.length) {
      const o = W(0, 0)
      const t = W(arrow[0] * 100, arrow[1] * 100)
      const len = Math.hypot(t[0] - o[0], t[1] - o[1]) || 1
      const clean = (x: number) => (Math.abs(x) < 1e-9 ? 0 : x)
      e.preventDefault()
      nudgeSelected([clean((t[0] - o[0]) / len), clean((t[1] - o[1]) / len)], e.shiftKey)
      return
    }
    // 0 fits the house, Shift+0 the block (F is the roof tool).
    if ((e.code === 'Digit0' || e.code === 'Numpad0') && singleKeysOn()) {
      e.preventDefault()
      st.requestFit(e.shiftKey ? 'block' : 'house')
      return
    }
    const map: Record<string, Tool> = {
      v: 'select',
      w: 'wall',
      t: 'retaining',
      d: 'door',
      n: 'window',
      o: 'opening',
      g: 'garage',
      r: 'room',
      a: 'area',
      f: 'roof',
      s: 'stair',
      u: 'furniture',
      m: 'move',
      l: 'measure',
      e: 'note',
      // The phone has no Sketch tool to pick.
      ...(touch?.phone ? {} : { k: 'sketch' as const }),
      p: 'path',
      i: 'steps',
      y: 'bed',
      j: 'fence',
    }
    const next = map[e.key.toLowerCase()]
    // In Earthworks its own tools open their tab, and Design's go to Design (TI-19, FL-15).
    if (next) pickToolByKey(next)
  })
  useEffect(() => {
    const heard = (e: KeyboardEvent) => onKey(e)
    window.addEventListener('keydown', heard)
    return () => window.removeEventListener('keydown', heard)
  }, [])
}
