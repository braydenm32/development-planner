// "Dug in" (TI-17, FL-14): a pool or tank is the deepest dig on most blocks, and it's placed with
// the Furniture tool, a long way from Design › Ground. So once one is placed, or how it sits, how
// deep it goes, its size or its place is changed, a note says what that did to the cut: "Pool:
// dug in, +16.4 m³ of cut". Undo and redo say nothing (the undo toast speaks for them).

import { useEffect, useRef } from 'react'
import { furnitureName } from '../plan/furniture'
import { sitsInGround } from '../plan/groundPieces'
import type { Furniture, Plan } from '../plan/model'
import { usePlan } from '../plan/store'
import type { Earth } from '../plan/useEarthworks'
import { showToast } from '../safety/store'
import { goGround } from '../shell/parts'
import { pieceVolumes } from './groundPieceList'

/** What of a piece changes its dig. */
const digKey = (f: Furniture) => JSON.stringify([f.kind, f.level, f.at, f.width, f.depth, f.rotation, f.ground ?? null])

/** The pools and tanks a change put down or changed (not those it took away), by id. */
export function changedPieces(before: Plan, after: Plan): Furniture[] {
  if (before.furniture === after.furniture) return []
  const was = new Map(before.furniture.filter(f => sitsInGround(f.kind)).map(f => [f.id, digKey(f)]))
  return after.furniture.filter(f => sitsInGround(f.kind) && was.get(f.id) !== digKey(f))
}

/** Less than this (m³) isn't worth a note. */
const WORTH = 0.05

/** The note for a piece's change in cut and fill, or null when it hardly moves any earth. */
export function dugInText(f: Furniture, before: { cut: number; fill: number } | null, after: { cut: number; fill: number } | null, isNew: boolean): string | null {
  const cut = (after?.cut ?? 0) - (before?.cut ?? 0)
  const fill = (after?.fill ?? 0) - (before?.fill ?? 0)
  if (Math.abs(cut) < WORTH && Math.abs(fill) < WORTH) return null
  const sign = (v: number) => `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)} m³`
  const parts = [Math.abs(cut) >= WORTH && `${sign(cut)} of cut`, Math.abs(fill) >= WORTH && `${sign(fill)} of fill`].filter(Boolean).join(', ')
  const all = after ? ` (${after.cut.toFixed(1)} m³ dug in all for it)` : ''
  return `${furnitureName(f)}${isNew ? ' placed' : ' changed'}: dug in ${parts}${!isNew && cut > 0 ? all : ''}.`
}

interface Seen {
  plan: Plan
  earth: Earth | null
}

/** The note for going from one plan to the next, or null: none for a project opening, an undo or a redo. */
export function dugInNote(prev: Seen | null, next: Seen, history: { past: number; future: number }): string | null {
  if (!prev || prev.plan === next.plan || history.future > 0 || history.past === 0) return null
  const changed = changedPieces(prev.plan, next.plan)
  if (!changed.length) return null
  const had = new Set(prev.plan.furniture.map(f => f.id))
  const lines = changed.map(f => dugInText(f, had.has(f.id) ? pieceVolumes(prev.earth, f) : null, pieceVolumes(next.earth, f), !had.has(f.id))).filter(t => t !== null)
  return lines.length ? lines.join(' ') : null
}

/** Says what placing or changing a pool or tank digs, once the earthworks have caught up (after a drag, once it's let go). */
export function useDugInNote(plan: Plan | null, earth: Earth | null) {
  const dragging = usePlan(s => s.gestureStart !== null)
  const last = useRef<Seen | null>(null)
  useEffect(() => {
    if (!plan || dragging) return
    const prev = last.current
    last.current = { plan, earth }
    const st = usePlan.getState()
    const text = dugInNote(prev, { plan, earth }, { past: st.past.length, future: st.future.length })
    if (text) showToast({ text, link: { label: 'See the cut and fill', go: () => goGround('levelling') } })
  }, [plan, earth, dragging])
}
