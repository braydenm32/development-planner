// The 3D view's lights. Usually a fixed light from the north-west, as the view has always had.
// With the sun study on, the light comes from where the sun really is for the block, the day
// and the time, so the shadows of the house, the roof and the ground are true for that moment.
// Either way the shadow camera hugs the block. The picture quality (src/look/quality.ts) sets how
// soft and sharp the shadows are; on Low the fixed light casts none, but the sun study keeps its
// shadows, as they're what it shows.

import { useLayoutEffect, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import type { lookOf } from '../look/quality'
import { usePlan } from '../plan/store'
import { gridBearing, useSiteLocation } from './location'
import { sceneSunDirection } from './scene'
import { sunAt } from './solar'
import { studyDate, useSun } from './store'

interface Props {
  /** Middle of the block in the scene (x east, z south), the height to aim at, and the block's width. */
  cx: number
  cy: number
  midY: number
  span: number
  /** Heights are stretched by this in the scene, so the sun's slope is too, keeping shadows where they fall. */
  exaggeration: number
  look: ReturnType<typeof lookOf>
}

export function SceneLights(props: Props) {
  const on = useSun(s => s.on)
  if (on) return <SunLights {...props} />
  return <FixedLights {...props} />
}

/** From the north-west, 40° up: the light the view has always had, its shadows fitted to the block. */
function FixedLights({ cx, cy, midY, span, look }: Props) {
  const light = useRef<THREE.DirectionalLight>(null)
  const reach = span * 2
  const dir = new THREE.Vector3(-1, 1.5, -0.6).normalize()
  const target: [number, number, number] = [cx, midY, -cy]
  const position: [number, number, number] = [cx + dir.x * reach, midY + dir.y * reach, -cy + dir.z * reach]
  const box = span * 0.8
  useFittedTarget(light, target)
  return (
    <>
      <hemisphereLight args={['#ffffff', '#8d8270', 1.5]} />
      <directionalLight
        key={`${look.shadowMap}-${look.fixedShadows}`}
        ref={light}
        position={position}
        intensity={1.6}
        castShadow={look.fixedShadows}
        shadow-mapSize={[look.shadowMap, look.shadowMap]}
        shadow-camera-left={-box}
        shadow-camera-right={box}
        shadow-camera-top={box}
        shadow-camera-bottom={-box}
        shadow-camera-near={0.5}
        shadow-camera-far={reach * 2.5}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-radius={look.shadowSoftness}
      />
    </>
  )
}

/** Aims a directional light at the block's middle, so its shadow camera covers the block. */
function useFittedTarget(light: RefObject<THREE.DirectionalLight | null>, target: [number, number, number]) {
  useLayoutEffect(() => {
    const l = light.current
    if (!l) return
    l.target.position.set(target[0], target[1], target[2])
    l.target.updateMatrixWorld()
    l.shadow.camera.updateProjectionMatrix()
  })
}

const LOW = new THREE.Color('#ffc58a')
const HIGH = new THREE.Color('#fff8ee')

function SunLights({ cx, cy, midY, span, exaggeration, look }: Props) {
  const light = useRef<THREE.DirectionalLight>(null)
  const minutes = useSun(s => s.minutes)
  const month = useSun(s => s.month)
  const day = useSun(s => s.day)
  const location = useSiteLocation(usePlan(s => s.plan))
  const sun = sunAt(location.lat, location.lon, studyDate({ month, day }), minutes)
  const up = sun.elevation > 0
  const dir = sceneSunDirection(gridBearing(sun.azimuth, location), Math.max(sun.elevation, 0.5), exaggeration)
  const reach = span * 2
  const target: [number, number, number] = [cx, midY, -cy]
  const position: [number, number, number] = [cx + dir.x * reach, midY + dir.y * reach, -cy + dir.z * reach]
  // Fade in over the first few degrees, and warm the light while the sun is low.
  const strength = up ? Math.min(1, sun.elevation / 6) : 0
  const colour = LOW.clone().lerp(HIGH, Math.min(1, Math.max(0, sun.elevation / 25)))
  const box = span * 0.8
  const size = look.shadowMap
  useFittedTarget(light, target)

  return (
    <>
      {/* Less sky than the fixed light, so the shade reads as shade. */}
      <hemisphereLight args={[up ? '#ffffff' : '#c9d4e6', '#8d8270', up ? 0.55 + 0.45 * (1 - strength) : 0.7]} />
      <directionalLight
        // A new map size needs a new shadow map.
        key={size}
        ref={light}
        position={position}
        color={colour}
        intensity={3.4 * strength}
        castShadow={up}
        shadow-mapSize={[size, size]}
        shadow-camera-left={-box}
        shadow-camera-right={box}
        shadow-camera-top={box}
        shadow-camera-bottom={-box}
        shadow-camera-near={0.5}
        shadow-camera-far={reach * 2.5}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-radius={look.shadowSoftness}
      />
    </>
  )
}
