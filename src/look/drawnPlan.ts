// The house the 3D view draws changes only with the parts of the plan it draws. Picking the street
// side, answering a check or writing a note made a new plan, and the 3D view built the whole house
// again for it (the audit: every change in 3D took seconds); now the view keeps the house it has.

import type { Plan } from '../plan/model'

/** The parts of a plan that never change the house, the ground or the garden as drawn in 3D. */
export const NOT_DRAWN_IN_3D: readonly (keyof Plan)[] = ['name', 'notes', 'checks', 'stormwater', 'da', 'basix', 'sections', 'sketch', 'sketchNames', 'location']

const skip = new Set<string>(NOT_DRAWN_IN_3D)

/** Whether two plans draw the same in 3D: every part the 3D view draws is the very same (an edit makes a new one). */
export function drawsTheSame(a: Plan, b: Plan): boolean {
  if (a === b) return true
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (skip.has(k)) continue
    if (a[k as keyof Plan] !== b[k as keyof Plan]) return false
  }
  return true
}
