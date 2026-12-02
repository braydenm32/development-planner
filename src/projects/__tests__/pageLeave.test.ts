// Leaving the page (a reload, or closing the tab) runs nothing after the event: only a write that
// starts then reaches storage, and every save to a project waits behind the one being written.
// So the edits each part of the app still has waiting (the plan, its undo steps, the site
// features, the costs and the map) go in one write. Made-up block, house and placement only.

import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { planeSurvey } from '../../lib/__tests__/fixtures'
import { garageFloor } from '../../plan/__tests__/fixtures'
import type { MapPlace } from '../../map/model'
import type { Plan } from '../../plan/model'
import type { SiteData } from '../../site/store'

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

/** A page to leave: a window and a document that hear pagehide and visibilitychange, there before the app's modules load. */
async function page() {
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible', activeElement: null })
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', doc)
  vi.resetModules()
  const session = await import('../session')
  await import('../undoHistory')
  const { startSiteRecords } = await import('../../site/persist')
  const { startCostRecords } = await import('../../costs/persist')
  const { startMapRecords, useMap } = await import('../../map/store')
  const { useSiteStore } = await import('../../site/store')
  const { useCosts } = await import('../../costs/store')
  const { usePlan } = await import('../../plan/store')
  await session.ensureProjects()
  startSiteRecords()
  startCostRecords()
  startMapRecords()
  const { id } = await session.projectActions.create({ survey: { fileName: 'plane.dxf', dxfText: planeSurvey(), roles: {} }, plan: garageFloor() })
  for (let i = 0; i < 100 && !useSiteStore.getState().loaded; i++) await new Promise(r => setTimeout(r, 10))
  await new Promise(r => setTimeout(r, 50))
  await session.projectActions.flush()
  return { session, id, doc, useMap, useSiteStore, useCosts, usePlan }
}

/**
 * Leave the page: `leave` fires the event, then whatever runs straight away runs (no later task),
 * and the page is gone: a write not started by then never is. Returns how many writes started.
 */
async function leaveWith(leave: () => void): Promise<number> {
  const tx = vi.spyOn(IDBDatabase.prototype, 'transaction')
  leave()
  for (let i = 0; i < 20; i++) await Promise.resolve()
  const writes = tx.mock.calls.filter(c => c[1] === 'readwrite').length
  tx.mockImplementation(() => {
    throw new Error('The page has gone.')
  })
  // The writes that did start finish.
  await new Promise(r => setTimeout(r, 50))
  tx.mockRestore()
  return writes
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('leaving the page straight after an edit', () => {
  it('saves the site features and the costs waiting, and their undo steps, in one write', async () => {
    const app = await page()
    // A tree added and a rate typed, then a reload within the half second they wait.
    app.useSiteStore.getState().commit(d => ({ ...d, features: [...d.features, { id: 't1', type: 'tree', source: 'trace', geom: { kind: 'point', at: [1, 2] } }] }))
    app.useCosts.getState().commit(d => ({ ...d, margin: 0.3 }))
    const writes = await leaveWith(() => window.dispatchEvent(new Event('pagehide')))

    const saved = (await app.session.projectActions.read(app.id))!
    expect(writes).toBe(1)
    // Before, the undo steps were written alone and the site features and the costs never were.
    expect((saved.site as { data: SiteData }).data.features.map(f => f.id)).toEqual(['t1'])
    expect((saved.costs as { margin: number }).margin).toBe(0.3)
    const history = saved.history as { site: { past: unknown[] }; costs: { past: unknown[] } }
    expect(history.site.past).toHaveLength(1)
    expect(history.costs.past).toHaveLength(1)
  })

  it('saves the plan, the map and the rest together when the tab is hidden', async () => {
    const app = await page()
    app.usePlan.getState().commit((p: Plan) => ({ ...p, walls: p.walls.slice(1) }))
    app.useMap.setState({ place })
    app.useCosts.getState().commit(d => ({ ...d, margin: 0.25 }))
    const writes = await leaveWith(() => {
      app.doc.visibilityState = 'hidden'
      document.dispatchEvent(new Event('visibilitychange'))
    })

    const saved = (await app.session.projectActions.read(app.id))!
    expect(writes).toBe(1)
    expect((saved.plan as Plan).walls).toHaveLength(garageFloor().walls.length - 1)
    expect((saved.map as MapPlace).lot.id).toBe(place.lot.id)
    expect((saved.costs as { margin: number }).margin).toBe(0.25)
    expect((saved.history as { past: unknown[] }).past).toHaveLength(1)
  })
})
