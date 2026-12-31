// What Best spot shows: the panel's top three with each part in words, the plan's heat map and
// numbered spots, and the key's switch; nothing on the plan once the house is changed.

import '../../plancanvas/__tests__/asSvg'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import type { Survey } from '../../lib/survey'
import { Heightfield, type Terrain } from '../../lib/terrain'
import { normalizePlan, type Plan, type Wall } from '../../plan/model'
import { BestSpotKey, BestSpotLayer } from '../BestSpotPlan'
import { BestSpot } from '../BestSpotSection'
import { spotSetup } from '../score'
import { findBestSpots } from '../search'
import { spotKey, useBestSpot } from '../store'

const L = 'level_ground'
const pts: Vec2[] = [
  [0, 0],
  [10, 0],
  [10, 8],
  [0, 8],
]
const plan: Plan = normalizePlan({
  version: 1,
  levels: [{ id: L, name: 'Ground floor', elevation: 0, height: 2.7 }],
  walls: pts.map((a, i): Wall => ({ id: `w${i}`, level: L, a, b: pts[(i + 1) % 4], thickness: 0.27, kind: 'external' })),
  openings: [],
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

describe('Best spot on screen', () => {
  it('lists the top three with their parts, and draws the heat map and the spots on the plan', async () => {
    const result = (await findBestSpots(spotSetup({ plan, survey, natural: grid })!, { step: 2 }))!
    // Rendered on the "server", the store's first state is what shows.
    Object.assign(useBestSpot.getInitialState(), { result, key: spotKey(plan, survey), heat: true, preview: 0, running: false })
    const panel = renderToStaticMarkup(<BestSpot plan={plan} survey={survey} terrain={terrain} hasHouse />)
    for (const n of ['Best spot 1', 'Best spot 2', 'Best spot 3', 'Cut and fill', 'Retaining walls', 'Living areas to the north', 'Backyard', 'Room to the boundaries', 'Save all 3 as versions', 'Move the house here'])
      expect(panel).toContain(n)
    const layer = renderToStaticMarkup(
      <svg>
        <BestSpotLayer plan={plan} survey={survey} toScreen={p => p} />
      </svg>,
    )
    expect(layer).toContain('best-spot-heat')
    expect(layer).toContain('best-spot-ghost')
    expect((layer.match(/best-spot-pin/g) ?? []).length).toBe(3)
    expect(renderToStaticMarkup(<BestSpotKey plan={plan} survey={survey} terrain={terrain} />)).toContain('Poorer to better')

    // A change to the house puts the results out of date: nothing on the plan, and the panel says so.
    const changed = { ...plan, rooms: [...plan.rooms, { id: 'r2', level: L, name: 'Bed', at: [2, 2] as Vec2 }] }
    expect(renderToStaticMarkup(<svg><BestSpotLayer plan={changed} survey={survey} toScreen={p => p} /></svg>)).not.toContain('best-spot-heat')
    expect(renderToStaticMarkup(<BestSpot plan={changed} survey={survey} terrain={terrain} hasHouse />)).toContain('The house has changed')
    // Moving the house doesn't.
    const moved = { ...plan, placement: { ...plan.placement, e: 1003 } }
    expect(renderToStaticMarkup(<svg><BestSpotLayer plan={moved} survey={survey} toScreen={p => p} /></svg>)).toContain('best-spot-heat')
  })
})
