// Best spot and Fit a builder's plan take true north as the sun does: from the map fit once the
// block is placed (src/sun/location.ts), and a search found before the map's north changed is out
// of date. Made-up box house on a made-up flat block; the search itself is stood in for.

import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import type { Survey } from '../../lib/survey'
import { Heightfield, type Terrain } from '../../lib/terrain'
import { normalizePlan, type Plan, type Wall } from '../../plan/model'
import { setMapNorth } from '../../sun/mapNorth'
import { findFitSpots } from '../../fitplan/spots'
import { BestSpot } from '../BestSpotSection'
import { northShare, scoreSpot, spotSetup, type SpotSetup } from '../score'
import { sameSpotKey, spotKey, startSearch, useBestSpot } from '../store'
import type { SearchResult } from '../search'

const seen: SpotSetup[] = []
vi.mock('../search', async importOriginal => ({
  ...(await importOriginal<typeof import('../search')>()),
  findBestSpots: async (setup: SpotSetup): Promise<SearchResult> => {
    seen.push(setup)
    return { top: [], here: null, heat: { step: 1, cells: [], min: 0, max: 0 }, tried: 0, fitted: 0, turns: 0, stopped: false }
  },
}))

const L = 'level_ground'
const pts: Vec2[] = [
  [0, 0],
  [10, 0],
  [10, 8],
  [0, 8],
]
/** A 10 m by 8 m box with a living room window in its north wall (at no turn). */
const plan: Plan = normalizePlan({
  version: 1,
  levels: [{ id: L, name: 'Ground floor', elevation: 0, height: 2.7 }],
  walls: pts.map((a, i): Wall => ({ id: `w${i}`, level: L, a, b: pts[(i + 1) % 4], thickness: 0.27, kind: 'external' })),
  openings: [{ id: 'win', wall: 'w2', kind: 'window', offset: 4, width: 2, height: 1.2, sill: 0.9, flipHinge: false, flipSwing: false }],
  rooms: [{ id: 'r', level: L, name: 'Living', at: [5, 4] }],
  areas: [],
  roofs: [],
  stairs: [],
  furniture: [],
  placement: { e: 1000, n: 1000, rotation: 0, ffl: 50 },
})
const survey = { origin: [1000, 1000], boundary: [[0, 0], [30, 0], [30, 30], [0, 30]], boundaryIsGuess: false, contours: [], levels: [], reference: [], warnings: [] } as unknown as Survey
const grid = new Heightfield(-2, -2, 0.5, 69, 69, new Float32Array(69 * 69).fill(50))
const terrain = { grid } as unknown as Terrain

afterEach(() => {
  setMapNorth(null)
  seen.length = 0
})

describe('true north for Best spot', () => {
  it('scores living areas to the north against the north it is given', () => {
    const asDrawn = spotSetup({ plan, survey, natural: grid })!
    const turned = spotSetup({ plan, survey, natural: grid, north: 45 })!
    expect(asDrawn.trueNorth).toBe(0)
    expect(turned.trueNorth).toBe(45)
    // The window faces the survey's north, 45° off true north: 1 before, about 0.75 now.
    expect(northShare(asDrawn, 0)).toBe(1)
    expect(northShare(turned, 0)).toBeCloseTo(0.7525, 3)
    const part = (s: SpotSetup) => {
      const r = scoreSpot(s, [15, 15], 0)
      return 'parts' in r ? r.parts.find(p => p.key === 'north')!.score : null
    }
    expect(part(asDrawn)).toBe(100)
    expect(part(turned)).toBeCloseTo(75.25, 1)
  })

  it('searches with the map’s north once the block is placed, for Best spot and for a builder’s plan', async () => {
    setMapNorth({ trueNorth: 45 })
    await startSearch({ plan, survey, terrain })
    await findFitSpots({ plan, survey, terrain })
    expect(seen.map(s => s.trueNorth)).toEqual([45, 45, 45])
    setMapNorth(null)
    await startSearch({ plan, survey, terrain })
    expect(seen[3].trueNorth).toBe(0)
  })

  it('puts a search out of date when the map’s north changes', () => {
    const before = spotKey(plan, survey)
    Object.assign(useBestSpot.getInitialState(), { result: { top: [], heat: { step: 1, cells: [], min: 0, max: 0 }, tried: 1, fitted: 0, turns: 1, stopped: false }, key: before, running: false })
    expect(renderToStaticMarkup(<BestSpot plan={plan} survey={survey} terrain={terrain} hasHouse />)).not.toContain('The house has changed')
    setMapNorth({ trueNorth: 45 })
    expect(sameSpotKey(spotKey(plan, survey), before)).toBe(false)
    expect(renderToStaticMarkup(<BestSpot plan={plan} survey={survey} terrain={terrain} hasHouse />)).toContain('The house has changed')
  })
})
