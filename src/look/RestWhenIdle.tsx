// Lets the 3D view rest. Left alone it draws every frame, shadows and all, even while nothing
// moves, which keeps the graphics card (and a laptop's fan, and a phone's battery) busy for a
// still picture. This sits inside the canvas and stops the drawing once the camera has been still
// for a moment, and starts it again at the first sign of life: a touch, a key, the wheel, a change
// to the model, a walk-through, a presentation or a camera move asked for from outside.
//
// While it rests, anything that changes the scene through React still draws its own frame
// (react-three-fiber asks for one at every change), and a frame that moves the camera wakes the
// view up again.

import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { differs, mayRest } from './rest'
import { useCamera } from '../phone/cameraStore'
import { usePhotoView } from '../photoview/store'
import { usePresent } from '../present/store'
import { useSun } from '../sun/store'
import { useWalk } from '../walk/walkStore'

export function RestWhenIdle({ asleep = false }: { /** Not shown at all (the plan is): nothing is drawn and nothing wakes it. */ asleep?: boolean }) {
  const setFrameloop = useThree(s => s.setFrameloop)
  const invalidate = useThree(s => s.invalidate)
  const get = useThree(s => s.get)
  const stirred = useRef(0)
  const resting = useRef(false)
  const seen = useRef({ camera: new THREE.Matrix4(), lens: new THREE.Matrix4() })

  useEffect(() => {
    if (asleep) {
      resting.current = false
      setFrameloop('never')
      return
    }
    setFrameloop('always')
    invalidate()
    stirred.current = performance.now()
    const stir = () => {
      stirred.current = performance.now()
      if (!resting.current) return
      resting.current = false
      setFrameloop('always')
      invalidate()
    }
    const events = ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart', 'resize'] as const
    for (const e of events) window.addEventListener(e, stir, { passive: true, capture: true })
    // Moves asked for from outside React: the view buttons, a walk, a photo view, a presentation, the sun study.
    const subs = [useCamera.subscribe(stir), useWalk.subscribe(stir), usePhotoView.subscribe(stir), usePresent.subscribe(stir), useSun.subscribe(stir)]
    return () => {
      for (const e of events) window.removeEventListener(e, stir, { capture: true })
      for (const u of subs) u()
      // Left as it was found, for whatever the canvas shows next.
      resting.current = false
      setFrameloop('always')
    }
  }, [setFrameloop, invalidate, asleep])

  // (A camera moved later in this frame by a rig is seen in the next one; no priority is given,
  // as one above zero would hand the drawing itself to this hook.)
  useFrame(({ camera }) => {
    const now = performance.now()
    const s = seen.current
    const moved = differs(s.camera, camera.matrixWorld) || differs(s.lens, camera.projectionMatrix)
    if (moved) {
      s.camera.copy(camera.matrixWorld)
      s.lens.copy(camera.projectionMatrix)
    }
    const busy = useWalk.getState().active || usePresent.getState().on
    if (moved || busy) {
      stirred.current = now
      // A frame drawn while resting that moved the camera: something is under way, so awake again.
      if (resting.current) {
        resting.current = false
        setFrameloop('always')
      }
    } else if (!resting.current && mayRest(now, stirred.current) && get().frameloop === 'always') {
      resting.current = true
      setFrameloop('demand')
    }
  })

  return null
}
