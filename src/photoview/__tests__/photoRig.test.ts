// Leaving the 3D view while looking from a photo: the photo view hands the camera back, and the
// "3D picture" download no longer thinks the 3D view is open, so it says so instead of saving a
// picture of a hidden (or closed) view. Mounted on its own in a react-three-fiber root with no
// canvas, as the model download does (src/export/model3d.ts).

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

describe('leaving the 3D view while looking from a photo', () => {
  it('leaves no 3D picture to take', async () => {
    useSiteStore.setState(s => ({ data: { ...s.data, photos: [photo] } }))
    usePhotoView.getState().set({ id: photo.id, active: true, rect: { left: 0, top: 0, width: 800, height: 600 } })
    const root = createRoot({} as HTMLCanvasElement)
    await root.configure({ gl: noRenderer(), size: { width: 800, height: 600, top: 0, left: 0 }, dpr: 1, frameloop: 'never' })
    const solid = buildSiteSolid(terrain.grid, survey.boundary, refZ)
    root.render(
      h(
        'group',
        null,
        h(SnapshotGrab),
        h(PhotoRig, { survey, terrain, solid, view: DEFAULT_VIEW, plan: null, ground: terrain.grid, cutFill: false, refZ }),
      ),
    )
    await tick()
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
