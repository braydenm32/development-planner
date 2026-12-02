// Review › Checks' rows about the drawing itself, not a planning rule: a stair, door, window or
// wall drawn twice (src/plan/drawnTwice.ts), and a stair nobody can walk up because a wall
// blocks its foot or its top, or it arrives off the floor it goes to (src/plan/stairLanding.ts).
// Measured with the rest (./measure.ts), so the strip, the Overview and Checks count them alike.

import type { Vec2 } from '../lib/geom'
import { drawnTwice, twiceAt } from '../plan/drawnTwice'
import { levelById, toSite, type Plan } from '../plan/model'
import { stairLandingIssues, UNWALKABLE, type StairIssue } from '../plan/stairLanding'
import { stairLayout } from '../plan/stairs'
import type { CheckResult, DrawingPick, Source } from './types'

export interface DrawingFact {
  /** "twice:<id>" or "stair-walk:<id>". */
  id: string
  title: string
  value: string
  note: string
  pick: DrawingPick
}

/** Not a rule: the plan as drawn. */
export const DRAWING_SOURCE: Source = { clause: 'The plan as drawn', confidence: 'read', asAt: 'now' }

const SHORT: Partial<Record<StairIssue['id'], string>> = {
  'wall-foot': 'a wall blocks its foot',
  'wall-top': 'a wall blocks its top',
  wall: 'it runs through a wall',
  outside: 'it arrives outside the walls of the floor it goes to',
}

/** The drawing's problems, with where each is on the plan and in the survey's frame. */
export function drawingFacts(plan: Plan, origin: Vec2): DrawingFact[] {
  const site = (p: Vec2) => toSite(p, plan.placement, origin)
  const out: DrawingFact[] = []
  for (const t of drawnTwice(plan))
    out.push({
      id: `twice:${t.id}`,
      title: 'Drawn twice',
      value: t.text,
      note: t.removable
        ? 'The plan draws the two as one, so it’s easy to miss. Remove the copy, or Go to fix to pick it on the plan.'
        : 'The plan draws the two as one, so it’s easy to miss. Go to fix picks it on the plan: move it, or delete the one you don’t want.',
      pick: { sel: { type: t.kind, id: t.id }, level: t.level, frame: t.pts, at: site(twiceAt(t)), ...(t.removable ? { copy: true } : {}) },
    })
  for (const s of plan.stairs) {
    const issues = stairLandingIssues(plan, s).filter(i => UNWALKABLE.includes(i.id)).sort((a, b) => UNWALKABLE.indexOf(a.id) - UNWALKABLE.indexOf(b.id))
    if (!issues.length) continue
    const outline = stairLayout(s).outline
    const xs = outline.map(p => p[0])
    const ys = outline.map(p => p[1])
    const mid: Vec2 = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
    out.push({
      id: `stair-walk:${s.id}`,
      title: 'A stair that can’t be walked',
      value: `The stair on ${levelById(plan, s.level)?.name ?? 'a level'}: ${issues.map(i => SHORT[i.id]).join(', and ')}`,
      note: issues.map(i => i.text).join(' '),
      pick: { sel: { type: 'stair', id: s.id }, level: s.level, frame: outline, at: site(mid) },
    })
  }
  return out
}

/** The rows: each one to fix. */
export function drawingChecks(facts: DrawingFact[] | undefined): CheckResult[] {
  return (facts ?? []).map(f => ({ id: f.id, title: f.title, status: 'fail', value: f.value, note: f.note, source: DRAWING_SOURCE, pick: f.pick }))
}
