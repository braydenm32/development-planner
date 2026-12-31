// The height a suggested wall will have once it's added (TI-16). A suggestion's height is read off
// the earthworks with a batter where the wall would go; once the wall is in, it stops the batter and
// the ground beside it settles a little differently, so "up to 0.98 m" after Add could follow a
// list that said 0.82 m. So each suggestion is also added in a trial, a moment after it's found,
// measured as its panel measures it, and that height is what the list, its tag and Add then say.
//
// The walls suggested to keep earth off a boundary are tried first (./boundaryTry.ts): run on past
// their ends until the boundary check passes, or said not to be enough.

import { create } from 'zustand'
import type { CheckTree } from '../checks/types'
import type { Survey } from '../lib/survey'
import type { Plan } from '../plan/model'
import { workAside } from '../plan/earthAway'
import type { Earth } from '../plan/useEarthworks'
import { measureAdd, worth, type AddedWall } from './addMeasure'
import { boundaryTried, forBoundary, leftWords, triedWhy, withPath, type BoundaryTry } from './boundaryTry'
import { needsEngineer } from '../checks/engineer'
import { whyAtHeight, type WallSuggestion } from './suggest'
import type { SuggesterSettings } from './walls'

export { measureAdd, type AddedWall } from './addMeasure'

/** Heights measured so far, for each earthworks result, by suggestion. */
const measured = new WeakMap<Earth, Map<string, AddedWall | null>>()
/** What trying the boundary's walls found, for each earthworks result and the walls on offer then. */
const tried = new WeakMap<Earth, { keys: string; found: BoundaryTry }>()

const keysOf = (list: WallSuggestion[]) => list.map(s => s.key).join('\n')
const triedFor = (list: WallSuggestion[], earth: Earth): BoundaryTry | null => {
  const t = tried.get(earth)
  return t && t.keys === keysOf(list) ? t.found : null
}

/** Bumped as heights come in, so what shows them draws again. */
export const useAddHeights = create<{ n: number }>(() => ({ n: 0 }))

/** The boundary's walls as they were tried: as long as they need to be, and saying what they do. */
function withTried(list: WallSuggestion[], earth: Earth): WallSuggestion[] {
  const t = triedFor(list, earth)
  if (!t) return list
  return list.map(s => {
    if (!forBoundary(s)) return s
    const path = t.longer.find(x => x.key === s.key)?.path
    return { ...(path ? withPath(s, path) : s), why: triedWhy(s, t) }
  })
}

/**
 * The suggestions with the heights Add will give them, where measured; the rest as they are. The
 * line that says why gives the same height. A wall the design already has (implied, a step or an
 * open edge) keeps its own height, the one the list, the strip, Costs and the checks count: what Add
 * would leave it holding is kept beside it (`adds`). `list` is every wall on offer, as found.
 */
export function withAddHeights(list: WallSuggestion[], earth: Earth | null): WallSuggestion[] {
  if (!earth) return list
  const m = measured.get(earth)
  const now = withTried(list, earth)
  if (!m?.size) return now
  return now.map(s => {
    const a = m.get(s.key)
    if (!a) return s
    if (s.rule === 'implied') return { ...s, adds: a.height }
    return { ...s, height: a.height, adds: a.height, why: whyAtHeight(s, a.height), engineer: needsEngineer(a.height) }
  })
}

/**
 * What to do where the earthworks fail the boundary check and there's no wall left to suggest for
 * it, once tried; null otherwise (a wall that isn't enough says so in its own line).
 */
export function boundaryLeft(list: WallSuggestion[], earth: Earth | null): string | null {
  const left = earth && !list.some(forBoundary) ? triedFor(list, earth)?.left : null
  return left ? `No wall clears the ${left.edge} boundary: ${leftWords(left)}.` : null
}

/** What trying the walls needs besides the plan: what the suggestions were found with. */
export interface TryContext {
  trees: CheckTree[]
  suggester: SuggesterSettings
  /** The boundary check fails as the plan is, so it's tried even with no wall suggested for it. */
  failing?: boolean
}

/** Try and measure every suggestion now (as a test, or a print, would). */
export function measureAll(plan: Plan, list: WallSuggestion[], survey: Survey, earth: Earth, ctx?: TryContext) {
  if (ctx && wantsTry(list, ctx) && !triedFor(list, earth)) tried.set(earth, { keys: keysOf(list), found: boundaryTried({ plan, list, trees: ctx.trees, suggester: ctx.suggester }, survey, earth.prep.natural, earth) })
  const m = measured.get(earth) ?? new Map<string, AddedWall | null>()
  for (const s of withTried(list, earth)) if (worth(s) && !m.has(s.key)) m.set(s.key, measureAdd(plan, s, survey, earth))
  measured.set(earth, m)
}

const wantsTry = (list: WallSuggestion[], ctx: TryContext) => !!ctx.failing || list.some(forBoundary)

let timer: ReturnType<typeof setTimeout> | null = null
let waiting: Earth | null = null
/** One of those showing the suggestions wants the boundary tried for this earthworks, wall or no wall. */
let failing: Earth | null = null
/** Calls off the trial out on the earthworks worker. */
let callOff: (() => void) | null = null

/**
 * Measure the suggestions a moment after they show, then draw them again. Only the latest
 * earthworks are measured: while a drag changes them, each new one puts the work off again. The
 * trials run on the earthworks worker where there is one (src/plan/earthAside.ts), the same trials
 * off the page; otherwise here.
 */
export function scheduleAddHeights(plan: Plan, list: WallSuggestion[], survey: Survey, earth: Earth | null, ctx: TryContext) {
  if (!earth || typeof window === 'undefined') return
  if (ctx.failing) failing = earth
  if (waiting === earth) return
  const m = measured.get(earth)
  const wants = () => wantsTry(list, { ...ctx, failing: failing === earth }) && !triedFor(list, earth)
  if (!wants() && list.every(s => !worth(s) || m?.has(s.key))) return
  if (timer) clearTimeout(timer)
  callOff?.()
  callOff = null
  waiting = earth
  const drawn = () => useAddHeights.setState(s => ({ n: s.n + 1 }))
  const here = () => {
    waiting = null
    measureAll(plan, list, survey, earth, { ...ctx, failing: failing === earth })
    drawn()
  }
  const heights = () => {
    const have = measured.get(earth)
    const left = withTried(list, earth).filter(s => worth(s) && !have?.has(s.key))
    const off = left.length
      ? workAside({ kind: 'addHeights', plan, list: left }, got => {
          callOff = null
          const ours = waiting === earth
          if (ours) waiting = null
          // The worker couldn't: worked out here, unless newer earthworks have taken its place.
          if (!got) return ours ? here() : undefined
          const kept = measured.get(earth) ?? new Map<string, AddedWall | null>()
          for (const [key, added] of got) if (!kept.has(key)) kept.set(key, added)
          measured.set(earth, kept)
          drawn()
        })
      : null
    if (off) callOff = off
    else here()
  }
  timer = setTimeout(() => {
    timer = null
    if (!wants()) return heights()
    const off = workAside({ kind: 'boundary', ask: { plan, list, trees: ctx.trees, suggester: ctx.suggester } }, got => {
      callOff = null
      if (waiting !== earth) return
      if (!got) return here()
      tried.set(earth, { keys: keysOf(list), found: got })
      // A longer wall is measured at its new length.
      const m = measured.get(earth)
      for (const s of got.longer) m?.delete(s.key)
      // Shown once, with the heights: a wall never shows its new length with the height of its old one.
      heights()
    })
    if (off) callOff = off
    else here()
  }, 250)
}
