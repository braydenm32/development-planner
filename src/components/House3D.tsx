import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { drapePolygon } from '../lib/drape'
import { pointInPolygon, type Vec2 } from '../lib/geom'
import type { Heightfield } from '../lib/terrain'
import { buildingOutline, planarFaces, postGrid, sliceAlong, wallPolygons } from '../plan/geometry'
import {
  areaKind,
  areaTopRL,
  DECK_DEPTH,
  FLOOR_STRUCTURE,
  slabBedOf,
  floorRL,
  houseWalls,
  isRetaining,
  SLAB_THICKNESS,
  sortedLevels,
  toSite,
  wallDir,
  wallLength,
  type Plan,
} from '../plan/model'
import { furnitureSolids } from '../plan/furniture'
import { levelsOf, pieceShape } from '../plan/groundPieces'
import { garagePanelFootprint } from '../plan/garageDoor'
import { levelBuildsAs } from '../plan/floorTypes'
import { openWallOutlines, pierOutlines } from '../plan/platforms'
import { FLOORING, levelFraming, memberFootprint, subfloorFraming } from '../plan/framing'
import { houseCaps, retainingProfile, retainingSolid, seatTops } from '../plan/retaining'
import { roofGeometry } from '../plan/roof'
import { stairArrivesAt, stairLayout } from '../plan/stairs'
import { roofEavesRL, wallTopRL } from '../plan/roofline'
import { OpeningDetail3D } from './OpeningDetail3D'
import { Floors3D } from '../finishes/Floors3D'
import { useHouseMaterials, useWallMaterials } from '../finishes/materials'
import { insideTest, metreUVs } from '../finishes/surfaces'
import { finishPieces, OutsideWalls } from '../finishes/wallFaces'
import { band, houseUpper } from '../finishes/model'
import { GROUND_ORDER, MARKS_GROUND } from '../look/groundMark'
import { useSkyReflection } from '../look/reflection'

interface Props {
  plan: Plan
  origin: Vec2
  /** Scene heights are RL minus this. */
  refZ: number
  showLevels: Set<string> | null
  showRoof: boolean
  showFurniture?: boolean
  /** Finished ground level, for posts and anything laid on the ground. */
  ground: Heightfield
  /** The ground as surveyed, which a pool or tank's levels follow (src/plan/groundPieces.ts); `ground` when missing. */
  natural?: Heightfield
}

/** Extrude a site-frame polygon between two scene heights. */
function prism(pts: Vec2[], y0: number, y1: number, holes: Vec2[][] = []): THREE.BufferGeometry | null {
  if (pts.length < 3 || y1 - y0 < 1e-4) return null
  const shape = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])))
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1]))))
  const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false })
  // shape (x, y) -> scene (x, -z); extrusion -> up
  g.rotateX(-Math.PI / 2)
  g.translate(0, y0, 0)
  return g.index ? g.toNonIndexed() : g
}

export function House3D({ plan, origin, refZ, showLevels, showRoof, showFurniture = true, ground, natural }: Props) {
  const geoms = useMemo(() => {
    const pl = plan.placement
    const site = (p: Vec2) => toSite(p, pl, origin)
    // Outside walls by finish (src/finishes/wallFaces.ts): one mesh per finish in use.
    const ext = new OutsideWalls(plan)
    const int: THREE.BufferGeometry[] = []
    const slabs: THREE.BufferGeometry[] = []
    const glass: THREE.BufferGeometry[] = []
    const garageDoors: THREE.BufferGeometry[] = []
    const concrete: THREE.BufferGeometry[] = []
    const timber: THREE.BufferGeometry[] = []
    const posts: THREE.BufferGeometry[] = []
    const roofs: THREE.BufferGeometry[] = []
    const stairs: THREE.BufferGeometry[] = []
    const retaining: THREE.BufferGeometry[] = []
    const furniture: THREE.BufferGeometry[] = []
    const water: THREE.BufferGeometry[] = []
    const draped = { concrete: [] as number[], garden: [] as number[] }
    const shown = (id: string) => !showLevels || showLevels.has(id)
    const levels = sortedLevels(plan)
    const groundY = (p: Vec2) => {
      const s = site(p)
      return ground.sample(s[0], s[1]) - refZ
    }
    const post = (p: Vec2, top: number, size: number) => {
      const bottom = groundY(p) - 0.2
      if (top - bottom < 0.05) return
      const h = size / 2
      const g = prism(
        [
          [p[0] - h, p[1] - h],
          [p[0] + h, p[1] - h],
          [p[0] + h, p[1] + h],
          [p[0] - h, p[1] + h],
        ].map(q => site(q as Vec2)),
        bottom,
        top,
      )
      if (g) posts.push(g)
    }

    // Outdoor areas, at their own tops: with their level when it shows, or always when they go with the site.
    for (const a of plan.areas) {
      if (!a.site && !shown(a.level)) continue
      const kind = areaKind(a)
      const top = areaTopRL(plan, a) - refZ
      if (kind === 'slab') {
        const g = prism(a.pts.map(site), top - SLAB_THICKNESS, top)
        if (g) concrete.push(g)
      } else if (kind === 'deck') {
        const g = prism(a.pts.map(site), top - DECK_DEPTH, top)
        if (g) timber.push(g)
        for (const p of postGrid(a.pts, 1.8)) post(p, top - DECK_DEPTH, 0.1)
      } else {
        const tris = drapePolygon(ground, a.pts.map(site), kind === 'driveway' ? 0.05 : 0.02)
        ;(kind === 'driveway' ? draped.concrete : draped.garden).push(...tris)
      }
    }

    for (const level of plan.levels) {
      if (!shown(level.id)) continue
      const floorY = floorRL(plan, level.id) - refZ
      const walls = houseWalls(plan.walls.filter(w => w.level === level.id))
      const polys = wallPolygons(walls)
      for (const w of walls) {
        const poly = polys.get(w.id)
        if (!poly) continue
        const len = wallLength(w)
        const d = wallDir(w)
        const openings = plan.openings.filter(o => o.wall === w.id)
        // An outside wall under a roof whose eaves sit above the ceiling rises to meet it.
        const height = wallTopRL(plan, w) - floorRL(plan, level.id)
        // Pieces are measured along the centreline; mitred ends reach past 0 and len.
        for (const piece of finishPieces(plan, w, len, height, openings)) {
          const s0 = piece.s0 <= 1e-6 ? -1e3 : piece.s0
          const s1 = piece.s1 >= len - 1e-6 ? 1e3 : piece.s1
          const part = sliceAlong(poly, w.a, d, s0, s1)
          const g = prism(part.map(site), floorY + piece.z0, floorY + piece.z1)
          if (g && piece.band) ext.add(piece.band, g)
          else if (g) int.push(g)
        }
        for (const o of openings.filter(x => x.kind === 'window')) {
          const n: Vec2 = [-d[1] * 0.01, d[0] * 0.01]
          const c0: Vec2 = [w.a[0] + d[0] * (o.offset - o.width / 2), w.a[1] + d[1] * (o.offset - o.width / 2)]
          const c1: Vec2 = [w.a[0] + d[0] * (o.offset + o.width / 2), w.a[1] + d[1] * (o.offset + o.width / 2)]
          const pane: Vec2[] = [
            [c0[0] - n[0], c0[1] - n[1]],
            [c1[0] - n[0], c1[1] - n[1]],
            [c1[0] + n[0], c1[1] + n[1]],
            [c0[0] + n[0], c0[1] + n[1]],
          ]
          const g = prism(pane.map(site), floorY + o.sill, floorY + Math.min(o.sill + o.height, level.height))
          if (g) glass.push(g)
        }
        // A garage door's panel closes its opening, down the middle of the wall.
        for (const o of openings.filter(x => x.kind === 'garage')) {
          const g = prism(garagePanelFootprint(w, o).map(site), floorY, floorY + Math.min(o.height, level.height))
          if (g) garageDoors.push(g)
        }
      }

      // A floor on piers with its framing shown: the flooring alone, on joists, on bearers, on piers.
      // A framed floor always has its layout worked out: the parts of it with no floor under them may stand on piers.
      const builds = levelBuildsAs(plan, level.id)
      // A suspended slab has no timber, whatever was ticked when it was a floor on piers: it stands on plain posts.
      const layout = (levelFraming(plan, level.id).show && builds !== 'suspended') || builds === 'framed' ? subfloorFraming(plan, level.id) : null
      const framing = levelFraming(plan, level.id).show ? layout : null
      const framed = !!framing && (builds === 'framed' ? framing.joists.length > 0 : framing.piers.length > 0 && builds === 'piers')
      if (framing) {
        for (const m of [...framing.bearers, ...framing.joists]) {
          const g = prism(memberFootprint(m).map(site), floorY + m.bottom, floorY + m.top)
          if (g) timber.push(g)
        }
      }
      // Floor structure under the outside of the walls, with a hole where a stair comes up.
      const arriving = plan.stairs.filter(st => stairArrivesAt(plan, st, level.id))
      for (const outline of buildingOutline(planarFaces(walls)).outlines) {
        const holes = arriving.map(st => stairLayout(st).outline).filter(h => h.every(p => pointInPolygon(p[0], p[1], outline)))
        const g = prism(
          outline.map(site),
          // A slab on the ground goes down to its pad, when its bed is set deeper than the usual floor structure.
          floorY - (framed ? FLOORING : levelBuildsAs(plan, level.id) !== 'framed' ? Math.max(FLOOR_STRUCTURE, slabBedOf(plan, level.id)) : FLOOR_STRUCTURE),
          floorY,
          holes.map(h => h.map(site)),
        )
        if (g) slabs.push(g)
      }

      // A wall that doesn't close into a room has no floor under it: it stands on its own footing.
      if (levelBuildsAs(plan, level.id) !== 'framed') {
        for (const ring of openWallOutlines(plan, level.id)) {
          const g = prism(ring.map(site), floorY - FLOOR_STRUCTURE, floorY)
          if (g) slabs.push(g)
        }
      }

      // Piers under the parts of each floor built on the ground that aren't a slab, and under the
      // parts of a framed floor with no floor under them; up to the bearers, or the floor's plate.
      if (layout) for (const p of layout.piers) post(p.at, floorY + (framing ? p.top : -FLOOR_STRUCTURE), p.size)
      else for (const ring of pierOutlines(plan, level.id)) for (const p of postGrid(ring, 1.8)) post(p, floorY - FLOOR_STRUCTURE, 0.2)

      for (const st of plan.stairs.filter(x => x.level === level.id)) {
        const base = floorY + st.base
        const L = stairLayout(st)
        // Stairs on the lowest level, or that start below their floor, stand on the ground.
        const onGround = level.id === levels[0]?.id || st.base < -0.01
        const bottom = onGround ? Math.min(base, groundY(st.at)) : base
        for (const step of L.steps) {
          const g = prism(step.pts.map(site), bottom, base + step.top)
          if (g) stairs.push(g)
        }
      }

      if (showFurniture) {
        for (const f of plan.furniture.filter(x => x.level === level.id)) {
          // A pool or tank in the ground or on its base stands at its own levels, not the floor's.
          const lv = levelsOf(plan, f, origin, natural ?? ground)
          if (lv) {
            const shape = pieceShape(f, lv)
            for (const s of shape.solids) {
              const g = prism(s.pts.map(site), s.z0 - refZ, s.z1 - refZ)
              if (g) furniture.push(g)
            }
            const w = shape.water && prism(shape.water.pts.map(site), shape.water.z - 0.02 - refZ, shape.water.z - refZ)
            if (w) water.push(w)
            continue
          }
          for (const s of furnitureSolids(f)) {
            const g = prism(s.pts.map(site), floorY + s.z0, floorY + s.z1)
            if (g) furniture.push(g)
          }
        }
      }

      if (showRoof) {
        for (const r of plan.roofs.filter(x => x.level === level.id)) {
          const rg = roofGeometry(r)
          if (rg.error || !rg.mesh.tris.length) continue
          // Its eaves RL, which can line up with another level's roofline (src/plan/roofline.ts).
          const base = floorY + roofEavesRL(plan, r) - floorRL(plan, level.id)
          const pos = new Float32Array(rg.mesh.pos.length)
          for (let i = 0; i < rg.mesh.pos.length; i += 3) {
            const s = site([rg.mesh.pos[i], rg.mesh.pos[i + 1]])
            pos[i] = s[0]
            pos[i + 1] = base + rg.mesh.pos[i + 2]
            pos[i + 2] = -s[1]
          }
          const g = new THREE.BufferGeometry()
          g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
          g.setIndex(rg.mesh.tris)
          // A gable end is drawn in the finish of the wall below it.
          roofs.push(ext.takeGables(r, rg.mesh, g.toNonIndexed()))
          g.dispose()
        }
      }
    }

    // Retaining walls stand from below the lower ground to just above the higher ground.
    const rWalls = plan.walls.filter(w => isRetaining(w) && shown(w.level))
    const rPolys = wallPolygons(rWalls)
    for (const w of rWalls) {
      const poly = rPolys.get(w.id)
      if (!poly) continue
      const prof = retainingProfile(w, plan, origin, ground)
      const solid = retainingSolid(poly, prof, Math.min(...prof.samples.map(x => Math.min(x.left, x.right))) - 0.3, houseCaps(prof, plan), seatTops(prof, plan))
      const pos = new Float32Array(solid.tris.length * 3)
      solid.tris.forEach((v, i) => {
        const s = site(solid.pts[v])
        pos.set([s[0], solid.z[v] - refZ, -s[1]], i * 3)
      })
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      retaining.push(g)
    }

    const drapedGeom = (xyz: number[]) => {
      if (!xyz.length) return null
      const pos = new Float32Array(xyz.length)
      for (let i = 0; i < xyz.length; i += 3) {
        pos[i] = xyz[i]
        pos[i + 1] = xyz[i + 2] - refZ
        pos[i + 2] = -xyz[i + 1]
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      g.computeVertexNormals()
      return g
    }
    const merge = (list: THREE.BufferGeometry[]) => {
      if (!list.length) return null
      const m = mergeGeometries(list, false)
      list.forEach(g => g.dispose())
      m?.computeVertexNormals()
      return m
    }
    return {
      // Finishes (src/finishes): UVs in metres, and the outside walls' room-facing faces apart.
      ext: ext.build(insideTest(plan, origin, refZ)),
      int: metreUVs(merge(int)),
      slabs: merge(slabs),
      glass: merge(glass),
      garageDoors: merge(garageDoors),
      concrete: merge(concrete),
      timber: merge(timber),
      posts: merge(posts),
      roofs: metreUVs(merge(roofs)),
      stairs: merge(stairs),
      retaining: merge(retaining),
      furniture: merge(furniture),
      water: merge(water),
      driveway: drapedGeom(draped.concrete),
      garden: drapedGeom(draped.garden),
    }
  }, [plan, origin, refZ, showLevels, showRoof, showFurniture, ground, natural])

  useEffect(
    () => () => {
      const { ext, ...rest } = geoms
      ext.forEach(m => m.geometry.dispose())
      for (const g of Object.values(rest)) g?.dispose()
    },
    [geoms],
  )
  const finish = useHouseMaterials(plan.finishes)
  // The sky's light for glass and water to reflect (src/look/SceneLook.tsx); none outside the 3D view.
  const sky = useSkyReflection(s => s.env)
  const houseKey = band(houseUpper(plan.finishes)).key
  const wallMats = useWallMaterials(geoms.ext.map(m => m.key), finish, houseKey)

  return (
    <group>
      {geoms.slabs && (
        <mesh name="floor structure" geometry={geoms.slabs} castShadow receiveShadow>
          {/* A higher floor's edge lies in the face of the lower level's wall (a split level): the wall shows there. */}
          <meshStandardMaterial color="#bdb6aa" roughness={0.9} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
        </mesh>
      )}
      {geoms.concrete && (
        <mesh name="concrete slabs" geometry={geoms.concrete} castShadow receiveShadow>
          <meshStandardMaterial color="#c4c2bc" roughness={0.95} />
        </mesh>
      )}
      {geoms.driveway && (
        <mesh name="driveway" geometry={geoms.driveway} renderOrder={GROUND_ORDER} receiveShadow>
          <meshStandardMaterial color="#b3b1ab" roughness={0.95} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} {...MARKS_GROUND} />
        </mesh>
      )}
      {geoms.garden && (
        <mesh name="garden" geometry={geoms.garden} renderOrder={GROUND_ORDER} receiveShadow>
          <meshStandardMaterial color="#7fa36a" roughness={1} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} {...MARKS_GROUND} />
        </mesh>
      )}
      {geoms.timber && (
        <mesh name="decks" geometry={geoms.timber} castShadow receiveShadow>
          <meshStandardMaterial color="#a77b52" roughness={0.85} />
        </mesh>
      )}
      {geoms.posts && (
        <mesh name="posts" geometry={geoms.posts} castShadow receiveShadow>
          <meshStandardMaterial color="#8f8a82" roughness={0.9} />
        </mesh>
      )}
      {geoms.retaining && (
        <mesh name="retaining walls" geometry={geoms.retaining} castShadow receiveShadow>
          <meshStandardMaterial color="#a89f90" roughness={0.95} />
        </mesh>
      )}
      {geoms.stairs && (
        <mesh name="stairs" geometry={geoms.stairs} castShadow receiveShadow>
          <meshStandardMaterial color="#c9b79c" roughness={0.85} />
        </mesh>
      )}
      {geoms.ext.map(m => (
        <mesh key={m.key} name={m.name} geometry={m.geometry} material={wallMats.get(m.key) ?? finish.outsideWalls} castShadow receiveShadow />
      ))}
      {geoms.int && (
        <mesh name="inside walls" geometry={geoms.int} material={finish.insideWalls} castShadow receiveShadow />
      )}
      {geoms.furniture && (
        <mesh name="furniture" geometry={geoms.furniture} castShadow receiveShadow>
          <meshStandardMaterial color="#9aa5b1" roughness={0.9} />
        </mesh>
      )}
      {geoms.water && (
        <mesh name="pool water" geometry={geoms.water} receiveShadow>
          <meshStandardMaterial color="#5aa9d6" roughness={0.12} metalness={0.1} envMap={sky} envMapIntensity={0.8} transparent opacity={0.8} />
        </mesh>
      )}
      {geoms.garageDoors && (
        <mesh name="garage doors" geometry={geoms.garageDoors} castShadow receiveShadow>
          <meshStandardMaterial color="#a7adb4" roughness={0.6} metalness={0.2} />
        </mesh>
      )}
      {geoms.glass && (
        <mesh name="window glass" geometry={geoms.glass}>
          {/* Glass: dark and clear, with the sky showing in it, most at a glancing angle. */}
          <meshPhysicalMaterial color="#4e6c80" roughness={0.04} metalness={0} envMap={sky} envMapIntensity={1.6} specularIntensity={1} transparent opacity={0.55} />
        </mesh>
      )}
      <OpeningDetail3D plan={plan} origin={origin} refZ={refZ} showLevels={showLevels} />
      {geoms.roofs && (
        <mesh name="roof" geometry={geoms.roofs} material={finish.roof} castShadow receiveShadow />
      )}
      <Floors3D plan={plan} origin={origin} refZ={refZ} showLevels={showLevels} />
    </group>
  )
}
