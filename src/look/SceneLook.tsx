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

interface Sky {
  background: THREE.Texture
  /** The sky's light, blurred for reflections. */
  env: THREE.WebGLRenderTarget
}

/**
 * The skies the view has shown, kept while it lasts: playing the day through, or dragging the time
 * back and forth, passes the same few again and again. They're small (a gradient each), and there
 * are few of them (one for each degree of a low sun: src/look/sky.ts).
 */
class Skies {
  private readonly gl: THREE.WebGLRenderer
  private pmrem: THREE.PMREMGenerator | null = null
  private made = new Map<string, Sky>()

  constructor(gl: THREE.WebGLRenderer) {
    this.gl = gl
  }

  get(c: SkyColours): Sky {
    const key = `${c.zenith} ${c.horizon} ${c.below}`
    let sky = this.made.get(key)
    if (!sky) {
      // One generator for them all: its shaders are compiled once.
      this.pmrem ??= new THREE.PMREMGenerator(this.gl)
      const background = skyTexture(c)
      sky = { background, env: this.pmrem.fromEquirectangular(background) }
      this.made.set(key, sky)
    }
    return sky
  }

  /** Free them all; asked again, it makes them again. */
  dispose() {
    for (const s of this.made.values()) {
      s.background.dispose()
      s.env.dispose()
    }
    this.made.clear()
    this.pmrem?.dispose()
    this.pmrem = null
  }
}

export function SceneLook({ span }: { span: number }) {
  const gl = useThree(s => s.gl)
  const scene = useThree(s => s.scene)
  const elevation = useSunElevation()
  const photo = usePhotoView(s => s.active)
  const { zenith, horizon, below } = skyColours(elevation)
  // The reflection is drawn by the graphics card, so it's made again when the card gives the view back.
  const restores = useRestores(gl.domElement)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const skies = useMemo(() => new Skies(gl), [gl, restores])
  useEffect(() => () => skies.dispose(), [skies])

  useEffect(() => {
    if (photo) return
    const sky = skies.get({ zenith, horizon, below })
    const before = { background: scene.background, fog: scene.fog }
    scene.background = sky.background
    const [near, far] = fogRange(span)
    scene.fog = new THREE.Fog(horizon, near, far)
    setSkyReflection(sky.env.texture)
    return () => {
      scene.background = before.background
      scene.fog = before.fog
      setSkyReflection(null)
    }
  }, [scene, skies, span, photo, zenith, horizon, below])

  return null
}
