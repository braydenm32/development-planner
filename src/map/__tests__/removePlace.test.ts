// Taking the block off the map, with Undo: the Undo puts the lot back on the project it came off,
// never on one opened since, and the toast goes on the way to All projects. A made-up placement.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { leftProject, useSafety } from '../../safety/store'
import type { MapPlace } from '../model'
import { removePlace, useMap } from '../store'

let open = 'project-a'
vi.mock('../../projects/session', async importOriginal => ({
  ...(await importOriginal<typeof import('../../projects/session')>()),
  projectsNow: () => ({ currentId: open }),
}))

const place: MapPlace = {
  version: 1,
  zone: 56,
  fit: { from: [5000, 8000], at: [305000, 6188000], rotation: 12 },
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
}

afterEach(() => {
  open = 'project-a'
  useMap.setState({ place: null })
  useSafety.setState({ toast: null })
})

describe('Taken off the map', () => {
  it('Undo puts the lot back on the same project', () => {
    useMap.setState({ place })
    removePlace()
    useSafety.getState().toast!.undo!()
    expect(useMap.getState().place).toBe(place)
  })

  it('goes on the way to All projects', () => {
    useMap.setState({ place })
    removePlace()
    leftProject()
    // Before, it stayed on screen over the next project.
    expect(useSafety.getState().toast).toBeNull()
  })

  it('Undo leaves another project opened since as it is', () => {
    useMap.setState({ place })
    removePlace()
    const toast = useSafety.getState().toast!
    open = 'project-b'
    const theirs = { ...place, lot: { ...place.lot, id: '3//DP2000002', label: 'Lot 3 DP2000002' } }
    useMap.setState({ place: theirs })
    toast.undo!()
    // Before, project A's lot replaced project B's own.
    expect(useMap.getState().place).toBe(theirs)
    useMap.setState({ place: null })
    toast.undo!()
    expect(useMap.getState().place).toBeNull()
  })
})
