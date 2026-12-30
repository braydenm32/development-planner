import { create } from 'zustand'
import type { Vec2 } from '../lib/geom'
import type { Heightfield } from '../lib/terrain'
import { useRouter } from '../nav/router'
import type { Route } from '../nav/route'
import { showToast } from '../safety/store'
import { isRetaining, keepDraftWall, newId, type Plan, type Wall } from './model'
import { deleteSelection, updateWall } from './ops'
import { levelsForHeight, retainDefaults, retainingProfile, type Side } from './retaining'
import { joinNewWalls } from './retainJoin'
import { usePlan } from './store'

interface RetainingSession {
  /**
   * The wall just drawn with the Retaining wall tool, while its panel invites its earth side and
   * height: the first of its run. It's already kept, like anything else drawn; this only changes
   * what its panel says.
   */
  newWall: string | null
  /**
   * Every piece of the run the tool is drawing, first first: the tool carries on from each end, so
   * one run turns corners. The panel asks once, about the first, and its answers go to them all.
   */
  run: string[]
  /** Thickness of the next wall the tool draws (m). */
  thickness: number
  /** The wall whose earth side the next click on the plan chooses. */
  sidePick: string | null
}

export const useRetaining = create<RetainingSession>(() => ({ newWall: null, run: [], thickness: 0.2, sidePick: null }))

/** A retaining wall from a to b, set up from the ground and the house around it. */
export function newRetainingWall(plan: Plan, level: string, a: Vec2, b: Vec2, thickness: number, origin: Vec2, natural: Heightfield): Wall {
  const w: Wall = { id: newId('wall'), level, a: [a[0], a[1]], b: [b[0], b[1]], thickness, kind: 'retaining' }
  return { ...w, retain: retainDefaults(w, plan, origin, natural) }
}

/** While the session itself changes the plan, its own listener stays out of the way. */
let busy = false
function quietly(fn: () => void) {
  const was = busy
  busy = true
  try {
    fn()
  } finally {
    busy = was
  }
}

/**
 * Add a retaining wall as one undoable step, select it, and open its panel as a new wall, inviting
 * its earth side (from the ground, to change) and height. It's kept as soon as it's drawn, as any
 * drawing is: Undo or Delete takes it off, and leaving its panel leaves it on the plan. With
 * `pickSide` the next click on the plan picks its earth side.
 */
export function placeRetainingWall(w: Wall, { pickSide = false }: { pickSide?: boolean } = {}) {
  const st = usePlan.getState()
  const wall = keepDraftWall(w)
  quietly(() => {
    // Started or ended on (or just short of) the end of a wall already there that holds back the same side: one wall with it.
    st.commit(p => joinNewWalls({ ...p, walls: [...p.walls, wall] }, [wall.id]))
    st.select({ type: 'wall', id: w.id })
    useRetaining.setState({ newWall: w.id, run: [w.id], sidePick: pickSide ? w.id : null })
  })
}

/**
 * The tool's next piece, from the end of the last: added to the run (one undoable step) holding
 * back the same side, at the height asked of the first if one was. The first stays selected, its
 * panel asking for them all. Returns false when there's no run to carry on (the tool starts one).
 */
export function extendRun(w: Wall, origin: Vec2, natural: Heightfield): boolean {
  const { newWall, run } = useRetaining.getState()
  const st = usePlan.getState()
  const head = newWall ? st.plan?.walls.find(x => x.id === newWall) : undefined
  if (!head?.retain || !st.plan) return false
  const plan = st.plan
  const fresh = retainDefaults(w, plan, origin, natural, head.retain.high)
  const asked = head.retain.askedHeight
  const retain = asked !== undefined ? levelsForHeight(fresh, plan, retainingProfile({ ...w, retain: fresh }, plan, origin, natural), asked) : fresh
  const wall: Wall = { ...w, retain: tidyRetain(retain) }
  quietly(() => {
    st.commit(p => joinNewWalls({ ...p, walls: [...p.walls, wall] }, [wall.id]))
    useRetaining.setState({ run: [...run, wall.id] })
  })
  return true
}

/** The walls of the run a wall is the head of (just it, when it heads none). */
const runOf = (id: string) => {
  const { newWall, run } = useRetaining.getState()
  return newWall === id && run.length ? run : [id]
}

/**
 * The height asked of a new run, for every piece of it (one undoable step): each is levelled to
 * hold back `h` on its earth side, measured on `ground` (the finished ground).
 */
export function answerRunHeight(id: string, h: number, origin: Vec2, ground: Heightfield) {
  const ids = runOf(id)
  usePlan.getState().commit(p => {
    let next = p
    for (const wid of ids) {
      const w = next.walls.find(x => x.id === wid)
      if (!w || !isRetaining(w)) continue
      const r = w.retain ?? { high: retainingProfile(w, next, origin, ground).high ?? 'left' }
      const prof = retainingProfile(w, next, origin, ground)
      next = updateWall(next, wid, { retain: tidyRetain({ ...levelsForHeight(r, next, prof, h), draft: undefined }) })
    }
    return next
  })
}

/**
 * Add a wall already answered for (the retaining wall offer's): one undoable step, selected so its
 * panel shows it to change, with no Keep to press. Says so, with an Undo.
 */
export function placeKeptRetainingWall(w: Wall, text = 'Retaining wall added. Its panel has its height and side to change.') {
  const st = usePlan.getState()
  quietly(() => {
    st.commit(p => ({ ...p, walls: [...p.walls, w] }))
    st.select({ type: 'wall', id: w.id })
    useRetaining.setState({ newWall: null, run: [], sidePick: null })
  })
  const after = usePlan.getState().plan
  showToast({
    text,
    undo: () => {
      if (usePlan.getState().plan === after) usePlan.getState().undo()
    },
  })
}

/** Choose a wall's earth side with the next click on the plan (Esc or another selection stops it). */
export const startSidePick = (id: string) => useRetaining.setState({ sidePick: id })
export const stopSidePick = () => useRetaining.setState({ sidePick: null })
/** The Retaining wall tool waits while a wall just drawn asks for its earth side: a click answers that, and starts no other wall. */
export const waitingForSide = () => !!useRetaining.getState().sidePick

/**
 * A click this close to a wall's line (m) is on the wall, not on either side of it: the second click
 * of a double-click that finished the wall lands here, and is no answer to "which side?".
 */
export const SIDE_PICK_CLEAR = 0.3

/**
 * Which side of a wall a point is on, looking from its start to its end: the earth side when
 * picking. Null within `clear` of its line (or of the line run on past its ends).
 */
export function sideOfWall(w: Pick<Wall, 'a' | 'b'>, p: Vec2, clear = 0): Side | null {
  const c = (w.b[0] - w.a[0]) * (p[1] - w.a[1]) - (w.b[1] - w.a[1]) * (p[0] - w.a[0])
  const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])
  const off = len > 1e-9 ? Math.abs(c) / len : Math.abs(c)
  return off < 1e-9 || off < clear ? null : c > 0 ? 'left' : 'right'
}

/**
 * Hold back the earth on `side` of a retaining wall (one undoable step): its levels start again from
 * the ground and the house on that side, keeping a top it was given. When that side is lower than the
 * other, it's filled: it becomes level ground `height` above the open side (the height asked for, or
 * `height`, the one the wall showed), so the earth side does end up higher.
 */
export function setEarthSide(id: string, side: Side, origin: Vec2, natural: Heightfield, height?: number) {
  const st = usePlan.getState()
  const w = st.plan?.walls.find(x => x.id === id)
  if (!w || !isRetaining(w)) return
  // A new run turns as one: every piece holds back the same side (they were drawn end to end). That's
  // one answer for them all, not a pick for each, so a house put on them still works out its own sides.
  const ids = runOf(id)
  if (ids.length > 1) {
    if (w.retain?.high !== side) st.commit(p => ids.reduce((next, wid) => withEarthSide(next, wid, side, origin, natural, wid === id ? height : undefined), p))
    return
  }
  // Picked for this wall: remembered, so nothing turns it back (src/plan/earthSide.ts). Pressing the
  // side it's on already picks that side too.
  if (w.retain?.high === side && w.retain.sideBy === 'hand') return
  st.commit(p => {
    const next = withEarthSide(p, id, side, origin, natural, height)
    const r = next.walls.find(x => x.id === id)?.retain
    return r ? updateWall(next, id, { retain: { ...r, sideBy: 'hand' } }) : next
  })
}

/** The plan with a wall's earth side set (see setEarthSide). */
function withEarthSide(p: Plan, id: string, side: Side, origin: Vec2, natural: Heightfield, height?: number): Plan {
  const w = p.walls.find(x => x.id === id)
  if (!w || !isRetaining(w) || w.retain?.high === side) return p
  const fresh = { ...retainDefaults(w, p, origin, natural, side), top: w.retain?.top }
  const nat = retainingProfile({ ...w, retain: undefined }, p, origin, natural)
  // The earth side ends up lower unless something raises it: the natural ground leans the other way
  // and no level was set. The open side is natural ground (or its own level) here.
  const lower = nat.high !== side && fresh.highLevel === undefined && fresh.lowLevel === undefined
  const h = w.retain?.askedHeight ?? (lower ? height : undefined)
  const next = h !== undefined && h > 0.05 ? levelsForHeight(fresh, p, { ...nat, wall: w }, h) : fresh
  // A height that wasn't typed stays unasked, so the panel goes on showing what the ground gives.
  return updateWall(p, id, { retain: tidyRetain({ ...next, askedHeight: w.retain?.askedHeight, filledSide: next !== fresh && w.retain?.askedHeight === undefined ? true : undefined }) })
}

/**
 * The plan `after` a move, with every retaining wall that moved (from `before`) and was asked a
 * height still holding that height at its new place, its earth-side level worked out again on
 * `ground` there: the finished ground the panel measures it on, or the natural ground (TI-05). Without this a wall slid 2 m downhill kept its earth-side RL and
 * grew from 0.5 m to over 1 m. A wall whose levels were typed as RLs keeps them.
 */
export function keepAskedHeights(before: Plan, after: Plan, origin: Vec2, ground: Heightfield): Plan {
  let next = after
  for (const w of after.walls) {
    const asked = w.retain?.askedHeight
    if (!isRetaining(w) || asked === undefined || !w.retain) continue
    const was = before.walls.find(x => x.id === w.id)
    if (!was || (sameAt(was.a, w.a) && sameAt(was.b, w.b))) continue
    const prof = retainingProfile(w, next, origin, ground)
    next = updateWall(next, w.id, { retain: tidyRetain(levelsForHeight(w.retain, next, prof, asked)) })
  }
  return next
}
const sameAt = (p: Vec2, q: Vec2) => Math.abs(p[0] - q[0]) < 1e-9 && Math.abs(p[1] - q[1]) < 1e-9

/** Drop unset levels, so a saved wall only holds what was asked. */
export function tidyRetain<R extends object>(r: R): R {
  const out = { ...r }
  for (const k of Object.keys(out) as (keyof R)[]) if (out[k] === undefined) delete out[k]
  return out
}

/** Done with the wall just drawn: its panel stops inviting answers, and nothing is selected. It stays. */
export function keepNewRetaining() {
  quietly(() => {
    useRetaining.setState({ newWall: null, run: [], sidePick: null })
    usePlan.getState().select(null)
  })
}

/** Delete the wall just drawn, every piece of its run, as one step (Undo brings it back). */
export function cancelNewRetaining() {
  const id = useRetaining.getState().newWall
  if (!id) return
  const ids = runOf(id)
  quietly(() => {
    useRetaining.setState({ newWall: null, run: [], sidePick: null })
    const st = usePlan.getState()
    st.commit(p => ids.reduce((next, wid) => deleteSelection(next, { type: 'wall', id: wid }), p))
    st.select(null)
  })
}

/**
 * The wall just drawn was left (another selection, tool or tab): it stays on the plan with the
 * earth side and height its panel showed, as any drawing does. Only the asking stops.
 */
export function leaveNewRetaining() {
  if (useRetaining.getState().newWall) useRetaining.setState({ newWall: null, run: [], sidePick: null })
}

usePlan.subscribe((s, prev) => {
  if (busy) return
  // A plan that still has a wall an older version left waiting for Keep (one loaded without being
  // read from a file): it's kept, never dropped.
  if (s.plan !== prev.plan && s.plan?.walls.some(w => w.retain?.draft)) {
    const plan = { ...s.plan, walls: s.plan.walls.map(keepDraftWall) }
    quietly(() => usePlan.setState({ plan }))
  }
  const { newWall, sidePick } = useRetaining.getState()
  const sel = s.selection
  const kept = (id: string | null) => !!id && sel?.type === 'wall' && sel.id === id && !!s.plan?.walls.some(w => w.id === id)
  // Another selection, or another tool, leaves the new wall (it stays); the side question stops.
  if (newWall && (!kept(newWall) || s.tool !== prev.tool)) leaveNewRetaining()
  else if (sidePick && !kept(sidePick)) useRetaining.setState({ sidePick: null })
})

/** Where a route is in the app: its area and tab. */
const tabOf = (r: Route) => (r.kind === 'app' ? `${r.area}/${r.tab}` : r.kind)

// Going to another tab (or out of the project) leaves the new wall too. Arriving at the Retaining walls
// part of Design › Ground, which opens for a wall just drawn there, doesn't.
useRouter.subscribe((s, prev) => {
  const to = tabOf(s.route)
  if (to === tabOf(prev.route) || to === 'design/ground') return
  if (useRetaining.getState().newWall) leaveNewRetaining()
})
