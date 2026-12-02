// The 3D view's ground, its sides, the contour lines, the boundary line and the survey marks'
// stems free their graphics memory when they are built again (a new earthworks result, a new
// stretch) and when they go (panels-04). Mounted on its own in a react-three-fiber root with no
// canvas, as the photo view's test does, on the made-up sample block.

import '../../lib/threeConsole'
import { readFileSync } from 'node:fs'
import { createRoot, extend } from '@react-three/fiber'
import { createElement as h } from 'react'
import * as THREE from 'three'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { parseDxf } from '../../lib/dxf'
import { DEFAULT_VIEW, type ViewSettings } from '../../lib/storage'
import { analyzeLayers, buildSurvey, guessRoles } from '../../lib/survey'
import { buildTerrain } from '../../lib/terrain'
import { buildSiteSolid } from '../../lib/terrainMesh'
import { useWalk } from '../../walk/walkStore'
import { Site } from '../SiteView'

const doc = parseDxf(readFileSync(new URL('../../../samples/sample-block.dxf', import.meta.url), 'utf8'))
const survey = buildSurvey(doc, guessRoles(analyzeLayers(doc)))
const terrain = buildTerrain(survey)
const refZ = Math.floor(terrain.stats.minRL) - 1
const solid = buildSiteSolid(terrain.grid, survey.boundary, refZ)

/** A canvas and a renderer that draw nothing: the root only builds the scene. */
const canvas = Object.assign(new EventTarget(), { style: {}, width: 800, height: 600 })
const noRenderer = () =>
  ({ domElement: canvas, render() {}, setSize() {}, setPixelRatio() {}, dispose() {}, shadowMap: {} }) as unknown as THREE.WebGLRenderer

/** Lets the root render, and run the effects of what it rendered. */
const settle = async () => {
  await new Promise(r => setTimeout(r, 0))
  await new Promise(r => setTimeout(r, 0))
}

beforeAll(() => {
  extend(THREE as unknown as Parameters<typeof extend>[0])
  vi.stubGlobal('window', new EventTarget())
})
afterAll(() => vi.unstubAllGlobals())
afterEach(() => useWalk.setState({ active: false }))

/** Each line or mesh geometry in the scene with the name of what draws it, and whether it was let go of. */
function drawn(scene: THREE.Object3D, kinds: string[]) {
  const out: { kind: string; freed: () => boolean }[] = []
  scene.traverse(o => {
    const g = (o as THREE.Mesh).geometry
    const kind = o.name || o.type
    if (!g || !kinds.includes(kind)) return
    let freed = false
    g.addEventListener('dispose', () => (freed = true))
    out.push({ kind, freed: () => freed })
  })
  return out.sort((a, b) => a.kind.localeCompare(b.kind))
}

async function mount(view: ViewSettings) {
  const root = createRoot({} as HTMLCanvasElement)
  await root.configure({ gl: noRenderer(), size: { width: 800, height: 600, top: 0, left: 0 }, dpr: 1, frameloop: 'never' })
  const at = (z: number) => {
    const store = root.render(h(Site, { survey, terrain, solid, view, onHover: () => {}, compassRef: { current: null }, plan: null, ground: terrain.grid, cutFill: false, upBearing: 0, refZ: z }))
    return store.getState().scene
  }
  return { root, at }
}

describe('the 3D ground frees its graphics memory', () => {
  it('lets go of the old ground, sides, contour lines and boundary line when they are built again, and of the rest when it goes', async () => {
    // Walking: the contour numbers (drawn on a page canvas) stay off, the lines stay on.
    useWalk.setState({ active: true })
    const { root, at } = await mount({ ...DEFAULT_VIEW, showSolid: true, showContours: true })
    const scene = at(refZ)
    await settle()
    const kinds = ['ground surface', 'block sides', 'LineSegments', 'Line']
    const first = drawn(scene, kinds)
    expect(first.map(d => d.kind)).toEqual(['block sides', 'ground surface', 'Line', 'LineSegments', 'LineSegments'])
    expect(first.some(d => d.freed())).toBe(false)
    // A new datum builds every one again: the old ones are let go of.
    at(refZ - 1)
    await settle()
    expect(first.map(d => d.freed())).toEqual([true, true, true, true, true])
    const second = drawn(scene, kinds)
    expect(second.some(d => d.freed())).toBe(false)
    root.unmount()
    await settle()
    expect(second.map(d => d.freed())).toEqual([true, true, true, true, true])
  })

  it('lets go of the survey marks’ stems when they are drawn again', async () => {
    // Contours off, so no contour numbers: the only line segments left are the stems.
    const { root, at } = await mount({ ...DEFAULT_VIEW, showContours: false, showLevels: true, showReference: false, exaggeration: 1 })
    const scene = at(refZ)
    await settle()
    const first = drawn(scene, ['LineSegments'])
    expect(first).toHaveLength(1)
    at(refZ - 1)
    await settle()
    expect(first[0].freed()).toBe(true)
    root.unmount()
    await settle()
  })
})
