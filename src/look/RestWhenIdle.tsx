// Lets the 3D view rest. Left alone it draws every frame, shadows and all, even while nothing
// moves, which keeps the graphics card (and a laptop's fan, and a phone's battery) busy for a
// still picture. This sits inside the canvas and stops the drawing once the camera has been still
// for a moment, and starts it again at the first sign of life on the view itself: a press, a
// touch or the wheel on it, a change to the model, a walk-through, a presentation or a camera
// move asked for from outside. A click or a key anywhere else (a panel, a field) leaves it resting.
//
// While it rests, anything that changes the scene through React still draws its own frame
// (react-three-fiber asks for one at every change), and a frame that moves the camera wakes the
// view up again. Coming back from asleep (the plan was showing) it draws one frame, not a burst.

import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { onContextRestored } from './contextRestored'
import { differs, mayRest, stirs } from './rest'
import { useCamera } from '../phone/cameraStore'
import { usePhotoView } from '../photoview/store'
import { usePresent } from '../present/store'
import { useSun } from '../sun/store'
import { useWalk } from '../walk/walkStore'

export function RestWhenIdle({ asleep = false }: { /** Not shown at all (the plan is): nothing is drawn and nothing wakes it. */ asleep?: boolean }) {
  const setFrameloop = useThree(s => s.setFrameloop)
  const invalidate = useThree(s => s.invalidate)
  const get = useThree(s => s.get)
  const canvas = useThree(s => s.gl.domElement)
  const stirred = useRef(0)
  /** Frames in a row with the camera still, since the last stir. */
  const still = useRef(0)
  const resting = useRef(false)
  const seen = useRef({ camera: new THREE.Matrix4(), lens: new THREE.Matrix4() })
  /** The next frame is the first since waking: where the camera is then is no move. */
  const baseline = useRef(true)

  useEffect(() => {
    if (asleep) {
      resting.current = false
      setFrameloop('never')
      return
    }
    // Waking, one frame shows the scene as it now is (the camera is already where it starts:
    // src/phone/CameraRig.tsx); a camera move then wakes it fully.
    resting.current = true
    baseline.current = true
    setFrameloop('demand')
    invalidate()
    stirred.current = performance.now()
    still.current = 0
    const stir = () => {
      stirred.current = performance.now()
      still.current = 0
      if (!resting.current) return
      resting.current = false
      setFrameloop('always')
      invalidate()
    }
    // The view and what sits over it (react-three-fiber's wrapper round the canvas).
    const view = canvas.parentElement?.parentElement ?? canvas
    const onEvent = (e: Event) => {
      if (stirs(e.type, e.target instanceof Node && view.contains(e.target), (e as PointerEvent).buttons ?? 0)) stir()
    }
    const events = ['pointerdown', 'pointermove', 'wheel', 'touchstart'] as const
    for (const e of events) window.addEventListener(e, onEvent, { passive: true, capture: true })
    // Moves asked for from outside React: the view buttons, a walk, a photo view, a presentation, the sun study.
    // (The camera store's note of which preset shows is no move: the rig sets it as the view wakes.)
    const subs = [
      useCamera.subscribe((s, was) => (s.command !== was.command || s.step !== was.step) && stir()),
      useWalk.subscribe(stir),
      usePhotoView.subscribe(stir),
      usePresent.subscribe(stir),
      useSun.subscribe(stir),
      // The graphics card gave the view back blank: draw it again, though nothing stirred.
      onContextRestored(canvas, () => invalidate()),
    ]
    return () => {
      for (const e of events) window.removeEventListener(e, onEvent, { capture: true })
      for (const u of subs) u()
      // Left as it was found, for whatever the canvas shows next.
      resting.current = false
      setFrameloop('always')
    }
  }, [setFrameloop, invalidate, asleep, canvas])

  // (A camera moved later in this frame by a rig is seen in the next one; no priority is given,
  // as one above zero would hand the drawing itself to this hook.)
  useFrame(({ camera }) => {
    const now = performance.now()
    const s = seen.current
    // A new lens alone (the picture moved clear of a panel that opened or closed) is drawn by this
    // frame and needs no more; a camera that moved may be part of a move under way.
    const changed = differs(s.camera, camera.matrixWorld)
    const moved = changed && !baseline.current
    baseline.current = false
    if (changed) s.camera.copy(camera.matrixWorld)
    if (differs(s.lens, camera.projectionMatrix)) s.lens.copy(camera.projectionMatrix)
    const busy = useWalk.getState().active || usePresent.getState().on
    if (moved || busy) {
      stirred.current = now
      still.current = 0
      // A frame drawn while resting that moved the camera: something is under way, so awake again.
      if (resting.current) {
        resting.current = false
        setFrameloop('always')
      }
    } else {
      still.current++
      if (!resting.current && mayRest(now, stirred.current, still.current) && get().frameloop === 'always') {
        resting.current = true
        setFrameloop('demand')
      }
    }
  })

  return null
}
