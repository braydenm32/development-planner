// nav-phone-07: with Reduce Motion on, a view picked from the 3D camera buttons cuts there at
// once and is remembered for next time, as it is at the end of a move; the view's own first
// framing is not.

import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fakePage, fakePages } from '../../__tests__/fakePage'
import { loadPose, type Frame } from '../camera'
import { CameraRig } from '../CameraRig'
import { useCamera } from '../cameraStore'

/** Just the parts of the scene the rig works on: the camera, the orbit controls, the canvas size. */
const scene = vi.hoisted(() => {
  const vec = (v: number[]) => ({ v, set: (...n: number[]) => void v.splice(0, 3, ...n), toArray: () => [...v] })
  const camera = { position: vec([0, 30, 30]), fov: 50, clearViewOffset() {}, setViewOffset() {}, updateProjectionMatrix() {} }
  const controls = { target: vec([0, 0, 0]), enableDamping: true, update: () => true, addEventListener() {}, removeEventListener() {} }
  const state = { camera, controls, size: { width: 800, height: 600 }, invalidate() {}, get: (): unknown => state }
  return state
})

vi.mock('@react-three/fiber', () => ({
  useThree: (pick: (s: typeof scene) => unknown) => pick(scene),
  useFrame: () => {},
}))

const frame: Frame = { target: [4, 2, -6], radius: 7, blockRadius: 25, street: 0 }

function memory() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }
}

describe('the 3D camera with Reduce Motion on', () => {
  fakePages()

  it('remembers a view picked from the buttons, and not its own first framing', async () => {
    const saved = memory()
    vi.stubGlobal('localStorage', saved)
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(prefers-reduced-motion: reduce)' }))
    vi.stubGlobal('document', { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' })
    vi.stubGlobal('addEventListener', () => {})
    vi.stubGlobal('removeEventListener', () => {})
    const page = fakePage()
    await page.render(<CameraRig frame={frame} storageKey="p1" upBearing={0} phone={false} hasPlan />)
    // Framed on the house, there at once, and not kept: a project's first view isn't a choice.
    expect(loadPose('p1', saved)).toBeNull()
    await act(() => useCamera.getState().go('above'))
    const kept = loadPose('p1', saved)
    expect(kept).not.toBeNull()
    // Where the camera was cut to.
    kept!.position.forEach((n, i) => expect(n).toBeCloseTo(scene.camera.position.v[i], 2))
    expect(useCamera.getState().active).toBe('above')
    await page.unmount()
  })
})
