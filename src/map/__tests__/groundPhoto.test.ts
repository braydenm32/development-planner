// The aerial photo for the 3D ground: which tiles, where each lands in the picture, and the
// picture kept for each project. Made-up placement; small fixture images, no network.

import 'fake-indexeddb/auto'
import { createStore } from 'idb-keyval'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyAffine } from '../../site/align'
import { gridToMga } from '../fit'
import { fromMga, tileXY } from '../geo'
import type { MapPlace } from '../model'
import { BROWSER_PAINTER, clearGroundPhoto, ensureGroundPhoto, keepPhoto, keptPhoto, paintPhoto, photoPlan, RETRY_MS, setPhotoDb, useGroundPhoto, type PaintContext, type PhotoPainter } from '../groundPhoto'
import { useOffline } from '../../offline/state'
import { removePlace, useMap } from '../store'
import { MapServiceError, setFetch } from '../services'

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
const origin: [number, number] = [5000, 8000]
const box = { x0: -2, y0: -3, x1: 28, y1: 42 }

/** A painter that records what it draws, with 1-pixel stand-ins for the tiles; `failing` ones fail this time (503). */
function fakePainter(missing = new Set<string>(), failing = new Set<string>()) {
  const drawn: { url: string; m: number[] }[] = []
  let m: number[] = [1, 0, 0, 1, 0, 0]
  const painter: PhotoPainter = {
    loadTile: async url => {
      if (failing.has(url)) throw new MapServiceError('The NSW map service answered with an error (503).', 503)
      return missing.has(url) ? null : ({ url } as unknown as CanvasImageSource)
    },
    canvas: (w, h) => {
      const ctx = {
        fillStyle: '',
        globalAlpha: 1,
        setTransform: (...a: number[]) => void (m = a),
        drawImage: (img: { url: string }) => void drawn.push({ url: img.url, m }),
        fillRect: () => {},
      } as unknown as PaintContext
      return { ctx, toBlob: async () => new Blob([`jpeg ${w}x${h}`], { type: 'image/jpeg' }) }
    },
  }
  return { painter, drawn }
}

describe('the photo for the ground', () => {
  const plan = photoPlan(place, origin, box)

  it('takes the finest zoom that needs few tiles, and a picture about as sharp as them', () => {
    expect(plan.tiles.length).toBeLessThanOrEqual(36)
    expect(plan.z).toBeGreaterThanOrEqual(19)
    const pxPerM = plan.width / (box.x1 - box.x0)
    // About 0.15 m a pixel at zoom 20, 0.3 at 19.
    expect(pxPerM).toBeGreaterThan(2.5)
    expect(Math.max(plan.width, plan.height)).toBeLessThanOrEqual(2048)
    expect(plan.height / plan.width).toBeCloseTo((box.y1 - box.y0) / (box.x1 - box.x0), 1)
  })

  it('lays each tile so a point on the ground lands where the picture has it', () => {
    const s = plan.width / (box.x1 - box.x0)
    for (const p of [
      [0, 0],
      [25, 5],
      [10, 40],
    ] as [number, number][]) {
      const ll = fromMga(gridToMga(place.fit, [p[0] + origin[0], p[1] + origin[1]]), place.zone)
      const [tx, ty] = tileXY(ll, plan.z)
      const tile = plan.tiles.find(t => t.url.endsWith(`/${plan.z}/${Math.floor(ty)}/${Math.floor(tx)}`))!
      expect(tile).toBeTruthy()
      const px = applyAffine(tile.toCanvas, [(tx % 1) * 256, (ty % 1) * 256])
      expect(px[0]).toBeCloseTo((p[0] - box.x0) * s, -0.3)
      expect(px[1]).toBeCloseTo((box.y1 - p[1]) * s, -0.3)
    }
  })

  it('is a new picture for a new placement', () => {
    expect(photoPlan({ ...place, fit: { ...place.fit, rotation: 13 } }, origin, box).key).not.toBe(plan.key)
    expect(photoPlan(place, origin, box).key).toBe(plan.key)
  })

  it('draws every tile that came, and leaves gaps for those that did not', async () => {
    const { painter, drawn } = fakePainter(new Set([plan.tiles[0].url]))
    const painted = await paintPhoto(plan, painter)
    expect(painted?.blob).toBeTruthy()
    // A tile the service hasn't got: the picture is still whole, worth keeping.
    expect(painted?.whole).toBe(true)
    expect(drawn.length).toBe(plan.tiles.length - 1)
    expect(drawn[0].m).toEqual(plan.tiles[1].toCanvas)
  })

  it('tells a tile that failed this time from one the service hasn’t got', async () => {
    const { painter, drawn } = fakePainter(new Set(), new Set([plan.tiles[1].url]))
    const painted = await paintPhoto(plan, painter)
    expect(painted?.blob).toBeTruthy()
    expect(painted?.whole).toBe(false)
    expect(drawn.length).toBe(plan.tiles.length - 1)
  })

  it('reads the service’s 404 as a gap, and no answer or an error as a failure', async () => {
    const answer = (status: number) => setFetch(() => Promise.resolve(new Response('x', { status })))
    try {
      answer(404)
      expect(await BROWSER_PAINTER.loadTile(plan.tiles[0].url)).toBeNull()
      answer(503)
      await expect(BROWSER_PAINTER.loadTile(plan.tiles[0].url)).rejects.toThrow(/503/)
      answer(429)
      await expect(BROWSER_PAINTER.loadTile(plan.tiles[0].url)).rejects.toThrow(/429/)
      setFetch(() => Promise.reject(new TypeError('offline')))
      await expect(BROWSER_PAINTER.loadTile(plan.tiles[0].url)).rejects.toThrow(/didn’t answer/)
    } finally {
      setFetch(null)
    }
  })

  it('makes nothing when no tile came (offline)', async () => {
    const { painter } = fakePainter(new Set(plan.tiles.map(t => t.url)))
    expect(await paintPhoto(plan, painter)).toBeNull()
  })
})

describe('kept for each project', () => {
  beforeEach(() => {
    setPhotoDb(createStore(`photos-${Math.random()}`, 'photos'))
    clearGroundPhoto()
  })
  afterEach(() => setPhotoDb(null))

  it('keeps one picture a project, for its placement', async () => {
    await keepPhoto('p1', 'k1', new Blob(['a']))
    expect(await (await keptPhoto('p1', 'k1'))!.text()).toBe('a')
    expect(await keptPhoto('p1', 'k2')).toBeNull()
    expect(await keptPhoto('p2', 'k1')).toBeNull()
  })

  it('fetches the tiles once, then shows the kept picture', async () => {
    const box2 = { ...box, x1: 20 }
    const first = fakePainter()
    const shown = await ensureGroundPhoto('p1', place, origin, box2, first.painter)
    expect(shown?.key).toBe(photoPlan(place, origin, box2).key)
    expect(first.drawn.length).toBeGreaterThan(0)
    // Wait for it to be kept, then open afresh: no tiles asked for.
    await new Promise(r => setTimeout(r, 20))
    clearGroundPhoto()
    const again = fakePainter()
    const kept = await ensureGroundPhoto('p1', place, origin, box2, again.painter)
    expect(again.drawn.length).toBe(0)
    expect(await kept!.blob.text()).toBe(await shown!.blob.text())
    expect(useGroundPhoto.getState().photo?.key).toBe(kept!.key)
  })

  it('shows a picture with a tile that failed this time, but doesn’t keep it: the next visit asks again', async () => {
    const box2 = { ...box, x1: 22 }
    const p = photoPlan(place, origin, box2)
    const first = fakePainter(new Set(), new Set([p.tiles[0].url]))
    expect(await ensureGroundPhoto('p1', place, origin, box2, first.painter)).not.toBeNull()
    expect(first.drawn.length).toBe(p.tiles.length - 1)
    await new Promise(r => setTimeout(r, 20))
    expect(await keptPhoto('p1', p.key)).toBeNull()
    clearGroundPhoto()
    // Before, the picture with its grey square was kept and no tile was asked for again.
    const again = fakePainter()
    await ensureGroundPhoto('p1', place, origin, box2, again.painter)
    expect(again.drawn.length).toBe(p.tiles.length)
    await new Promise(r => setTimeout(r, 20))
    expect(await keptPhoto('p1', p.key)).not.toBeNull()
  })
})

describe('a photo that failed', () => {
  const box3 = { ...box, x1: 24 }
  /** Offline: every tile fails. */
  const offline = () => fakePainter(new Set(photoPlan(place, origin, box3).tiles.map(t => t.url)))

  beforeEach(() => {
    setPhotoDb(createStore(`photos-${Math.random()}`, 'photos'))
    clearGroundPhoto()
  })
  afterEach(() => {
    setPhotoDb(null)
    vi.restoreAllMocks()
  })

  it('isn’t asked for again straight away, but is after a minute', async () => {
    expect(await ensureGroundPhoto('p1', place, origin, box3, offline().painter)).toBeNull()
    expect(useGroundPhoto.getState().failed).toBe(photoPlan(place, origin, box3).key)
    const online = fakePainter()
    expect(await ensureGroundPhoto('p1', place, origin, box3, online.painter)).toBeNull()
    expect(online.drawn).toHaveLength(0)
    // A minute on: asked for again (before, never until a reload).
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + RETRY_MS + 1)
    expect(await ensureGroundPhoto('p1', place, origin, box3, online.painter)).not.toBeNull()
    expect(online.drawn.length).toBeGreaterThan(0)
  })

  it('is asked for again as soon as the browser is back online', async () => {
    useOffline.setState({ online: false })
    expect(await ensureGroundPhoto('p1', place, origin, box3, offline().painter)).toBeNull()
    useOffline.setState({ online: true })
    const online = fakePainter()
    expect(await ensureGroundPhoto('p1', place, origin, box3, online.painter)).not.toBeNull()
    expect(online.drawn.length).toBeGreaterThan(0)
  })

  it('is forgotten when the block comes off the map', async () => {
    expect(await ensureGroundPhoto('p1', place, origin, box3, offline().painter)).toBeNull()
    useMap.setState({ place })
    removePlace()
    expect(useGroundPhoto.getState()).toMatchObject({ photo: null, failed: null })
  })
})
