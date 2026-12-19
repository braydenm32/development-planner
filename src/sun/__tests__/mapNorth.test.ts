// True north from the map fit: once the block is on the map, the sun turns with the fit instead of
// taking the survey's grid north as true. A made-up placement.

import { afterEach, describe, expect, it } from 'vitest'
import { gridToMga } from '../../map/fit'
import { northOfPlace } from '../../map/north'
import type { MapPlace } from '../../map/model'
import { useMap } from '../../map/store'
import { gridBearing, locationOf, mgaConvergence } from '../location'
import { mapNorthNow, mapNorthText } from '../mapNorth'
import { shadowNotes } from '../sheet'
import type { ShadowDiagram } from '../facts'

const place = (rotation: number): MapPlace => ({
  version: 1,
  zone: 56,
  fit: { from: [5000, 8000], at: [305000, 6188000], rotation },
  rms: 0.1,
  worst: 0.2,
  areaRatio: 1,
  onGrid: false,
  adjusted: false,
  lot: { id: '12//DP1000001', label: 'Lot 12 DP1000001', ring: [[150.87, -34.4], [150.8703, -34.4], [150.8703, -34.4003]] },
  aerial: true,
  opacity: 0.8,
  include: false,
  planning: null,
  placedAt: '2026-11-09T05:00:00Z',
})

afterEach(() => useMap.setState({ place: null }))

describe('north from the map fit', () => {
  const conv = mgaConvergence(-34.40015, 150.87015)

  it('is the MGA grid turn for a survey already on MGA, as the Site › Sun switch gives', () => {
    expect(northOfPlace(place(0)).trueNorth).toBeCloseTo(-conv, 2)
  })

  it('turns with the fit: a survey turned onto MGA has true north turned with it', () => {
    const n = northOfPlace(place(10)).trueNorth
    expect(n).toBeCloseTo(10 - conv, 2)
    // The survey's direction at bearing n is MGA grid north turned by the convergence, i.e. true north.
    const d = [Math.sin((n * Math.PI) / 180), Math.cos((n * Math.PI) / 180)]
    const a = gridToMga(place(10).fit, [5000, 8000])
    const b = gridToMga(place(10).fit, [5000 + d[0], 8000 + d[1]])
    const mgaBearing = (Math.atan2(b[0] - a[0], b[1] - a[1]) * 180) / Math.PI
    expect(mgaBearing).toBeCloseTo(-conv, 2)
  })

  it('is what the sun uses while the block is on the map, and only then', () => {
    const plan = { location: { lat: -33.87, lon: 151.21, place: 'Sydney' } }
    expect(locationOf(plan).trueNorth).toBeUndefined()
    useMap.setState({ place: place(10) })
    const l = locationOf(plan)
    expect(l.northFromMap).toBe(true)
    expect(l.trueNorth).toBe(mapNorthNow()!.trueNorth)
    // Kept the same while nothing changes.
    expect(locationOf(plan)).toBe(l)
    // The sun due north stands at that bearing on the survey's grid.
    expect(gridBearing(0, l)).toBeCloseTo(10 - conv, 2)
    useMap.setState({ place: null })
    expect(locationOf(plan).northFromMap).toBeUndefined()
    expect(locationOf(plan).trueNorth).toBeUndefined()
  })

  it('takes the lot’s own place for the sun, whatever its council, with a nudge changing nothing (SITE-4)', () => {
    const plan = { location: { lat: -33.87, lon: 151.21, place: 'Sydney' } }
    useMap.setState({ place: place(10) })
    const l = locationOf(plan)
    expect(l.placeFromMap).toBe(true)
    expect(l.place).toBeUndefined()
    expect(l.lat).toBeCloseTo(-34.4, 3)
    expect(l.lon).toBeCloseTo(150.87, 3)
    // Turned a little by hand: the lot's middle is where it was, so the place is too.
    useMap.setState({ place: { ...place(10.2), adjusted: true } })
    expect(locationOf(plan).lat).toBe(l.lat)
    useMap.setState({ place: null })
    expect(locationOf(plan)).toMatchObject({ place: 'Sydney', lat: -33.87 })
  })

  it('says so in one line, in Site › Sun and on the shadow diagram', () => {
    expect(mapNorthText(8.84)).toBe('True north comes from the block’s place on the map (Site › Map): it’s 8.8° clockwise of the survey’s north.')
    expect(mapNorthText(-1.16)).toMatch(/1\.2° anticlockwise/)
    useMap.setState({ place: place(10) })
    const d = { location: locationOf(null), date: { year: 2026, month: 6, day: 21 }, shadows: [] } as ShadowDiagram
    expect(shadowNotes(d)[1]).toMatch(/^True north comes from the block’s place on the map/)
  })
})
