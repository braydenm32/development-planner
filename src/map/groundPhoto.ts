// The aerial photo laid on the 3D ground (and, faded, under the PDF site plan), once the block is
// placed on the map. The imagery tiles over the survey's ground are drawn into one picture square
// to the survey grid, so the ground mesh can take it as a texture with plain x/y texture
// coordinates. The picture is kept for each project in this browser (IndexedDB), so opening the
// 3D view again doesn't ask NSW for the same tiles; a new placement makes a new picture. It is
// only ever made from the owner's own placement, which never goes in a share link, so a shared
// view has no photo to show.

import { createStore, del, get, set, type UseStore } from 'idb-keyval'
import { create } from 'zustand'
import { useOffline } from '../offline/state'
import { compose, type Affine } from '../site/align'
import type { Vec2 } from '../lib/geom'
import { gridToMga, mgaToGrid } from './fit'
import { fromMga, tileLonLat, tileXY, toMga } from './geo'
import type { MapPlace } from './model'
import { fetchBlob, imageryTile, MapServiceError } from './services'

/** The ground the picture covers, in the survey's local frame (metres from its origin). */
export interface PhotoBox {
  x0: number
  y0: number
  x1: number
  y1: number
}

export interface PhotoTile {
  url: string
  /** Tile pixels to picture pixels. */
  toCanvas: Affine
}

export interface PhotoPlan {
  /** Says which placement, ground and zoom the picture is for: a new one is a new picture. */
  key: string
  z: number
  width: number
  height: number
  box: PhotoBox
  tiles: PhotoTile[]
}

const TILE = 256
/** Enough tiles for a big block at a fine zoom, few enough to come quickly. */
const MAX_TILES = 36
/** The picture's longest side (px): well within any phone's texture limit. */
const MAX_PX = 2048
const ZOOMS = [20, 19, 18, 17]

/** Which tiles cover the box, at the finest zoom that needs no more than MAX_TILES, and where each goes in the picture. */
export function photoPlan(place: MapPlace, origin: Vec2, box: PhotoBox): PhotoPlan {
  const grid = (p: Vec2): Vec2 => [p[0] + origin[0], p[1] + origin[1]]
  const corners: Vec2[] = [
    [box.x0, box.y0],
    [box.x1, box.y0],
    [box.x1, box.y1],
    [box.x0, box.y1],
  ]
  const lonlat = corners.map(p => fromMga(gridToMga(place.fit, grid(p)), place.zone))
  let z = ZOOMS[ZOOMS.length - 1]
  let range = tileRange(lonlat, z)
  for (const zz of ZOOMS) {
    const r = tileRange(lonlat, zz)
    if ((r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1) <= MAX_TILES) {
      z = zz
      range = r
      break
    }
  }
  const toGrid = (x: number, y: number): Vec2 => mgaToGrid(place.fit, toMga(tileLonLat(x, y, z), place.zone))
  // Metres a tile pixel covers here, so the picture is about as sharp as the tiles.
  const a = toGrid(range.x0, range.y0)
  const b = toGrid(range.x0 + 1, range.y0)
  const mPerPx = Math.hypot(b[0] - a[0], b[1] - a[1]) / TILE
  const w = box.x1 - box.x0
  const h = box.y1 - box.y0
  const s = Math.min(1 / mPerPx, MAX_PX / Math.max(w, h, 1))
  const width = Math.max(1, Math.ceil(w * s))
  const height = Math.max(1, Math.ceil(h * s))
  // Survey grid to picture pixels: x east from the box's west side, y down from its north side.
  const gridToCanvas: Affine = [s, 0, 0, -s, -(origin[0] + box.x0) * s, (origin[1] + box.y1) * s]
  const tiles: PhotoTile[] = []
  for (let x = range.x0; x <= range.x1; x++)
    for (let y = range.y0; y <= range.y1; y++) {
      const o = toGrid(x, y)
      const r = toGrid(x + 1, y)
      const d = toGrid(x, y + 1)
      const toG: Affine = [(r[0] - o[0]) / TILE, (r[1] - o[1]) / TILE, (d[0] - o[0]) / TILE, (d[1] - o[1]) / TILE, o[0], o[1]]
      tiles.push({ url: imageryTile(z, x, y), toCanvas: compose(gridToCanvas, toG) })
    }
  const f = place.fit
  const key = [z, place.lot.id, ...f.from, ...f.at, f.rotation, box.x0, box.y0, box.x1, box.y1, width, height].map(v => (typeof v === 'number' ? Number(v.toFixed(3)) : v)).join('|')
  return { key, z, width, height, box, tiles }
}

function tileRange(lonlat: [number, number][], z: number) {
  const t = lonlat.map(p => tileXY(p, z))
  return {
    x0: Math.floor(Math.min(...t.map(p => p[0]))),
    x1: Math.floor(Math.max(...t.map(p => p[0]))),
    y0: Math.floor(Math.min(...t.map(p => p[1]))),
    y1: Math.floor(Math.max(...t.map(p => p[1]))),
  }
}

/** The survey ground's extent, from a terrain grid's corners. */
export const boxOfGrid = (g: { x0: number; y0: number; nx: number; ny: number; cell: number }): PhotoBox => ({
  x0: g.x0,
  y0: g.y0,
  x1: g.x0 + (g.nx - 1) * g.cell,
  y1: g.y0 + (g.ny - 1) * g.cell,
})

// ---- Drawing the picture ----

/** What composing needs from the browser; tests hand in their own. */
export interface PhotoPainter {
  /** A tile's picture; null for one the service hasn't got (a gap). Throws when it couldn't be had this time. */
  loadTile(url: string, signal?: AbortSignal): Promise<CanvasImageSource | null>
  canvas(width: number, height: number): { ctx: PaintContext; toBlob(): Promise<Blob> }
}

export type PaintContext = Pick<CanvasRenderingContext2D, 'setTransform' | 'drawImage' | 'fillRect'> & { fillStyle: CanvasRenderingContext2D['fillStyle']; globalAlpha: number }

function browserCanvas(width: number, height: number) {
  if (typeof OffscreenCanvas !== 'undefined') {
    const c = new OffscreenCanvas(width, height)
    const ctx = c.getContext('2d') as unknown as PaintContext
    return { ctx, toBlob: () => c.convertToBlob({ type: 'image/jpeg', quality: 0.85 }) }
  }
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  const ctx = c.getContext('2d') as unknown as PaintContext
  return { ctx, toBlob: () => new Promise<Blob>((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('No picture'))), 'image/jpeg', 0.85)) }
}

/**
 * Whether the service said it hasn't got a tile (the sea, or past its coverage: 404), rather
 * than failing this time (no answer, too busy, or the service down).
 */
const missingTile = (e: unknown) => e instanceof MapServiceError && (e.status === 404 || e.status === 410)

export const BROWSER_PAINTER: PhotoPainter = {
  async loadTile(url, signal) {
    let blob: Blob
    try {
      blob = await fetchBlob(url, signal)
    } catch (e) {
      // A tile the service hasn't got leaves a gap; any other failure is for this time only.
      if (missingTile(e)) return null
      throw e
    }
    try {
      return await createImageBitmap(blob)
    } catch {
      // Not a picture: a gap.
      return null
    }
  },
  canvas: browserCanvas,
}

export interface PaintedPhoto {
  blob: Blob
  /** Every tile the service has came: worth keeping. False when one failed this time. */
  whole: boolean
}

/** Draw the tiles into one picture (a JPEG); null when none of them came. */
export async function paintPhoto(plan: PhotoPlan, painter: PhotoPainter = BROWSER_PAINTER, signal?: AbortSignal): Promise<PaintedPhoto | null> {
  let whole = true
  const images = await Promise.all(
    plan.tiles.map(t =>
      painter.loadTile(t.url, signal).catch(e => {
        if ((e as Error)?.name === 'AbortError') throw e
        whole = false
        return null
      }),
    ),
  )
  if (signal?.aborted || !images.some(Boolean)) return null
  const { ctx, toBlob } = painter.canvas(plan.width, plan.height)
  ctx.fillStyle = '#c8c2b4'
  ctx.fillRect(0, 0, plan.width, plan.height)
  plan.tiles.forEach((t, i) => {
    const img = images[i]
    if (!img) return
    ctx.setTransform(...t.toCanvas)
    // A hair over a tile, so no seam shows between neighbours.
    ctx.drawImage(img, 0, 0, TILE + 0.6, TILE + 0.6)
  })
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  return { blob: await toBlob(), whole }
}

/** The picture faded towards white (for under the PDF's lines), as JPEG bytes. */
export async function fadedJpeg(blob: Blob, fade: number, painter: Pick<PhotoPainter, 'canvas'> = BROWSER_PAINTER): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const img = await createImageBitmap(blob)
  const { ctx, toBlob } = painter.canvas(img.width, img.height)
  ctx.drawImage(img, 0, 0)
  ctx.globalAlpha = fade
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, img.width, img.height)
  const out = await toBlob()
  return { bytes: new Uint8Array(await out.arrayBuffer()), width: img.width, height: img.height }
}

// ---- Kept for each project ----

interface Kept {
  key: string
  blob: Blob
}

let db: UseStore | null = null
const photoDb = () => (db ??= createStore('aerial-photos', 'photos'))
/** Tests use their own store. */
export function setPhotoDb(store: UseStore | null) {
  db = store
}

export async function keptPhoto(projectId: string, key: string): Promise<Blob | null> {
  try {
    const k = await get<Kept>(projectId, photoDb())
    return k && k.key === key ? k.blob : null
  } catch {
    return null
  }
}

export async function keepPhoto(projectId: string, key: string, blob: Blob): Promise<void> {
  try {
    await set(projectId, { key, blob } satisfies Kept, photoDb())
  } catch {
    // Private windows may have no IndexedDB: the photo is fetched again next time.
  }
}

export async function forgetPhoto(projectId: string): Promise<void> {
  try {
    await del(projectId, photoDb())
  } catch {
    // nothing kept
  }
}

// ---- The photo for the open project ----

export interface ShownPhoto {
  key: string
  box: PhotoBox
  blob: Blob
}

interface PhotoState {
  photo: ShownPhoto | null
  /** The key being fetched now. */
  loading: string | null
  /** The key that last failed (offline, or the service down), and when (ms): it isn't asked for again straight away. */
  failed: string | null
  failedAt: number
}

export const useGroundPhoto = create<PhotoState>(() => ({ photo: null, loading: null, failed: null, failedAt: 0 }))

/** A photo that failed is tried again after this long (ms), or as soon as the browser is back online. */
export const RETRY_MS = 60000

// Back online: what failed while offline is worth asking for again (src/map/aerialGround.ts asks).
useOffline.subscribe((s, prev) => {
  if (s.online && !prev.online) useGroundPhoto.setState({ failed: null })
})

let job: AbortController | null = null

/** Make sure the photo for this project, placement and ground is shown: from what's kept, else from the tiles. */
export async function ensureGroundPhoto(projectId: string, place: MapPlace, origin: Vec2, box: PhotoBox, painter: PhotoPainter = BROWSER_PAINTER): Promise<ShownPhoto | null> {
  const plan = photoPlan(place, origin, box)
  const s = useGroundPhoto.getState()
  if (s.photo?.key === plan.key) return s.photo
  if (s.loading === plan.key || (s.failed === plan.key && Date.now() - s.failedAt < RETRY_MS)) return null
  job?.abort()
  const ctrl = new AbortController()
  job = ctrl
  useGroundPhoto.setState({ loading: plan.key, failed: null })
  try {
    let blob = await keptPhoto(projectId, plan.key)
    if (!blob) {
      const made = await paintPhoto(plan, painter, ctrl.signal)
      blob = made?.blob ?? null
      // With a tile that failed this time it's shown, but not kept: the next visit asks again.
      if (made?.whole) void keepPhoto(projectId, plan.key, made.blob)
    }
    if (ctrl.signal.aborted) return null
    if (!blob) {
      useGroundPhoto.setState({ loading: null, failed: plan.key, failedAt: Date.now() })
      return null
    }
    const photo = { key: plan.key, box, blob }
    useGroundPhoto.setState({ photo, loading: null })
    return photo
  } catch {
    if (!ctrl.signal.aborted) useGroundPhoto.setState({ loading: null, failed: plan.key, failedAt: Date.now() })
    return null
  } finally {
    if (job === ctrl) job = null
  }
}

/** Another project opened, or the block came off the map: nothing to show. */
export function clearGroundPhoto() {
  job?.abort()
  job = null
  useGroundPhoto.setState({ photo: null, loading: null, failed: null, failedAt: 0 })
}
