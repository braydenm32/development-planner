// Pools and tanks from Earthworks (TI-17, FL-14): listed with their own dig, picked from the list,
// and added from there with the Furniture tool started on one.

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { Heightfield } from '../../lib/terrain'
import { newFurniture } from '../../plan/furniture'
import { emptyPlan, type Plan } from '../../plan/model'
import { usePlan } from '../../plan/store'
import { earthFrom, earthInputs } from '../../plan/useEarthworks'
import { navigate } from '../../nav/router'
import { pieceVolumes, sitsText, startGroundPiece } from '../groundPieceList'
import { PoolsAndTanks } from '../PoolsAndTanks'

vi.mock('../../nav/router', async importOriginal => ({ ...(await importOriginal<typeof import('../../nav/router')>()), navigate: vi.fn() }))

// A flat 40 × 40 m block at RL 80, as the pool tests use.
const flat = new Heightfield(0, 0, 0.25, 161, 161, new Float32Array(161 * 161).fill(80))
const boundary: [number, number][] = [
  [0, 0],
  [40, 0],
  [40, 40],
  [0, 40],
]
const survey = { origin: [1000, 2000] as [number, number], boundary }

function withPool(): Plan {
  const plan = emptyPlan({ e: 1005, n: 2022, rotation: 0, ffl: 80.3 })
  const pool = newFurniture('pool', plan.levels[0].id, [5, -6])!
  return { ...plan, furniture: [pool] }
}

describe('Pools and tanks in Earthworks', () => {
  it('lists each one with how it sits and its own dig', () => {
    const plan = withPool()
    const earth = earthFrom(flat, boundary, earthInputs(plan, survey as never))
    const own = pieceVolumes(earth, plan.furniture[0])!
    expect(own.cut).toBeCloseTo(7.6 * 4.1 * 1.7, 1)
    expect(sitsText(plan, plan.furniture[0])).toBe('in the ground')
    const html = renderToStaticMarkup(<PoolsAndTanks plan={plan} earth={earth} />)
    expect(html).toContain('Swimming pool (7 × 3.5 m)')
    expect(html).toContain(`in the ground: ${own.cut.toFixed(1)} m³ dug, ${own.fill.toFixed(1)} m³ filled`)
    expect(html).toContain('Add a pool')
    expect(html).toContain('Add a water tank')
  })

  it('says there are none yet, and still offers to add one', () => {
    const html = renderToStaticMarkup(<PoolsAndTanks plan={emptyPlan({ e: 0, n: 0, rotation: 0, ffl: 0 })} earth={null} />)
    expect(html).toContain('None yet.')
    expect(html).toContain('Add a pool')
  })

  it('starts the Furniture tool on a pool or a tank', () => {
    usePlan.setState({ plan: withPool() })
    startGroundPiece('tank')
    expect(navigate).toHaveBeenCalledWith({ kind: 'app', area: 'design', tab: 'furniture', view: 'plan' })
    expect(usePlan.getState().tool).toBe('furniture')
    expect(usePlan.getState().furnitureDefaults.kind).toBe('tank')
    startGroundPiece('pool')
    expect(usePlan.getState().furnitureDefaults.kind).toBe('pool')
  })
})
