import '../lib/threeConsole'
import { OrbitControls } from '@react-three/drei'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { CameraRig } from '../phone/CameraRig'
import { useCamera } from '../phone/cameraStore'
import { useTouchCanvas } from '../phone/device'
import { siteFrame } from '../phone/frame'
import { GroundPin } from '../phone/GroundPin'
import type { Pin } from '../phone/pin'
import * as THREE from 'three'
import { groundColor, REFERENCE_POINT, SPOT_LEVEL } from '../lib/colors'
import type { WallSuggestion } from '../grading/suggest'
import { SuggestedGhosts } from './SuggestedGhosts'
import { ContourLabels3D } from './ContourLabels3D'
import { pointInPolygon } from '../lib/geom'
import type { ViewSettings } from '../lib/storage'
import type { Survey, SurveyPoint } from '../lib/survey'
import type { Heightfield, Terrain } from '../lib/terrain'
import type { SiteSolid } from '../lib/terrainMesh'
import type { Plan } from '../plan/model'
import { SiteFeatures3D } from '../site/SiteFeatures3D'
import { SceneLights } from '../sun/SceneLights'
import { House3D } from './House3D'
import { Landscape3D } from '../landscape/Landscape3D'
import { SnapshotGrab } from '../export/SnapshotGrab'
import { sceneProps } from '../a11y/scene'
import { SceneKeys } from '../a11y/SceneKeys'
import { sceneSummary } from '../a11y/summary'
import { streetBearingOf } from '../plan/streetSide'
import type { Vec2 } from '../lib/geom'
import { WalkRig } from '../walk/WalkRig'
import { WalkPanel } from '../walk/WalkPanel'
import { useWalk, walkingView } from '../walk/walkStore'
import { PhotoLayer } from '../photoview/PhotoLayer'
import { PhotoRig } from '../photoview/PhotoRig'
import { usePhotoView } from '../photoview/store'
import { deviceHints, lookOf, pickQuality, useQuality } from '../look/quality'
import { RestWhenIdle } from '../look/RestWhenIdle'
import { warmUp } from '../look/warmUp'
import { drawsTheSame } from '../look/drawnPlan'
import { SceneLook } from '../look/SceneLook'
import { footprintSegments, groundShade } from '../look/groundShade'
import { GROUND_ORDER, MARKS_GROUND } from '../look/groundMark'
import { PresentRig } from '../present/PresentRig'
import { usePresent } from '../present/store'
import type { ShownPhoto } from '../map/groundPhoto'

export interface HoverInfo {
  e: number
  n: number
  rl: number
  label?: string
}

interface Props {
  survey: Survey
  terrain: Terrain
  solid: SiteSolid
  view: ViewSettings
  onHover: (h: HoverInfo | null) => void
  compassRef: RefObject<HTMLDivElement | null>
  plan: Plan | null
  /** The ground as shown: natural, or finished after cut and fill. */
  ground: Heightfield
  /** True when `ground` and `solid` show the finished ground. */
  cutFill: boolean
  /** The retaining walls the earthworks suggest or imply: ghosts in 3D while the cut and fill shows (NU-15). */
  suggested?: WallSuggestion[]
  /** Compass bearing to put at the top of the screen when the camera starts. */
  upBearing: number
  /** The aerial photo to lay on the natural ground (the owner's placement only: src/map/aerialGround.ts). */
  aerial?: ShownPhoto | null
  /**
   * Kept but not shown, while the plan is: the scene (its ground, house, shadows and all the
   * graphics card holds for them) waits as it was, so coming back to 3D doesn't build it again.
   * Nothing is drawn, nothing listens, and it catches up with the plan when it's shown again.
   */
  asleep?: boolean
  /**
   * Build the scene out of sight a part at a time, and say when its first frame is drawn (the app
   * shows the plan until then, src/App.tsx). Without it the scene is built in one go, as shown.
   */
  onReady?: () => void
}

/** The parts of the scene built one after another the first time: the ground, the house, then the rest. */
const STAGES = 2

/** Out of sight and out of reach, but still the size of the canvas, so nothing is measured again on waking. */
const ASLEEP: CSSProperties = { position: 'absolute', inset: 0, visibility: 'hidden', pointerEvents: 'none' }
const AWAKE: CSSProperties = { display: 'contents' }

/**
 * The 3D view. Asleep, it stays as it last showed: what it's given meanwhile (the plan as it's
 * edited, the ground) waits until it's shown again.
 */
export function SiteView(props: Props) {
  const [shown, setShown] = useState(props)
  if (!props.asleep && shown !== props) setShown(props)
  const now = props.asleep ? shown : props
  return <Scene {...now} asleep={!!props.asleep} />
}

/** Scene units are metres: x = east, y = up (RL - refZ), z = south. */
const Scene = memo(function Scene(props: Props) {
  // Out of sight: asleep behind the plan, or still being built the first time.
  const [ready, setReady] = useState(!props.onReady)
  const hidden = !!props.asleep || !ready
  // Built a part at a time (each its own task), only where someone waits for it to be ready.
  const [stage, setStage] = useState(props.onReady ? 0 : STAGES)
  useEffect(() => {
    if (stage >= STAGES) return
    const t = setTimeout(() => setStage(s => s + 1), 0)
    return () => clearTimeout(t)
  }, [stage])
  const { terrain } = props
  const refZ = Math.floor(terrain.stats.minRL) - 1
  const { grid } = terrain
  const cx = grid.x0 + ((grid.nx - 1) * grid.cell) / 2
  const cy = grid.y0 + ((grid.ny - 1) * grid.cell) / 2
  const span = Math.max((grid.nx - 1) * grid.cell, (grid.ny - 1) * grid.cell)
  const midY = ((terrain.stats.minRL + terrain.stats.maxRL) / 2 - refZ) * props.view.exaggeration

  // Start on the far side from the bearing that should be at the top of the screen, looking towards it.
  const b = ((props.upBearing + 180) * Math.PI) / 180
  const dist = span * 1.35
  const camPos: [number, number, number] = [cx + Math.sin(b) * dist, midY + span * 0.8, -(cy + Math.cos(b) * dist)]

  // The new layout: presets, a remembered camera, and a tap on the ground to read its level.
  const touch = useTouchCanvas()
  const frame = useMemo(
    () => (touch ? siteFrame(props.plan, props.survey, terrain, refZ, props.view.exaggeration) : null),
    [touch, props.plan, props.survey, terrain, refZ, props.view.exaggeration],
  )
  const [pin, setPin] = useState<Pin | null>(null)
  // Walk-through starts at the door that faces the street (src/walk).
  const street = useMemo(() => streetBearingOf(props.plan, props.survey.boundary as Vec2[], terrain.stats.fallBearing), [props.plan, props.survey, terrain])
  // A camera view starts clean: the level read off the ground goes with the old view.
  useEffect(() => useCamera.subscribe((s, prev) => s.command !== prev.command && setPin(null)), [])
  // How good the picture is against how fast it draws (src/look/quality.ts).
  const phone = !!touch?.phone
  const setting = useQuality(s => s.setting)
  const look = useMemo(() => lookOf(pickQuality(setting, deviceHints(phone)), phone), [setting, phone])

  return (
    <>
    {/* Arrows turn and tilt, + and − zoom; the view is a named picture that Tab stops on (src/a11y). */}
    {!hidden && <SceneKeys />}
    {!hidden && <WalkPanel />}
    {!hidden && <PhotoLayer survey={props.survey} plan={props.plan} exag={props.view.exaggeration} />}
    <div style={hidden ? ASLEEP : AWAKE} aria-hidden={hidden || undefined} inert={hidden}>
    <Canvas
      {...sceneProps(sceneSummary(props.plan, terrain.stats))}
      camera={{ position: camPos, fov: 40, near: 0.1, far: span * 50 }}
      // Soft-edged shadows (each light's shadow radius), and a filmic curve so bright walls and sky
      // roll off gently instead of clipping to white.
      shadows="percentage"
      // The stencil is for what shows through the ground only (src/look/groundMark.ts).
      gl={{ toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: TONE_EXPOSURE, stencil: true }}
      dpr={look.dpr}
      // Nothing drawn while out of sight, from the first moment (src/look/RestWhenIdle.tsx then takes over).
      frameloop={hidden ? 'never' : 'always'}
      onPointerMissed={touch ? () => setPin(null) : undefined}
    >
      {/* The sky and the haze, matched to the light (src/look). */}
      <SceneLook span={span} />
      {/* Stops drawing while nothing moves (src/look/RestWhenIdle.tsx). */}
      <RestWhenIdle asleep={hidden} />
      {/* A fixed light, or the real sun with the sun study on (src/sun). */}
      <SceneLights cx={cx} cy={cy} midY={midY} span={span} exaggeration={props.view.exaggeration} look={look} />
      {/* A new Top of view turns the camera to it, without building the scene again. */}
      <StartView position={camPos} target={[cx, midY, -cy]} upBearing={props.upBearing} />
      <OrbitControls
        makeDefault
        target={[cx, midY, -cy]}
        maxPolarAngle={Math.PI * 0.495}
        minDistance={span * 0.15}
        maxDistance={span * 6}
      />
      {!hidden && <Compass compassRef={props.compassRef} />}
      {!hidden && <SnapshotGrab />}
      {!props.asleep && touch && frame && <CameraRig frame={frame} storageKey={touch.projectKey} phone={touch.phone} upBearing={props.upBearing} hasPlan={!!props.plan} />}
      {/* After the camera rig, so a spot is framed with the rig's latest view of the screen. */}
      {!hidden && <PresentRig />}
      <Site {...props} refZ={refZ} onPin={touch ? setPin : undefined} groundShade={look.groundShade} stage={stage} />
      {props.onReady && (
        <WarmUp
          go={stage >= STAGES}
          onReady={() => {
            setReady(true)
            props.onReady?.()
          }}
        />
      )}
      {!hidden && pin && <GroundPin pin={pin} />}
      {!hidden && <PhotoRig {...props} refZ={refZ} />}
      {!hidden && props.plan && (
        <WalkRig plan={props.plan} origin={props.survey.origin} refZ={refZ} exag={props.view.exaggeration} ground={props.ground} boundary={props.survey.boundary as Vec2[]} street={street} />
      )}
    </Canvas>
    </div>
    </>
  )
})

/** Once every part is in the scene: its shaders, its first frame (src/look/warmUp.ts), then `onReady`. */
function WarmUp({ go, onReady }: { go: boolean; onReady: () => void }) {
  const get = useThree(s => s.get)
  const done = useRef(false)
  const ready = useRef(onReady)
  useEffect(() => {
    ready.current = onReady
  })
  useEffect(() => {
    if (!go || done.current) return
    let live = true
    void warmUp(get, () => live).then(ok => {
      if (!ok || !live) return
      done.current = true
      ready.current()
    })
    return () => {
      live = false
    }
  }, [go, get])
  return null
}

/** Puts the camera at the view's start again when Top of view changes (the first start is the Canvas's own). */
function StartView({ position, target, upBearing }: { position: [number, number, number]; target: [number, number, number]; upBearing: number }) {
  const get = useThree(s => s.get)
  const applied = useRef(upBearing)
  const [x, y, z] = position
  const [tx, ty, tz] = target
  useEffect(() => {
    // Only a new bearing: the start moving with the height stretch leaves the camera be.
    if (applied.current === upBearing) return
    applied.current = upBearing
    const { camera, controls, invalidate } = get()
    camera.position.set(x, y, z)
    const orbit = controls as unknown as { target: THREE.Vector3; update(): void } | null
    if (orbit) {
      orbit.target.set(tx, ty, tz)
      orbit.update()
    } else camera.lookAt(tx, ty, tz)
    invalidate()
  }, [get, upBearing, x, y, z, tx, ty, tz])
  return null
}

function Compass({ compassRef }: { compassRef: RefObject<HTMLDivElement | null> }) {
  const controls = useThree(s => s.controls) as unknown as { getAzimuthalAngle(): number } | null
  const camera = useThree(s => s.camera)
  const look = useMemo(() => new THREE.Vector3(), [])
  useFrame(() => {
    if (!controls || !compassRef.current) return
    // Azimuth 0 means the camera looks towards -z (north); the needle turns to match (the N stays upright: App.css).
    // Walking through turns the camera without the orbit (src/walk): read it off the camera then.
    const az = useWalk.getState().active || usePhotoView.getState().active ? Math.atan2(-camera.getWorldDirection(look).x, -look.z) : controls.getAzimuthalAngle()
    compassRef.current.style.setProperty('--az', `${(-az * 180) / Math.PI}deg`)
  })
  return null
}

/** The filmic curve's exposure: a little over 1 keeps the finishes' colours near what was picked. */
const TONE_EXPOSURE = 1.1

/** How many contour RLs are labelled in 3D at most: enough to read the fall, few enough to stay light. */
const MAX_CONTOUR_LABELS = 10

export function Site({ survey, terrain, solid, view: asked, onHover, refZ, plan, ground, cutFill, suggested, onPin, groundShade: shadeOn, aerial, stage = STAGES }: Props & { refZ: number; onPin?: (p: Pin) => void; groundShade?: boolean; stage?: number }) {
  // Built first: the ground. Then the house; then the contours, the features and the markers.
  const withHouse = stage >= 1
  const withRest = stage >= 2
  // The house is built again only for a change it shows (src/look/drawnPlan.ts).
  const [drawn, setDrawn] = useState(plan)
  const same = !!plan && !!drawn && drawsTheSame(plan, drawn)
  if (plan !== drawn && !same) setDrawn(plan)
  const housePlan = same ? drawn : plan
  const { grid, stats } = terrain
  const exag = asked.exaggeration
  // Survey markers, contour numbers and suggested walls are for working on the block, and would
  // stand in the rooms: not while walking through,
  // and not while presenting, which shows the house and not the survey.
  const presenting = usePresent(s => s.on)
  const inWalk = useWalk(s => s.active)
  const walking = inWalk || presenting
  // Walking through a house the Show menu has off, or a level of it, would be round nothing (3d-19).
  const view = walkingView(asked, inWalk)
  // The levels the Show menu leaves on (null: all of them), kept stable so the house isn't rebuilt each frame.
  const hidden = view.hiddenLevels.join(',')
  const levels = housePlan?.levels
  const levelsShown = useMemo(() => {
    if (!levels || !hidden) return null
    const off = new Set(hidden.split(','))
    return new Set(levels.filter(l => !off.has(l.id)).map(l => l.id))
  }, [levels, hidden])

  const { surface, sides, base, onPhoto, xy } = useMemo(() => {
    const p = solid.positions
    const n = p.length / 3
    const pos = new Float32Array(n * 3)
    const col = new Float32Array(n * 3)
    // Under the aerial photo: white (the photo as it is), tinted where the ground is cut or filled.
    const tint = new Float32Array(n * 3).fill(1)
    const c = new THREE.Color()
    for (let i = 0; i < n; i++) {
      pos[3 * i] = p[3 * i]
      pos[3 * i + 1] = p[3 * i + 2] - refZ
      pos[3 * i + 2] = -p[3 * i + 1]
      // The ramp is defined in sRGB; vertex colours are linear. With the cut and fill shown the
      // ground is plain, tinted orange where cut and blue where filled (NU-15).
      const dz = cutFill ? p[3 * i + 2] - grid.sample(p[3 * i], p[3 * i + 1]) : null
      const [r, g, b] = groundColor(p[3 * i + 2], stats.minRL, stats.maxRL, dz)
      c.setRGB(r, g, b, THREE.SRGBColorSpace)
      col[3 * i] = c.r
      col[3 * i + 1] = c.g
      col[3 * i + 2] = c.b
      if (dz !== null && Math.abs(dz) > 0.02) {
        const k = Math.min(0.7, 0.3 + Math.abs(dz) * 0.4)
        for (let j = 0; j < 3; j++) tint[3 * i + j] = 1 - k + k * col[3 * i + j]
      }
    }
    const surface = new THREE.BufferGeometry()
    surface.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    surface.setAttribute('color', new THREE.BufferAttribute(col, 3))
    surface.setIndex(new THREE.BufferAttribute(solid.indices.slice(0, solid.surfaceIndexCount), 1))
    surface.computeVertexNormals()

    const sidesIndexed = new THREE.BufferGeometry()
    sidesIndexed.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    sidesIndexed.setIndex(new THREE.BufferAttribute(solid.indices.slice(solid.surfaceIndexCount), 1))
    const sides = sidesIndexed.toNonIndexed()
    sides.computeVertexNormals()
    sidesIndexed.dispose()
    const xy = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) {
      xy[2 * i] = p[3 * i]
      xy[2 * i + 1] = p[3 * i + 1]
    }
    return { surface, sides, base: col.slice(), onPhoto: tint, xy }
  }, [solid, refZ, stats.minRL, stats.maxRL, cutFill, grid])
  // Handed to the meshes as props, so react-three-fiber leaves freeing them to us: each new ground frees the last.
  useEffect(
    () => () => {
      surface.dispose()
      sides.dispose()
    },
    [surface, sides],
  )

  // The shade where the house meets the ground (src/look/groundShade.ts), painted into the ground's
  // colours: worked out again only when the outside walls move.
  const segments = useMemo(() => (plan && shadeOn && view.showHouse ? footprintSegments(plan, survey.origin) : []), [plan, shadeOn, view.showHouse, survey.origin])
  const segKey = JSON.stringify(segments)
  // The aerial photo on the ground (src/map/groundPhoto.ts), in place of the height colours.
  const photo = useGroundTexture(aerial ?? null, surface, xy)
  const under = photo ? onPhoto : base
  useEffect(() => {
    const attr = surface.getAttribute('color') as THREE.BufferAttribute
    const out = attr.array as Float32Array
    const shade = groundShade(xy, JSON.parse(segKey))
    for (let i = 0; i < shade.length; i++) {
      out[3 * i] = under[3 * i] * shade[i]
      out[3 * i + 1] = under[3 * i + 1] * shade[i]
      out[3 * i + 2] = under[3 * i + 2] * shade[i]
    }
    attr.needsUpdate = true
  }, [surface, under, xy, segKey])

  const contourLines = useMemo(() => {
    if (!withRest) return null
    const build = (major: boolean) => {
      const verts: number[] = []
      for (const c of survey.contours) {
        if (c.major !== major) continue
        for (let k = 0; k + 1 < c.pts.length; k++) {
          const [x1, y1] = c.pts[k]
          const [x2, y2] = c.pts[k + 1]
          const mx = (x1 + x2) / 2
          const my = (y1 + y2) / 2
          if (!pointInPolygon(mx, my, survey.boundary)) continue
          // Natural contours mean nothing where the ground has been cut or filled.
          if (Math.abs(ground.sample(mx, my) - grid.sample(mx, my)) > 0.05) continue
          // Drape on the modelled surface so lines sit exactly on the ground.
          verts.push(x1, ground.sample(x1, y1) - refZ, -y1, x2, ground.sample(x2, y2) - refZ, -y2)
        }
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
      return g
    }
    return { major: build(true), minor: build(false) }
  }, [survey, grid, ground, refZ, withRest])
  useEffect(
    () => () => {
      contourLines?.major.dispose()
      contourLines?.minor.dispose()
    },
    [contourLines],
  )

  // One RL label on each major contour (its longest run on unchanged ground, at the middle), at most
  // MAX_CONTOUR_LABELS of them spread over the range, so the 3D view stays light (ContourLabels3D draws them).
  const contourLabels = useMemo(() => {
    if (!withRest) return []
    const byZ = new Map<number, { p: [number, number]; len: number }>()
    for (const c of survey.contours) {
      if (!c.major) continue
      let run: [number, number][] = []
      let best: [number, number][] = []
      const close = () => {
        if (run.length > best.length) best = run
        run = []
      }
      for (let k = 0; k + 1 < c.pts.length; k++) {
        const [x1, y1] = c.pts[k]
        const [x2, y2] = c.pts[k + 1]
        const mx = (x1 + x2) / 2
        const my = (y1 + y2) / 2
        if (!pointInPolygon(mx, my, survey.boundary) || Math.abs(ground.sample(mx, my) - grid.sample(mx, my)) > 0.05) close()
        else run.push([x1, y1], [x2, y2])
      }
      close()
      if (best.length < 4) continue
      const mid = best[Math.floor(best.length / 2)]
      const had = byZ.get(c.z)
      if (!had || best.length > had.len) byZ.set(c.z, { p: [mid[0], mid[1]], len: best.length })
    }
    const all = [...byZ.entries()].sort((a, b) => a[0] - b[0])
    const step = Math.max(1, Math.ceil(all.length / MAX_CONTOUR_LABELS))
    return all.filter((_, i) => i % step === 0).map(([z, { p }]) => ({ z, x: p[0], y: p[1], rl: ground.sample(p[0], p[1]) }))
  }, [survey, grid, ground, withRest])

  const hoverSurface = (e: ThreeEvent<PointerEvent>) => {
    const x = e.point.x
    const y = -e.point.z
    const rl = ground.sample(x, y)
    const dz = rl - grid.sample(x, y)
    const label = Math.abs(dz) > 0.02 ? `${dz < 0 ? 'Cut' : 'Fill'} ${Math.abs(dz).toFixed(2)} m (natural ground RL ${grid.sample(x, y).toFixed(2)})` : undefined
    onHover({ e: x + survey.origin[0], n: y + survey.origin[1], rl, label })
  }

  // A tap (not the end of a drag) pins the ground's level where it landed.
  const pinSurface = (e: ThreeEvent<MouseEvent>) => {
    if (!onPin || e.delta > 8) return
    e.stopPropagation()
    const x = e.point.x
    const y = -e.point.z
    const rl = ground.sample(x, y)
    const dz = rl - grid.sample(x, y)
    onPin({ at: [e.point.x, e.point.y, e.point.z], rl, dz: cutFill ? dz : 0 })
  }

  return (
    <>
      <group scale={[1, exag, 1]}>
        <mesh
          name="ground surface"
          geometry={surface}
          renderOrder={GROUND_ORDER}
          receiveShadow
          castShadow
          onPointerMove={hoverSurface}
          onPointerLeave={() => onHover(null)}
          onClick={onPin ? pinSurface : undefined}
        >
          {photo ? (
            <meshStandardMaterial key="photo" map={photo} vertexColors roughness={0.95} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} {...MARKS_GROUND} />
          ) : (
            <meshStandardMaterial key="ramp" vertexColors roughness={0.95} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} {...MARKS_GROUND} />
          )}
        </mesh>
        {view.showSolid && (
          <mesh name="block sides" geometry={sides} renderOrder={GROUND_ORDER} receiveShadow>
            <meshStandardMaterial color="#b49a7c" roughness={1} {...MARKS_GROUND} />
          </mesh>
        )}
        {view.showContours && !presenting && contourLines && (
          <>
            <lineSegments geometry={contourLines.minor}>
              <lineBasicMaterial color="#5a4a40" transparent opacity={0.35} />
            </lineSegments>
            <lineSegments geometry={contourLines.major}>
              <lineBasicMaterial color="#2b211c" transparent opacity={0.85} />
            </lineSegments>
          </>
        )}
        <BoundaryLine survey={survey} ground={ground} refZ={refZ} />
        {withRest && cutFill && suggested && !walking && <SuggestedGhosts suggestions={suggested} refZ={refZ} />}
        {withRest && <SiteFeatures3D boundary={survey.boundary} ground={ground} refZ={refZ} trees={view.showTrees} />}
        {withHouse && housePlan && view.showHouse && (
          <House3D plan={housePlan} origin={survey.origin} refZ={refZ} showLevels={levelsShown} showRoof={view.showRoof} showFurniture={view.showFurniture} ground={ground} natural={grid} />
        )}
        {withHouse && housePlan?.landscape && <Landscape3D plan={housePlan} origin={survey.origin} refZ={refZ} ground={ground} />}
      </group>
      {/* Outside the stretched group, so the numbers keep their shape; they place themselves at the stretched height. */}
      {withRest && view.showContours && !walking && <ContourLabels3D labels={contourLabels} refZ={refZ} exag={exag} />}
      {withRest && view.showLevels && !walking && (
        <Markers points={survey.levels} color={SPOT_LEVEL} kind="Spot level" {...{ survey, terrain, refZ, exag, onHover }} />
      )}
      {withRest && view.showReference && !walking && (
        <Markers points={survey.reference} color={REFERENCE_POINT} kind="Reference point" {...{ survey, terrain, refZ, exag, onHover }} />
      )}
    </>
  )
}

/**
 * The photo as a texture on the ground mesh: its texture coordinates are the ground's own x and y
 * across the photo's box (the photo is drawn square to the survey grid: src/map/groundPhoto.ts).
 */
function useGroundTexture(photo: ShownPhoto | null, surface: THREE.BufferGeometry, xy: Float32Array): THREE.Texture | null {
  const [tex, setTex] = useState<{ key: string; t: THREE.Texture } | null>(null)
  useEffect(() => {
    if (!photo) return
    const url = URL.createObjectURL(photo.blob)
    let live = true
    let made: THREE.Texture | null = null
    new THREE.TextureLoader().load(url, t => {
      URL.revokeObjectURL(url)
      if (!live) return t.dispose()
      t.colorSpace = THREE.SRGBColorSpace
      t.anisotropy = 4
      made = t
      setTex({ key: photo.key, t })
    })
    return () => {
      live = false
      made?.dispose()
      setTex(null)
    }
  }, [photo])
  const box = photo?.box
  // Worked out as the geometry is made, so a new ground never shows the photo without them.
  const hasUv = useMemo(() => {
    if (!box) return false
    const n = xy.length / 2
    const uv = new Float32Array(n * 2)
    const w = box.x1 - box.x0 || 1
    const h = box.y1 - box.y0 || 1
    for (let i = 0; i < n; i++) {
      uv[2 * i] = (xy[2 * i] - box.x0) / w
      uv[2 * i + 1] = (xy[2 * i + 1] - box.y0) / h
    }
    surface.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    return true
  }, [surface, xy, box])
  return tex && photo && hasUv && tex.key === photo.key ? tex.t : null
}

function BoundaryLine({ survey, ground, refZ }: { survey: Survey; ground: Heightfield; refZ: number }) {
  const line = useMemo(() => {
    const pts: THREE.Vector3[] = []
    const ring = [...survey.boundary, survey.boundary[0]]
    for (let k = 0; k + 1 < ring.length; k++) {
      const [x1, y1] = ring[k]
      const [x2, y2] = ring[k + 1]
      const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / ground.cell))
      for (let s = 0; s < steps; s++) {
        const x = x1 + ((x2 - x1) * s) / steps
        const y = y1 + ((y2 - y1) * s) / steps
        pts.push(new THREE.Vector3(x, ground.sample(x, y) - refZ + 0.03, -y))
      }
    }
    pts.push(pts[0].clone())
    const geom = new THREE.BufferGeometry().setFromPoints(pts)
    return new THREE.Line(geom, new THREE.LineBasicMaterial({ color: '#1a1a1a' }))
  }, [survey, ground, refZ])
  // Handed over as a primitive, so react-three-fiber leaves freeing it to us.
  useEffect(
    () => () => {
      line.geometry.dispose()
      line.material.dispose()
    },
    [line],
  )
  return <primitive object={line} />
}

interface MarkerProps {
  points: SurveyPoint[]
  color: string
  kind: string
  survey: Survey
  terrain: Terrain
  refZ: number
  exag: number
  onHover: (h: HoverInfo | null) => void
}

/**
 * A survey mark's ball (m): small, about a peg's head, so the marks in front of Street view don't
 * read as metre-wide balls. It grows while pointed at, to show which one the level is.
 */
const MARKER_RADIUS = 0.05

function Markers({ points, color, kind, survey, terrain, refZ, exag, onHover }: MarkerProps) {
  const [hovered, setHovered] = useState<number | null>(null)
  const sphere = useMemo(() => new THREE.SphereGeometry(MARKER_RADIUS, 12, 8), [])
  const inside = useMemo(
    () => points.filter(p => pointInPolygon(p.x, p.y, survey.boundary)),
    [points, survey.boundary],
  )
  const stems = useMemo(() => {
    // Short vertical ticks from the surface to the surveyed level show any mismatch.
    const v: number[] = []
    for (const p of inside) {
      const s = terrain.grid.sample(p.x, p.y)
      v.push(p.x, (s - refZ) * exag, -p.y, p.x, (p.z - refZ) * exag, -p.y)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
    return g
  }, [inside, terrain, refZ, exag])
  useEffect(() => () => stems.dispose(), [stems])
  useEffect(() => () => sphere.dispose(), [sphere])

  // Survey marks belong to the screen, not to a model file (userData.helper: src/export/model3d.tsx).
  return (
    <group userData={{ helper: true }}>
      <lineSegments geometry={stems}>
        <lineBasicMaterial color={color} />
      </lineSegments>
      {inside.map((p, i) => (
        <mesh
          key={i}
          geometry={sphere}
          position={[p.x, (p.z - refZ) * exag + MARKER_RADIUS, -p.y]}
          scale={hovered === i ? 2.5 : 1}
          onPointerOver={e => {
            e.stopPropagation()
            setHovered(i)
            const s = terrain.grid.sample(p.x, p.y)
            const diff = p.z - s
            onHover({
              e: p.x + survey.origin[0],
              n: p.y + survey.origin[1],
              rl: p.z,
              label: `${kind} (${p.layer}), ${Math.abs(diff * 1000).toFixed(0)} mm ${diff >= 0 ? 'above' : 'below'} the modelled surface`,
            })
          }}
          onPointerOut={() => {
            setHovered(null)
            onHover(null)
          }}
        >
          <meshStandardMaterial color={color} roughness={0.5} />
        </mesh>
      ))}
    </group>
  )
}
