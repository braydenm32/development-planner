// Best spot on the block: the search running now (with its progress), the last one's top three
// and heat map, which of the three is shown on the plan, and whether the plan shows the heat map.
// The heat map's switch is how you're looking, so it's remembered in this browser like the
// plan's other switches; the results are for the house as drawn, so a change to it puts them out
// of date (moving or turning the house doesn't: that's what they're about).

import { create } from 'zustand'
import type { CheckTree } from '../checks/types'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import type { Plan } from '../plan/model'
import { addOptions, dropOptions } from '../options/store'
import { showToast } from '../safety/store'
import { useSpotDrawn } from './drawn'
import { spotPlan, spotSetup, type SpotScore } from './score'
import { moveHouse, type SiteFrame } from '../plan/moveHouse'
import { moveHouseTo } from '../components/houseMove'
import { findBestSpots, type SearchResult } from './search'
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
  key: string
  /** Which of the top three is drawn on the plan, if any. */
  preview: number | null
  /** The plan tints the block by how good each spot is. */
  heat: boolean
}

export const useBestSpot = create<BestSpotState>(() => ({ running: false, progress: 0, result: null, key: '', preview: null, heat: readPref() }))

const set = useBestSpot.setState

// The plan fetches its best-spot layer once there is a result to draw (./drawn.ts).
useBestSpot.subscribe(s => {
  const any = !!s.result
  if (useSpotDrawn.getState().any !== any) useSpotDrawn.setState({ any })
})

/** True north as the sun takes it: from the map fit while the block is placed (src/sun/location.ts). */
export const spotNorth = (plan: Plan) => locationOf(plan).trueNorth ?? 0

/**
 * Everything about the plan a search depends on, less where the house sits and its floor level
 * (what it finds). With true north, so placing or re-fitting the block on the map puts it out of date.
 */
export function spotKey(plan: Plan, survey: Pick<Survey, 'boundary'>): string {
  const { placement: _placement, name: _name, notes: _notes, sketch: _sketch, sketchNames: _sn, finishes: _f, sections: _s, da: _da, basix: _b, ...rest } = plan
  return JSON.stringify([rest, survey.boundary, spotNorth(plan)])
}

/** The result, when it is for the house as drawn now. */
export const freshResult = (s: Pick<BestSpotState, 'result' | 'key'>, plan: Plan, survey: Pick<Survey, 'boundary'>) => (s.result && s.key === spotKey(plan, survey) ? s.result : null)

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
  const setup = spotSetup({ plan, survey, natural: terrain.grid, terrain, trees, dem, north: spotNorth(plan) })
  if (!setup) {
    set({ running: false, progress: 0 })
    return null
  }
  set({ running: true, progress: 0, preview: null })
  try {
    const result = await findBestSpots(setup, { onProgress: p => me === run && set({ progress: p }), cancelled: () => me !== run })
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
 * Save spots as design options (Design › Options), each the plan with the house there, without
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
      ? 'There’s no room for another option: a project holds 8. Delete one in Design › Options first.'
      : `Saved ${ids.length === 1 ? 'as an option' : `${ids.length} options`}${left ? ` (${left} didn’t fit: a project holds 8)` : ''}. Compare them in Design › Options.`,
    undo: ids.length ? () => void undo() : undefined,
  })
  return { ids, undo }
}

/** Move the house to a spot, its floor and what belongs with it too (the driveway stretches to it): one undoable step. */
export function moveToSpot(spot: SpotScore, site: SiteFrame) {
  moveHouseTo(p => spotPlan(p, spot).placement, site)
  set({ preview: null })
}
