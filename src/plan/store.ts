import { create } from 'zustand'
import { dismissToast, showToast } from '../safety/store'
import { findSelection } from '../shell/selection'
import { roomsForNewSpaces } from './autoRooms'
import { sidesForNewHouse } from './earthSide'
import { followWalls } from './roofFollow'
import { keepEdges } from './edges'
import { keepFloorTypes } from './floorTypes'
import { followLevels, linkStairs } from './stairs'
import { NEW_WINDOW_STYLE, type OpeningStyle } from './openingStyles'
import type { RoomTypeId } from './roomTypes'
import { fitOpenings, fixesText, type OpeningFix } from './openingFit'
import {
  adoptOrphans,
  DOOR_DEFAULT,
  GARAGE_DOOR_DEFAULT,
  normalizePlan,
  OPENING_DEFAULT,
  sortedLevels,
  WINDOW_DEFAULT,
  type AreaKind,
  type OpeningKind,
  type Plan,
  type RoofType,
  type StairShape,
  type WallKind,
} from './model'

export type Tool = 'select' | 'wall' | 'retaining' | 'door' | 'window' | 'opening' | 'garage' | 'room' | 'area' | 'roof' | 'stair' | 'furniture' | 'move' | 'measure' | 'note' | 'sketch' | 'path' | 'steps' | 'bed' | 'fence'

/** Tools that put an opening in a wall, each of its own kind. */
export const OPENING_TOOLS = ['door', 'window', 'opening', 'garage'] as const
export const isOpeningTool = (t: Tool): t is OpeningKind => (OPENING_TOOLS as readonly string[]).includes(t)

export type Selection =
  | { type: 'wall'; id: string }
  | { type: 'opening'; id: string }
  | { type: 'room'; id: string }
  | { type: 'area'; id: string }
  | { type: 'roof'; id: string }
  | { type: 'stair'; id: string }
  | { type: 'furniture'; id: string }
  /** A sketch line or a kept measurement (src/sketch): it shows on every level. */
  | { type: 'sketch'; id: string }
  /** Ground painted with the grading brush (src/grading): it's on the ground, so on every level. */
  | { type: 'grade'; id: string }
  /** A path, outdoor steps, a garden bed or a fence (src/landscape): on the ground, so on every level. */
  | { type: 'land'; id: string }

export interface OpeningDefaults {
  width: number
  height: number
  sill: number
  /** The kind of door or window the tool draws (src/plan/openingStyles.ts); missing draws a hinged door, or (in older settings) a window of no kind. */
  style?: OpeningStyle
}

export interface RoofDefaults {
  type: RoofType
  pitch: number
  overhang: number
  /** Flat roofs: their fall, degrees. Missing: dead level. */
  fall?: number
}

/** What a click with the Roof tool does: roof the building it lands in, or put down a corner of an outline. */
export type RoofMode = 'building' | 'outline'

export interface StairDefaults {
  shape: StairShape
  width: number
  turn: 'left' | 'right'
}

export interface FurnitureDefaults {
  /** Catalog key of the item the Furniture tool places. */
  kind: string
  /** Turn of the next item, unless a wall turns it. */
  rotation: number
}

interface PlanStore {
  plan: Plan | null
  past: Plan[]
  future: Plan[]
  gestureStart: Plan | null
  /**
   * The plan as a drag on it has it so far, from the drag's first move until it is let go. `plan` stays as it
   * was all that time, so nothing that draws the plan draws it again on each move; what follows the drag asks
   * for this (useLivePlan).
   */
  moving: Plan | null
  activeLevel: string
  tool: Tool
  /** The first item picked. With `extra`, it's a group; every panel that wants one item reads this. */
  selection: Selection | null
  /** Items picked along with `selection` (Ctrl/Cmd+click, a box, select all). Empty for one item. */
  extra: Selection[]
  wallStyle: { kind: WallKind; thickness: number }
  openingDefaults: Record<OpeningKind, OpeningDefaults>
  roofDefaults: RoofDefaults
  roofMode: RoofMode
  stairDefaults: StairDefaults
  /** The Area tool's type: what the next outdoor area is. */
  areaDefault: AreaKind
  /**
   * While the ground's Driveway button has the Area tool drawing driveways, the type the person
   * picked for it, which comes back once the tool is put down or the ground's tabs are left
   * (endDriveway): a driveway drawn from there never changes the Outdoor area tool's own type.
   * Null otherwise.
   */
  areaReturn: AreaKind | null
  /** The type the Room tool gives the next room; null leaves it to be picked after placing. */
  roomTypeDefault: RoomTypeId | null
  furnitureDefaults: FurnitureDefaults
  notice: string | null
  /** Bumped to ask the plan view to fit the drawing. */
  fitToken: number
  /** What the next fit frames: the house, or the whole block. */
  fitTarget: 'house' | 'block'

  load: (plan: Plan | null) => void
  /** Apply a change as one undoable step. */
  commit: (fn: (p: Plan) => Plan) => void
  /** Start a drag: changes until endGesture() become one undoable step. */
  beginGesture: () => void
  preview: (fn: (p: Plan) => Plan) => void
  /** The same for a drag on the plan's drawing, whose changes are in `moving` until endGesture() puts them in the plan, once. */
  carry: (fn: (p: Plan) => Plan) => void
  endGesture: () => void
  /** Give a drag up: the plan is as it was when it began. */
  dropGesture: () => void
  undo: () => void
  redo: () => void
  setTool: (t: Tool) => void
  select: (s: Selection | null) => void
  /** Pick a group (the first becomes `selection`). */
  selectMany: (items: Selection[]) => void
  /** Add the item to the group, or take it out if it's in. */
  toggleSelect: (s: Selection) => void
  /** Like commit, but a run of nudges with the same `key`, close together, is one undo step. */
  nudge: (key: string, fn: (p: Plan) => Plan) => void
  setActiveLevel: (id: string) => void
  setWallStyle: (s: { kind: WallKind; thickness: number }) => void
  setOpeningDefaults: (kind: OpeningKind, d: OpeningDefaults) => void
  setRoofDefaults: (d: RoofDefaults) => void
  setRoofMode: (m: RoofMode) => void
  setStairDefaults: (d: StairDefaults) => void
  setAreaDefault: (k: AreaKind) => void
  /** The Area tool draws driveways for now (the ground's Driveway button), keeping the type picked for it (areaReturn). */
  drawDriveways: () => void
  /** The Area tool goes back to the type picked for it, after drawing driveways for the ground's Driveway button. */
  endDriveway: () => void
  setRoomTypeDefault: (t: RoomTypeId | null) => void
  setFurnitureDefaults: (d: FurnitureDefaults) => void
  notify: (msg: string | null) => void
  requestFit: (target?: 'house' | 'block') => void
}

const HISTORY = 200

/** Presses of an arrow key closer together than this (ms) are one undo step. */
const NUDGE_RUN_MS = 900
let nudgeRun: { key: string; base: Plan; result: Plan; at: number } | null = null

/** Undo and redo keep what is selected when it's still there (on this level, or the sketch or an outdoor area, which are on every level), and drop the rest. */
function keepSelection(plan: Plan, st: { selection: Selection | null; extra: Selection[]; activeLevel: string }) {
  const all = (st.selection ? [st.selection, ...st.extra] : []).filter(s => {
    const f = findSelection(plan, s.id)
    return !!f && (f.level === st.activeLevel || f.sel.type === 'sketch' || f.sel.type === 'grade' || f.sel.type === 'land' || f.sel.type === 'area')
  })
  return { selection: all[0] ?? null, extra: all.slice(1) }
}

/** Openings the last tidy had to narrow or drop to fit their walls, to be said once the change is kept. */
let lastFixes: OpeningFix[] = []

/**
 * After every change: openings stay in their walls, stairs keep to the levels they join, and a
 * floor that was the lowest keeps the floor type it was built with, and each pad the edges chosen
 * for it, when levels change order.
 * A change that leaves the plan as it was gives back the plan itself, so it adds no undo step.
 * Only openings the change touched are fitted to their walls (`since`: the plan the change
 * started from, which for a drag is the plan when it began), so the rest stay as they were saved.
 */
function tidy(p: Plan, before: Plan, since: Plan = before): Plan {
  const fitted = fitOpenings(adoptOrphans(p), since)
  lastFixes = fitted.fixes
  // Roofs that fit their walls follow them (src/plan/roofFollow.ts), in the same step.
  const next = followWalls(keepEdges(before, keepFloorTypes(before, followLevels(linkStairs(fitted.plan)))), before)
  return samePlan(next, before) ? before : next
}

/**
 * What follows from where a change left the walls, in the same step: a space they close round is a
 * room (src/plan/autoRooms.ts), and a retaining wall a house wall was put on works out its earth
 * side (src/plan/earthSide.ts).
 */
const settleWalls = (before: Plan, after: Plan): Plan => sidesForNewHouse(before, roomsForNewSpaces(before, after))

/** Two plans hold the same things (compared part by part, so parts that weren't touched cost nothing). */
function samePlan(a: Plan, b: Plan): boolean {
  if (a === b) return true
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Plan>
  for (const k of keys) if (a[k] !== b[k] && JSON.stringify(a[k]) !== JSON.stringify(b[k])) return false
  return true
}

/**
 * Say that doors or windows were narrowed (or dropped) to fit a wall that got shorter, with Undo.
 * The toast goes once something else changes the plan, so its Undo never undoes another thing.
 */
function reportFixes() {
  const text = fixesText(lastFixes)
  lastFixes = []
  if (!text) return
  const after = usePlan.getState().plan
  let unsub = () => {}
  const id = showToast({
    text,
    undo: () => {
      const st = usePlan.getState()
      if (st.plan === after) st.undo()
    },
    settle: () => unsub(),
  })
  unsub = usePlan.subscribe(s => {
    if (s.plan === after) return
    unsub()
    dismissToast(id)
  })
}

/**
 * The level to draw on once the plan is `next`: the one being drawn on while it's still there,
 * else the nearest level left, by floor height (`before` is the plan that still had it). Drawing
 * on a level that's gone would save walls no level shows.
 */
export function levelStillThere(next: Plan, before: Plan | null, active: string): string {
  if (next.levels.some(l => l.id === active) || !next.levels.length) return active
  const was = before?.levels.find(l => l.id === active)?.elevation ?? 0
  return next.levels.reduce((best, l) => (Math.abs(l.elevation - was) < Math.abs(best.elevation - was) ? l : best)).id
}

/** The plan changed to `next`: stay on a level it has. */
function onLevel(next: Plan, before: Plan | null, st: { activeLevel: string }): Partial<Pick<PlanStore, 'activeLevel' | 'selection' | 'extra'>> {
  const activeLevel = levelStillThere(next, before, st.activeLevel)
  return activeLevel === st.activeLevel ? {} : { activeLevel, selection: null, extra: [] }
}

/** The plan as the person sees it now: with a drag under way, as far as it has got. */
const nowIn = (s: Pick<PlanStore, 'plan' | 'moving'>) => s.moving ?? s.plan

export const usePlan = create<PlanStore>((setState, getState) => ({
  plan: null,
  past: [],
  future: [],
  gestureStart: null,
  moving: null,
  activeLevel: 'level_ground',
  tool: 'select',
  selection: null,
  extra: [],
  wallStyle: { kind: 'external', thickness: 0.27 },
  // A new window is a sliding one, at the window's usual size, until another kind is picked.
  openingDefaults: { door: DOOR_DEFAULT, window: { ...WINDOW_DEFAULT, style: NEW_WINDOW_STYLE }, opening: OPENING_DEFAULT, garage: GARAGE_DOOR_DEFAULT },
  roofDefaults: { type: 'hip', pitch: 22.5, overhang: 0.45 },
  roofMode: 'building',
  stairDefaults: { shape: 'straight', width: 0.9, turn: 'left' },
  areaDefault: 'garden',
  areaReturn: null,
  roomTypeDefault: null,
  furnitureDefaults: { kind: 'bed-queen', rotation: 0 },
  notice: null,
  fitToken: 0,
  fitTarget: 'house',

  load: plan =>
    setState({
      fitToken: getState().fitToken + 1,
      fitTarget: 'house',
      plan,
      past: [],
      future: [],
      moving: null,
      selection: null,
      extra: [],
      // The lowest floor, the one on the ground, whatever order the file lists the levels in.
      activeLevel: (plan && sortedLevels(plan)[0]?.id) ?? 'level_ground',
    }),

  commit: fn => {
    const { past } = getState()
    const plan = nowIn(getState())
    if (!plan) return
    const next = tidy(settleWalls(plan, fn(plan)), plan)
    if (next === plan) return
    setState({ plan: next, moving: null, past: [...past, plan].slice(-HISTORY), future: [], ...onLevel(next, plan, getState()) })
    reportFixes()
  },

  beginGesture: () => setState({ plan: nowIn(getState()), gestureStart: nowIn(getState()), moving: null }),

  preview: fn => {
    const { plan, gestureStart } = getState()
    if (!plan) return
    setState({ plan: tidy(fn(plan), plan, gestureStart ?? plan) })
  },

  carry: fn => {
    const { gestureStart } = getState()
    const now = nowIn(getState())
    if (!now) return
    const next = tidy(fn(now), now, gestureStart ?? now)
    if (next !== now) setState({ moving: next })
  },

  dropGesture: () => {
    const { plan, gestureStart } = getState()
    setState({ plan: gestureStart ?? plan, gestureStart: null, moving: null })
  },

  endGesture: () => {
    const { gestureStart, past } = getState()
    const plan = nowIn(getState())
    // A drag that ends where it began (or never moved anything) is no step.
    if (gestureStart && plan && !samePlan(gestureStart, plan)) {
      // A drag that closed walls round a space made a room of it, once it's let go; one that put a house wall on a retaining wall set its earth side.
      setState({ plan: settleWalls(gestureStart, plan), past: [...past, gestureStart].slice(-HISTORY), future: [], gestureStart: null, moving: null })
      reportFixes()
    } else setState({ gestureStart: null, moving: null, ...(gestureStart && plan ? { plan: gestureStart } : {}) })
  },

  undo: () => {
    const { past, future } = getState()
    const plan = nowIn(getState())
    if (!plan || past.length === 0) return
    const prev = past[past.length - 1]
    // The step can take away the level being drawn on (undoing "Add level above"): go to the nearest one left.
    const activeLevel = levelStillThere(prev, plan, getState().activeLevel)
    // The hint bar's line was about the step just undone ("it's a room now"): it goes with it.
    setState({ plan: prev, moving: null, past: past.slice(0, -1), future: [plan, ...future], activeLevel, notice: null, ...keepSelection(prev, { ...getState(), activeLevel }) })
  },

  redo: () => {
    const { past, future } = getState()
    const plan = nowIn(getState())
    if (!plan || future.length === 0) return
    const activeLevel = levelStillThere(future[0], plan, getState().activeLevel)
    setState({ plan: future[0], moving: null, past: [...past, plan], future: future.slice(1), activeLevel, notice: null, ...keepSelection(future[0], { ...getState(), activeLevel }) })
  },

  setTool: tool => {
    const { areaReturn } = getState()
    // Putting the Area tool down after the ground's Driveway button: it goes back to its own type.
    setState({ tool, notice: null, ...(tool !== 'area' && areaReturn ? { areaDefault: areaReturn, areaReturn: null } : {}) })
  },
  select: selection => setState({ selection, extra: [] }),
  selectMany: items => setState({ selection: items[0] ?? null, extra: items.slice(1) }),
  toggleSelect: s => {
    const { selection, extra } = getState()
    const all = selection ? [selection, ...extra] : []
    const next = all.some(x => x.id === s.id) ? all.filter(x => x.id !== s.id) : [...all, s]
    setState({ selection: next[0] ?? null, extra: next.slice(1) })
  },
  nudge: (key, fn) => {
    const { past } = getState()
    const plan = nowIn(getState())
    if (!plan) return
    const next = tidy(settleWalls(plan, fn(plan)), plan)
    if (next === plan) return
    const now = Date.now()
    const run = nudgeRun
    if (run && run.key === key && run.result === plan && past[past.length - 1] === run.base && now - run.at < NUDGE_RUN_MS) {
      // Still the same run of presses: it stays the one step already on the history.
      setState({ plan: next, moving: null, future: [] })
      nudgeRun = { ...run, result: next, at: now }
    } else {
      setState({ plan: next, moving: null, past: [...past, plan].slice(-HISTORY), future: [] })
      nudgeRun = { key, base: plan, result: next, at: now }
    }
    reportFixes()
  },
  setActiveLevel: activeLevel => setState({ activeLevel, selection: null, extra: [] }),
  setWallStyle: wallStyle => setState({ wallStyle }),
  setOpeningDefaults: (kind, d) => setState({ openingDefaults: { ...getState().openingDefaults, [kind]: d } }),
  setRoofDefaults: roofDefaults => setState({ roofDefaults }),
  setRoofMode: roofMode => setState({ roofMode, notice: null }),
  setStairDefaults: stairDefaults => setState({ stairDefaults }),
  setAreaDefault: areaDefault => setState({ areaDefault, areaReturn: null }),
  drawDriveways: () => {
    const { areaDefault, areaReturn } = getState()
    setState({ areaDefault: 'driveway', areaReturn: areaReturn ?? (areaDefault === 'driveway' ? null : areaDefault) })
  },
  endDriveway: () => {
    const { areaReturn } = getState()
    if (areaReturn) setState({ areaDefault: areaReturn, areaReturn: null })
  },
  setRoomTypeDefault: roomTypeDefault => setState({ roomTypeDefault }),
  setFurnitureDefaults: furnitureDefaults => setState({ furnitureDefaults }),
  notify: notice => setState({ notice }),
  requestFit: (fitTarget = 'house') => setState({ fitToken: getState().fitToken + 1, fitTarget }),
}))

// Saving lives in src/projects: each project's plan autosaves to that project (session.ts).

/** The plan as a drag under way has it so far, and the plan the rest of the time: for what follows a drag as it goes. */
export const useLivePlan = (): Plan | null => usePlan(nowIn)

/** The same, outside React. */
export const livePlanNow = (): Plan | null => nowIn(usePlan.getState())

export function parsePlanFile(text: string): Plan {
  const p = JSON.parse(text) as Plan
  if (!p || p.version !== 1 || !Array.isArray(p.walls) || !Array.isArray(p.levels) || !p.placement) {
    throw new Error('This file is not a Contour & Gable plan.')
  }
  return normalizePlan(p)
}
