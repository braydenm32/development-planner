// Inside the 3D canvas: the sky behind the block, a faint haze towards the horizon in the sky's
// colour, and the sky's light reflected in glass and water. With the sun study on, they follow
// the sun (src/look/sky.ts). The photo view (src/photoview) puts the photo behind the model, so
// there the sky and the haze step aside.

import { useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { usePhotoView } from '../photoview/store'
import { useRestores } from './contextRestored'
import { fogRange, skyColours, type SkyColours } from './sky'
import { setSkyReflection } from './reflection'
import { useSunElevation } from './sunElevation'

/** A tall thin picture of the sky, top to bottom, wrapped round the view as its background. */
function skyTexture(c: SkyColours): THREE.Texture {
  const canvas = document.createElement('canvas')
  canvas.width = 4
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, 0, 256)
  // Top to bottom: overhead, the horizon (halfway down), then below it. The view mostly looks down
  // at the block, so the haze runs well below the horizon before the ground's colour takes over.
  g.addColorStop(0, c.zenith)
  g.addColorStop(0.44, c.horizon)
  g.addColorStop(0.6, c.horizon)
  g.addColorStop(0.85, c.below)
  g.addColorStop(1, c.below)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 4, 256)
  const t = new THREE.CanvasTexture(canvas)
  t.mapping = THREE.EquirectangularReflectionMapping
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export function SceneLook({ span }: { span: number }) {
  const gl = useThree(s => s.gl)
  const scene = useThree(s => s.scene)
  const elevation = useSunElevation()
  const photo = usePhotoView(s => s.active)
  const colours = skyColours(elevation)
  // The reflection is drawn by the graphics card, so it's made again when the card gives the view back.
  const restores = useRestores(gl.domElement)

  const sky = useMemo(() => {
    const background = skyTexture(colours)
    // The sky's light, blurred for reflections; small, as it's only a gradient.
    const pmrem = new THREE.PMREMGenerator(gl)
    const env = pmrem.fromEquirectangular(background).texture
    pmrem.dispose()
    return { background, env }
    // The colours are strings: a new sky only when one changes (or the view is given back).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, colours.zenith, colours.horizon, colours.below, restores])
  useEffect(() => () => {
    sky.background.dispose()
    sky.env.dispose()
  }, [sky])

  useEffect(() => {
    if (photo) return
    const before = { background: scene.background, fog: scene.fog }
    scene.background = sky.background
    const [near, far] = fogRange(span)
    scene.fog = new THREE.Fog(colours.horizon, near, far)
    setSkyReflection(sky.env)
    return () => {
      scene.background = before.background
      scene.fog = before.fog
      setSkyReflection(null)
    }
  }, [scene, sky, span, photo, colours.horizon])

  return null
}
