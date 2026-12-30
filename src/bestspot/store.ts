// Best spot on the block: the search running now (with its progress), the last one's top three
// and heat map, which of the three is shown on the plan, and whether the plan shows the heat map.
// The heat map's switch is how you're looking, so it's remembered in this browser like the
// plan's other switches; the results are for the house as drawn, so a change to it puts them out
// of date (moving or turning the house doesn't: that's what they're about, and that holds for what
// a move takes with it or leaves on the block too, src/plan/moveHouse.ts).

import { create } from 'zustand'
import type { CheckTree } from '../checks/types'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { segmentDistance, type Vec2 } from '../lib/geom'
import { areaKind, toSite, type Plan } from '../plan/model'
import { addOptions, dropOptions } from '../options/store'
import { showToast } from '../safety/store'
import { useSpotDrawn } from './drawn'
import { spotPlan, spotSetup, type SpotScore } from './score'
import { moveHouse, type SiteFrame } from '../plan/moveHouse'
import { moveHouseTo } from '../components/houseMove'
import { findBestSpots, type SearchResult } from './search'
import { spotAway } from './away'
import { useMap } from '../map/store'
import { mapNorthNow } from '../sun/mapNorth'
import { locationOf } from '../sun/location'

const PREF = 'plan-best-spot-heat-v1'

function readPref(): boolean {
  try {
    return localStorage.getItem(PREF) === 'on'
  } catch {
    return false
  }
}

interface BestSpotState {
  running: boolean
  /** 0 to 1 while running. */
  progress: number
  result: SearchResult | null
  /** What the result was worked out for (spotKey). */
  key: SpotKey | null
  /** Which of the top three is drawn on the plan, if any. */
  preview: number | null
  /** The plan tints the block by how good each spot is. */
  heat: boolean
}

export const useBestSpot = create<BestSpotState>(() => ({ running: false, progress: 0, result: null, key: null, preview: null, heat: readPref() }))

const set = useBestSpot.setState

// The plan fetches its best-spot layer once there is a result to draw (./drawn.ts).
useBestSpot.subscribe(s => {
  const any = !!s.result
  if (useSpotDrawn.getState().any !== any) useSpotDrawn.setState({ any })
})

/** True north as the sun takes it: from the map fit while the block is placed (src/sun/location.ts). */
const spotNorth = (plan: Plan) => locationOf(plan).trueNorth ?? 0

/** What the planning maps say about the block, for the checks. */
export const planningNow = () => useMap.getState().place?.planning ?? null

/** What a search was worked out for (spotKey). */
export interface SpotKey {
  /** The plan as text, less what a move of the house rewrites. */
  text: string
  /**
   * Each outdoor area's place, two ways: in the house's frame with its top over the floor, as it is
   * when it goes with the house, and on the block, as it is when a move leaves it there. A move
   * rewrites these to a fraction of a millimetre, so they're compared to the millimetre.
   */
  areas: { house: number[]; block: number[] }[]
  /** Each driveway's corners the same two ways, and where the house was: a move leaves each corner somewhere between the two. */
  drives: { house: Vec2[]; block: Vec2[] }[]
  at: Pick<Plan['placement'], 'e' | 'n' | 'rotation'>
}

/**
 * Everything about the plan a search depends on, less where the house sits and its floor level
 * (what it finds), and less what moving the house rewrites: the landscaping, which the search
 * doesn't read, and how far the driveways have stretched. With true north, so placing or re-fitting the
 * block on the map puts it out of date.
 */
export function spotKey(plan: Plan, survey: Pick<Survey, 'boundary'>): SpotKey {
  const north = spotNorth(plan)
  if (lastKey && lastKey.plan === plan && lastKey.boundary === survey.boundary && lastKey.north === north) return lastKey.key
  const { placement: pl, name: _name, notes: _notes, sketch: _sketch, sketchNames: _sn, finishes: _f, sections: _s, da: _da, basix: _b, landscape: _land, areas: all, ...rest } = plan
  const outdoor = all.filter(a => areaKind(a) !== 'driveway')
  const areas = outdoor.map(a => ({
    house: [...a.pts.flat(), ...(a.rl === undefined ? [] : [a.rl - pl.ffl])],
    block: [...a.pts.flatMap(p => toSite(p, pl, [0, 0])), ...(a.rl === undefined ? [] : [a.rl])],
  }))
  const shapes = outdoor.map(({ pts, rl, ...a }) => ({ ...a, n: pts.length, rl: rl !== undefined }))
  const driven = all.filter(a => areaKind(a) === 'driveway')
  const drives = driven.map(a => ({ house: a.pts, block: a.pts.map(p => toSite(p, pl, [0, 0])) }))
  const driveShapes = driven.map(({ pts, ...a }) => ({ ...a, n: pts.length }))
  const key = { text: JSON.stringify([rest, shapes, driveShapes, survey.boundary, north]), areas, drives, at: { e: pl.e, n: pl.n, rotation: pl.rotation } }
  lastKey = { plan, boundary: survey.boundary, north, key }
  return key
}
// The panel, the plan and its key all ask for the same plan's key as it draws.
let lastKey: { plan: Plan; boundary: Vec2[]; north: number; key: SpotKey } | null = null

/** A move rewrites an area's corners to 0.1 mm and its top to the millimetre: closer than this (m) is the same. */
const SAME = 0.002
const near = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < SAME)

/** A driveway's corner this near where a move could have left it (m) is where a move left it: two moves in a row, turned between, don't land dead on. */
const DRIVE_SAME = 0.3

/** Whether a driveway is as a move of the house from `a` to `b` could have left it: each corner on its way from where it was on the block to where the house took it. */
const driveFollowed = (a: SpotKey, b: SpotKey, i: number) => {
  const was = a.drives[i]
  const now = b.drives[i]
  const tol = a.at.e === b.at.e && a.at.n === b.at.n && a.at.rotation === b.at.rotation ? SAME : DRIVE_SAME
  const to = { ...b.at, ffl: 0 }
  return was.block.length === now.block.length && was.block.every((p, k) => segmentDistance(now.block[k], p, toSite(was.house[k], to, [0, 0])) < tol)
}

/** Two keys are for the same search: the same plan, each area where it was, with the house or on the block, and each driveway as a move leaves it. */
export const sameSpotKey = (a: SpotKey, b: SpotKey) =>
  a.text === b.text &&
  a.areas.length === b.areas.length &&
  a.areas.every((x, i) => near(x.house, b.areas[i].house) || near(x.block, b.areas[i].block)) &&
  a.drives.length === b.drives.length &&
  a.drives.every((_, i) => driveFollowed(a, b, i))

/** The result, when it is for the house as drawn now. */
export const freshResult = (s: Pick<BestSpotState, 'result' | 'key'>, plan: Plan, survey: Pick<Survey, 'boundary'>) => (s.result && s.key && sameSpotKey(s.key, spotKey(plan, survey)) ? s.result : null)

export function setHeat(on: boolean) {
  try {
    localStorage.setItem(PREF, on ? 'on' : 'off')
  } catch {
    // Not kept; it still works for this visit.
  }
  set({ heat: on })
}

export const setPreview = (i: number | null) => set({ preview: i })

let run = 0

export interface SearchInput {
  plan: Plan
  survey: Survey
  terrain: Terrain
  trees?: CheckTree[]
  dem?: boolean
}

/** Search the block for the house as drawn. Resolves when it is done or stopped; a new search stops the old one. */
export async function startSearch({ plan, survey, terrain, trees = [], dem = false }: SearchInput): Promise<SearchResult | null> {
  const me = ++run
  const setup = spotSetup({ plan, survey, natural: terrain.grid, terrain, trees, dem, north: spotNorth(plan), planning: planningNow(), mapNorth: mapNorthNow() })
  if (!setup) {
    set({ running: false, progress: 0 })
    return null
  }
  set({ running: true, progress: 0, preview: null })
  try {
    const result = await findBestSpots(setup, { onProgress: p => me === run && set({ progress: p }), cancelled: () => me !== run, away: spotAway })
    if (me !== run || !result) return null
    set({ running: false, progress: 1, result, key: spotKey(plan, survey) })
    return result
  } catch (e) {
    if (me === run) {
      set({ running: false, progress: 0 })
      showToast({ text: (e as Error)?.message || 'The search didn’t work.', error: true })
    }
    return null
  }
}

/** Stop the search running now; the last finished one's results stay. */
export function cancelSearch() {
  run++
  set({ running: false, progress: 0 })
}

/** What the three are called as options. */
export const spotName = (i: number) => `Best spot ${i + 1}`

/**
 * Save spots as design versions (Design › Versions), each the plan with the house there, without
 * opening any. Undo (on the toast, or the returned function) takes them out again.
 */
export async function saveSpots(plan: Plan, spots: { spot: SpotScore; index: number }[], site?: SiteFrame): Promise<{ ids: string[]; undo: () => Promise<void> }> {
  // With what belongs with the house, as Move the house here takes it.
  const at = (spot: SpotScore) => (site ? moveHouse(plan, spotPlan(plan, spot).placement, site).plan : spotPlan(plan, spot))
  const ids = await addOptions(spots.map(({ spot, index }) => ({ name: spotName(index), plan: at(spot) })))
  const undo = () => dropOptions(ids)
  const left = spots.length - ids.length
  showToast({
    text: !ids.length
      ? 'There’s no room for another version: a project holds 8. Delete one in Design › Versions first.'
      : `Saved ${ids.length === 1 ? 'as a version' : `${ids.length} versions`}${left ? ` (${left} didn’t fit: a project holds 8)` : ''}. Compare them in Design › Versions.`,
    undo: ids.length ? () => void undo() : undefined,
  })
  return { ids, undo }
}

/** Move the house to a spot, its floor and what belongs with it too (the driveway stretches to it): one undoable step. */
export function moveToSpot(spot: SpotScore, site: SiteFrame) {
  moveHouseTo(p => spotPlan(p, spot).placement, site)
  set({ preview: null })
}
