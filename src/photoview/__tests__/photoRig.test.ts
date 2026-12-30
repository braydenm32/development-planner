// Leaving the 3D view while looking from a photo: the photo view hands the camera back, and the
// "3D picture" download no longer thinks the 3D view is open, so it says so instead of saving a
// picture of a hidden (or closed) view. And the guide lines and pick dots free their graphics
// memory when they go. Mounted on its own in a react-three-fiber root with no canvas, as the model
// download does (src/export/model3d.ts).

import '../../lib/threeConsole'
import { readFileSync } from 'node:fs'
import { advance, createRoot, extend } from '@react-three/fiber'
import { createElement as h } from 'react'
import * as THREE from 'three'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { SnapshotGrab } from '../../export/SnapshotGrab'
import { has3dView } from '../../export/snapshot'
import { parseDxf } from '../../lib/dxf'
import { DEFAULT_VIEW } from '../../lib/storage'
import { analyzeLayers, buildSurvey, guessRoles } from '../../lib/survey'
import { buildTerrain } from '../../lib/terrain'
import { buildSiteSolid } from '../../lib/terrainMesh'
import { useSiteStore } from '../../site/store'
import type { PhotoView } from '../model'
import { PhotoRig } from '../PhotoRig'
import { usePhotoView } from '../store'

const doc = parseDxf(readFileSync(new URL('../../../samples/sample-block.dxf', import.meta.url), 'utf8'))
const survey = buildSurvey(doc, guessRoles(analyzeLayers(doc)))
const terrain = buildTerrain(survey)
const refZ = Math.floor(terrain.stats.minRL) - 1

const photo: PhotoView = {
  id: 'photo1',
  name: 'Made-up photo',
  width: 4000,
  height: 3000,
  at: [survey.origin[0] + 2, survey.origin[1] + 2],
  eyeHeight: 1.6,
  level: null,
  lens: 'phone',
  taken: null,
  offset: null,
  guessed: false,
  include: false,
  heading: 45,
  tilt: 0,
  roll: 0,
  fov: 65,
}

/** A canvas and a renderer that draw nothing: the root only builds the scene. */
const canvas = Object.assign(new EventTarget(), { style: { opacity: '' }, width: 800, height: 600, toDataURL: () => 'data:image/png;base64,' })
const noRenderer = () =>
  ({ domElement: canvas, render() {}, setSize() {}, setPixelRatio() {}, dispose() {}, shadowMap: {} }) as unknown as THREE.WebGLRenderer

const tick = () => new Promise(r => setTimeout(r, 0))

beforeAll(() => {
  extend(THREE as unknown as Parameters<typeof extend>[0])
  // The photo view's keys listen on the window.
  vi.stubGlobal('window', new EventTarget())
})
afterAll(() => vi.unstubAllGlobals())

/** The photo view, looking from the made-up photo, in a root of its own beside SnapshotGrab. */
async function mount() {
  useSiteStore.setState(s => ({ data: { ...s.data, photos: [photo] } }))
  usePhotoView.getState().set({ id: photo.id, active: true, lines: false, picking: null, rect: { left: 0, top: 0, width: 800, height: 600 } })
  const root = createRoot({} as HTMLCanvasElement)
  await root.configure({ gl: noRenderer(), size: { width: 800, height: 600, top: 0, left: 0 }, dpr: 1, frameloop: 'never' })
  const solid = buildSiteSolid(terrain.grid, survey.boundary, refZ)
  const store = root.render(
    h(
      'group',
      null,
      h(SnapshotGrab),
      h(PhotoRig, { survey, terrain, solid, view: DEFAULT_VIEW, plan: null, ground: terrain.grid, cutFill: false, refZ }),
    ),
  )
  await tick()
  return { root, scene: store.getState().scene }
}

describe('leaving the 3D view while looking from a photo', () => {
  it('leaves no 3D picture to take', async () => {
    const { root } = await mount()
    // A frame puts the camera at the photo's spot: the photo view owns it.
    advance(performance.now())
    expect(canvas.style.opacity).toBe('1')
    expect(has3dView()).toBe(true)
    // Leaving the photo view but not 3D: the Picture button reads the 3D view as it is.
    usePhotoView.getState().set({ active: false })
    advance(performance.now())
    expect(canvas.style.opacity).toBe('')
    expect(has3dView()).toBe(true)
    usePhotoView.getState().set({ active: true })
    advance(performance.now())

    // Leaving 3D takes the canvas's parts away in one go.
    root.unmount()
    await tick()
    expect(has3dView()).toBe(false)
  })
})

describe('the photo view’s guide lines and pick dots', () => {
  /** The geometry drawn by the lines and points under the photo view's aids, each with whether it was let go of. */
  const drawn = (scene: THREE.Object3D) => {
    const out: { kind: string; freed: () => boolean }[] = []
    scene.getObjectByName('photo view aids')!.traverse(o => {
      const g = (o as THREE.Mesh).geometry
      if (!g) return
      let freed = false
      g.addEventListener('dispose', () => (freed = true))
      out.push({ kind: o.type, freed: () => freed })
    })
    return out
  }

  it('let go of their graphics memory when they go', async () => {
    const { root, scene } = await mount()
    usePhotoView.getState().set({ lines: true, picking: { pairs: [], photo: [0.5, 0.5], extra: 'fov', problem: null } })
    await tick()
    const shown = drawn(scene)
    expect(shown.map(d => d.kind).sort()).toEqual(['LineSegments', 'LineSegments', 'Points', 'Points'])
    usePhotoView.getState().set({ lines: false, picking: null })
    await tick()
    expect(shown.map(d => d.freed())).toEqual([true, true, true, true])
    root.unmount()
    await tick()
  })

  it('leaves the sky to the view’s look, which clears it and puts it back (3d-07)', async () => {
    const { root, scene } = await mount()
    advance(0)
    const sky = new THREE.Texture()
    // As SceneLook does when the photo view ends, a frame before the camera is handed back.
    usePhotoView.getState().set({ active: false })
    scene.background = sky
    await tick()
    advance(16)
    expect(scene.background).toBe(sky)
    root.unmount()
    await tick()
  })
})
