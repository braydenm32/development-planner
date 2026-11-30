// Inside the 3D canvas while presenting: moves the camera to each spot, turns it slowly round the
// house once it has rested there, and takes a sideways swipe (or drag) as next or back. Turning
// the view by hand is off meanwhile, so a swipe is never also a turn; pinch and wheel still zoom.

import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { lessMotion } from '../phone/camera'
import { useCamera } from '../phone/cameraStore'
import { useWalk } from '../walk/walkStore'
import { ORBIT_REST, ORBIT_SPEED, SPOTS, swipeStep } from './spots'
import { usePresent } from './store'

interface Orbit {
  enableRotate: boolean
  enablePan: boolean
  autoRotate: boolean
  autoRotateSpeed: number
  addEventListener(type: 'start', fn: () => void): void
  removeEventListener(type: 'start', fn: () => void): void
}

export function PresentRig() {
  const get = useThree(s => s.get)
  const ready = useThree(s => !!s.controls)
  const el = useThree(s => s.gl.domElement)
  const on = usePresent(s => s.on)
  const spot = usePresent(s => s.spot)
  const n = usePresent(s => s.n)
  const restUntil = useRef(0)
  const started = useRef(false)

  // Hands off while presenting; as it was after.
  useEffect(() => {
    const controls = get().controls as unknown as Orbit | null
    if (!on || !ready || !controls) return
    const before = { enableRotate: controls.enableRotate, enablePan: controls.enablePan, autoRotate: controls.autoRotate, autoRotateSpeed: controls.autoRotateSpeed }
    controls.enableRotate = false
    controls.enablePan = false
    controls.autoRotateSpeed = ORBIT_SPEED
    // A pinch or a wheel rests the orbit too.
    const rest = () => (restUntil.current = performance.now() + ORBIT_REST)
    controls.addEventListener('start', rest)
    return () => {
      controls.removeEventListener('start', rest)
      Object.assign(controls, before)
      started.current = false
    }
  }, [on, ready, get])

  // To the spot. The first move waits a moment, for the panels to go and the canvas to take the screen.
  useEffect(() => {
    if (!on) return
    const wait = started.current ? 0 : 250
    started.current = true
    restUntil.current = performance.now() + wait + 900 + ORBIT_REST
    const t = setTimeout(() => useCamera.getState().go(SPOTS[spot].preset), wait)
    return () => clearTimeout(t)
  }, [on, spot, n])

  // A sideways swipe, or a drag with the mouse.
  useEffect(() => {
    if (!on) return
    let down: { x: number; y: number; t: number; id: number } | null = null
    const start = (e: PointerEvent) => {
      if (e.isPrimary) down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }
    }
    const end = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return
      const by = swipeStep(e.clientX - down.x, e.clientY - down.y, performance.now() - down.t)
      down = null
      if (by) usePresent.getState().step(by)
    }
    // A second finger is a pinch, not a swipe.
    const second = (e: PointerEvent) => {
      if (!e.isPrimary) down = null
    }
    el.addEventListener('pointerdown', start)
    el.addEventListener('pointerdown', second)
    el.addEventListener('pointerup', end)
    return () => {
      el.removeEventListener('pointerdown', start)
      el.removeEventListener('pointerdown', second)
      el.removeEventListener('pointerup', end)
    }
  }, [on, el])

  useFrame(() => {
    const controls = get().controls as unknown as Orbit | null
    if (!on || !controls) return
    controls.autoRotate = SPOTS[spot].orbits && !lessMotion() && !useWalk.getState().active && performance.now() > restUntil.current
  })

  return null
}
