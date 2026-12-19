// True north from the block's place on the map (Site › Map). Fitting the survey onto the lot
// gives its turn against the MGA grid, and the grid's own turn from true north is known there, so
// the sun can use real north instead of taking the survey's grid north as true. The placement is
// the owner's own and never in a share link (src/map/model.ts), so a shared view has none and
// falls back to the plan's own location and north.

import { create } from 'zustand'

export interface MapNorth {
  /** Bearing of true north in the survey's grid, degrees clockwise (as SiteLocation.trueNorth). */
  trueNorth: number
  /** The lot's own place (its middle), for the sun's latitude and longitude: any council, not just a town in the list. */
  lat?: number
  lon?: number
}

/** One value for everything the map gives the sun, so a kept result can tell when it changed. */
export const northKey = (n: MapNorth | null | undefined): string | null => (n ? `${n.trueNorth}|${n.lat ?? ''}|${n.lon ?? ''}` : null)

export const useMapNorth = create<{ north: MapNorth | null }>(() => ({ north: null }))

export const mapNorthNow = () => useMapNorth.getState().north

/** Set by the map placement (src/map/store.ts) as it changes. */
export function setMapNorth(north: MapNorth | null) {
  const now = useMapNorth.getState().north
  if (northKey(now) === northKey(north)) return
  useMapNorth.setState({ north })
}

/** One line on north when it comes from the map: which way true north is from the survey's. */
export function mapNorthText(trueNorth: number): string {
  const turn = Math.abs(trueNorth)
  const how = turn < 0.05 ? 'the same as the survey’s north' : `${turn.toFixed(1)}° ${trueNorth > 0 ? 'clockwise' : 'anticlockwise'} of the survey’s north`
  return `True north comes from the block’s place on the map (Site › Map): it’s ${how}.`
}
