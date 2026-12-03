// The 3D presets as maths (where each puts the camera, north up, the move between them),
// which way the street is, and remembering the camera for each project.

import { describe, expect, it } from 'vitest'
import {
  between,
  edgeNormals,
  fitDistance,
  forgetPose,
  lessMotion,
  loadPose,
  loadStreetSide,
  moveDuration,
  northUp,
  presetPose,
  projectKey,
  REAR_ELEVATION,
  savePose,
  saveStreetSide,
  shortestTurn,
  streetBearing,
  toSpherical,
  EYE_HEIGHT,
  STREET_INSET,
  STREET_ROOM,
  STREET_MARGIN,
  STREET_REACH,
  STREET_REACH_UPRIGHT,
  HOUSE_ELEVATION,
  HOUSE_TURN,
  LEVEL_FOV,
  levelLens,
  RISE_SHARE,
  type Frame,
  type Pose,
  type Vec3,
} from '../camera'
import { withStreetSide } from '../../plan/streetSide'
import { edgeDistance, siteFrame } from '../frame'
import { pinLabel } from '../pin'
import { house, loadBlock } from './block'
import { bearingName, bearingShort } from '../../lib/terrain'

const frame: Frame = { target: [4, 2, -6], radius: 7, blockRadius: 25, street: 0 }
const FOV = 45
const DEG = Math.PI / 180

const offset = (p: Pose): Vec3 => [p.position[0] - p.target[0], p.position[1] - p.target[1], p.position[2] - p.target[2]]
/** The compass bearing from the target out to the camera. */
const bearingOf = (p: Pose) => {
  const [x, , z] = offset(p)
  return ((Math.atan2(x, -z) / DEG) % 360 + 360) % 360
}
const elevationOf = (p: Pose) => {
  const [x, y, z] = offset(p)
  return Math.atan2(y, Math.hypot(x, z)) / DEG
}
const close3 = (a: Vec3, b: Vec3, digits = 6) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], digits))

/** A storage that keeps things in memory. */
function memory() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m }
}

describe('the presets', () => {
  it('stand on the street side at eye height, looking at the house', () => {
    for (const street of [0, 90, 200, 315]) {
      const p = presetPose('street', { ...frame, street }, FOV, 0.56)
      expect(bearingOf(p)).toBeCloseTo(street, 6)
      // No ground given: it stands at the floor's level (the target is 1.5 m over it), eyes 1.6 m up.
      expect(p.position[1]).toBeCloseTo(frame.target[1] - 1.5 + EYE_HEIGHT, 6)
      expect(Math.hypot(offset(p)[0], offset(p)[2])).toBeCloseTo(fitDistance(frame.radius * 1.2, FOV, 0.56), 6)
      // Looking level or a touch down, never up past level (the 3D view can't orbit below its target).
      expect(elevationOf(p)).toBeGreaterThanOrEqual(0)
      expect(elevationOf(p)).toBeLessThan(3)
    }
  })

  it('stand on the ground where it is, stretched with the heights', () => {
    // The street 2 m below the floor, heights doubled: eyes 1.6 m (3.2 stretched) over that ground.
    const ground = () => frame.target[1] - 5
    const p = presetPose('street', { ...frame, ground, exaggeration: 2 }, FOV, 0.56)
    expect(p.position[1]).toBeCloseTo(frame.target[1] - 5 + EYE_HEIGHT * 2, 6)
    expect(p.target[1]).toBeLessThan(p.position[1])
    // Off the survey (null), back to the floor's level.
    const off = presetPose('street', { ...frame, ground: () => null }, FOV, 0.56)
    expect(off.position[1]).toBeCloseTo(frame.target[1] - 1.5 + EYE_HEIGHT, 6)
  })

  it('stand on the street side just inside the block’s edge, on the ground there, like someone on the footpath', () => {
    // The ground falls 1 m in every metre towards the street (north, -z): read where it's asked.
    const asked: number[] = []
    const ground = (_x: number, z: number) => (asked.push(z), z - frame.target[2])
    for (const edge of [9, 30]) {
      asked.length = 0
      const p = presetPose('street', { ...frame, ground, streetEdge: edge }, FOV, 0.56)
      // Inside the boundary, never out past it where the survey's ground stops (its cut side showed).
      const d = edge - STREET_INSET
      expect(Math.hypot(offset(p)[0], offset(p)[2])).toBeCloseTo(d, 6)
      expect(bearingOf(p)).toBeCloseTo(0, 6)
      // The eyes are 1.6 m over the ground where it stands.
      expect(asked).toEqual([frame.target[2] - d])
      expect(p.position[1]).toBeCloseTo(-d + EYE_HEIGHT, 6)
      // Looking at the house, level or a touch down.
      expect(elevationOf(p)).toBeGreaterThanOrEqual(0)
    }
    // A house right up at the boundary, or built out past it: it stands far enough in front of the house to see it.
    for (const houseEdge of [4.5, 6]) {
      const near = presetPose('street', { ...frame, ground, streetEdge: 5, houseEdge }, FOV, 0.56)
      expect(Math.hypot(offset(near)[0], offset(near)[2])).toBeCloseTo(houseEdge + STREET_ROOM, 6)
    }
  })

  it('steps back until the whole front of the house fits, sides and top, on a wide screen and an upright phone (HO-19, PH-22)', () => {
    // A two-storey house 13.4 m wide whose front is 4 m from its middle, 9 m behind the street boundary (13 m out), top 7 m over the floor.
    const wide: Frame = { ...frame, streetEdge: 13, houseEdge: 4, width: 13.4, top: frame.target[1] - 1.5 + 7 }
    const dist = (p: Pose) => Math.hypot(offset(p)[0], offset(p)[2])
    const shows = (p: Pose, aspect: number) => {
      const fromFront = dist(p) - 4
      const v = Math.tan((LEVEL_FOV / 2) * (Math.PI / 180))
      return { width: 2 * fromFront * v * aspect, above: fromFront * 2 * v * (0.5 + RISE_SHARE) }
    }
    // A wide screen: it used to stand 1.2 m inside the boundary, 7.8 m from the front, and the house filled the frame edge to edge.
    const desk = presetPose('street', wide, FOV, 1.6)
    expect(shows(desk, 1.6).width).toBeGreaterThanOrEqual(13.4 * STREET_MARGIN - 1e-6)
    expect(shows(desk, 1.6).above).toBeGreaterThanOrEqual((7 - EYE_HEIGHT) * STREET_MARGIN - 1e-6)
    expect(dist(desk)).toBeGreaterThan(13 - STREET_INSET)
    // Upright phone: back across the road, as far as it goes, and most of the front shows (it was 4 m of 13.4).
    const phone = presetPose('street', wide, FOV, 0.46)
    expect(dist(phone)).toBeGreaterThan(13 + STREET_REACH)
    expect(dist(phone)).toBeLessThanOrEqual(13 + STREET_REACH_UPRIGHT + 1e-6)
    expect(shows(phone, 0.46).width).toBeGreaterThanOrEqual(13.4 * STREET_MARGIN - 1e-6)
    // A wide screen never goes further than across the road, however wide the house.
    expect(dist(presetPose('street', { ...wide, width: 60 }, FOV, 1.6))).toBeCloseTo(13 + STREET_REACH, 6)
    // With bars over the top and bottom of the view, the open part shows less of the wide lens: it stands back further.
    expect(dist(presetPose('street', wide, FOV, 1.6, 0.7))).toBeGreaterThan(dist(desk))
    // A small house well back from the street still stands just inside the boundary, as before.
    const small = presetPose('street', { ...frame, streetEdge: 30, houseEdge: 3, width: 6, top: frame.target[1] - 1.5 + 3 }, FOV, 1.6)
    expect(dist(small)).toBeCloseTo(30 - STREET_INSET, 6)
    // It still stands on the street side at eye height, looking level or a touch down.
    expect(bearingOf(desk)).toBeCloseTo(wide.street, 6)
    expect(elevationOf(desk)).toBeGreaterThanOrEqual(0)
  })

  it('looking down from a street above the house, stands back until the front fits the lens it has there', () => {
    // The street 4 m above the floor: Street view looks down at the house, so the 3D view keeps
    // its own 40° lens, not the wide one it has looking level. Measured as if it had that, it
    // stood about 7 m from the garage door and saw a door and a strip of wall.
    const floor = frame.target[1] - 1.5
    const up: Frame = { ...frame, ground: () => floor + 4, streetEdge: 14, houseEdge: 5, width: 12.2, top: floor + 6 }
    const aspect = 1.9
    const p = presetPose('street', up, 40, aspect)
    // The lens the view will have there, and what it shows (levelLens: a picture height of 1).
    const o = offset(p)
    const lens = levelLens(toSpherical(o).phi, 40, 1)
    const v = Math.tan((lens.fov / 2) * DEG)
    const rise = 2 * v * lens.rise
    const len = Math.hypot(...o)
    const fwd: Vec3 = [-o[0] / len, -o[1] / len, -o[2] / len]
    const right: Vec3 = [-fwd[2], 0, fwd[0]].map(x => x / Math.hypot(fwd[0], fwd[2])) as Vec3
    const upv: Vec3 = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]]
    const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
    // The front of the house: the street is north (-z), its face 5 m that way from the middle.
    const z = frame.target[2] - 5
    for (const x of [frame.target[0] - 6.1, frame.target[0] + 6.1])
      for (const y of [floor, floor + 6]) {
        const d: Vec3 = [x - p.position[0], y - p.position[1], z - p.position[2]]
        const ahead = dot(d, fwd)
        expect(Math.abs(dot(d, right) / ahead)).toBeLessThanOrEqual(v * aspect)
        expect(dot(d, upv) / ahead).toBeLessThanOrEqual(v + rise)
        expect(dot(d, upv) / ahead).toBeGreaterThanOrEqual(-v + rise)
      }
    // It looks down at the house from eye height on the street side, no further than across the road.
    expect(p.position[1]).toBeCloseTo(floor + 4 + EYE_HEIGHT, 6)
    expect(p.target[1]).toBeLessThan(p.position[1])
    expect(Math.hypot(o[0], o[2])).toBeLessThanOrEqual(14 + STREET_REACH + 1e-6)
    expect(bearingOf(p)).toBeCloseTo(0, 6)
  })

  it('open framed on the house, not the block, from a little above and off square', () => {
    const p = presetPose('house', { ...frame, street: 90 }, FOV, 0.56)
    expect(p.target).toEqual(frame.target)
    expect(bearingOf(p)).toBeCloseTo(90 + HOUSE_TURN, 6)
    expect(elevationOf(p)).toBeCloseTo(HOUSE_ELEVATION, 6)
    expect(Math.hypot(...offset(p))).toBeCloseTo(fitDistance(frame.radius * 1.25, FOV, 0.56), 6)
    // Much closer than the rear view, which takes in the block around the house.
    expect(Math.hypot(...offset(p))).toBeLessThan(Math.hypot(...offset(presetPose('rear', frame, FOV, 0.56))))
  })

  it('look from the rear from the other side, a little higher, over the bank', () => {
    const p = presetPose('rear', { ...frame, street: 30 }, FOV, 1.6)
    expect(bearingOf(p)).toBeCloseTo(210, 6)
    expect(elevationOf(p)).toBeCloseTo(REAR_ELEVATION, 6)
  })

  it('look straight down from above with north at the top of the screen', () => {
    const p = presetPose('above', frame, FOV, 0.56)
    const [x, y, z] = offset(p)
    expect(x).toBe(0)
    expect(y).toBeGreaterThan(0)
    // A hair to the south (+z), so OrbitControls turns the screen's top to the north.
    expect(z).toBeGreaterThan(0)
    expect(z / y).toBeLessThan(0.01)
    expect(y).toBeCloseTo(fitDistance(frame.blockRadius * 1.02, FOV, 0.56), 6)
  })

  it('fit the same sphere whether the phone is upright or sideways', () => {
    // Upright, the narrow width sets the distance; sideways, the height does.
    expect(fitDistance(10, FOV, 0.5)).toBeGreaterThan(fitDistance(10, FOV, 2))
    const v = (FOV / 2) * DEG
    expect(fitDistance(10, FOV, 2)).toBeCloseTo(10 / Math.sin(v), 9)
  })

  it('widen the lens and lower the eye line only when looking level, and smoothly', () => {
    // From above, from the rear and the opening view: the view's own lens, nothing moved.
    for (const below of [90, 34, 28, 15]) expect(levelLens((90 - below) * DEG, FOV, 800)).toEqual({ fov: FOV, rise: 0 })
    // Level (Street view): wider, with the picture moved down so the house above the eye line shows.
    const level = levelLens(90 * DEG, FOV, 800)
    expect(level.fov).toBeCloseTo(LEVEL_FOV, 9)
    expect(level.rise).toBeCloseTo(800 * RISE_SHARE, 9)
    // In between it grows a little each degree, so orbiting never jumps.
    let last = levelLens(75 * DEG, FOV, 800)
    for (let phi = 75.5; phi <= 90; phi += 0.5) {
      const l = levelLens(phi * DEG, FOV, 800)
      expect(l.rise).toBeGreaterThanOrEqual(last.rise)
      expect(l.rise - last.rise).toBeLessThan(800 * RISE_SHARE * 0.08)
      expect(l.fov).toBeGreaterThanOrEqual(last.fov)
      last = l
    }
    // A lens already wider than that isn't narrowed.
    expect(levelLens(90 * DEG, 75, 800).fov).toBe(75)
  })
})

describe('north up', () => {
  it('turns the camera round its target to look north, keeping height and distance', () => {
    const p: Pose = { position: [30, 18, 10], target: [2, 1, -3] }
    const n = northUp(p)
    expect(n.target).toEqual(p.target)
    expect(bearingOf(n)).toBeCloseTo(180, 6)
    expect(Math.hypot(...offset(n))).toBeCloseTo(Math.hypot(...offset(p)), 9)
    expect(offset(n)[1]).toBeCloseTo(offset(p)[1], 9)
    // Looking north: the camera is south of its target.
    expect(toSpherical(offset(n)).theta).toBeCloseTo(0, 9)
  })
})

describe('the move between presets', () => {
  const a = presetPose('street', { ...frame, street: 350 }, FOV, 0.56)
  const b = presetPose('street', { ...frame, street: 20 }, FOV, 0.56)

  it('starts and ends on the poses', () => {
    const c = presetPose('above', frame, FOV, 0.56)
    close3(between(a, c, 0).position, a.position)
    close3(between(a, c, 1).position, c.position)
    close3(between(a, c, 1).target, c.target)
  })

  it('swings the short way round, past north, not the long way', () => {
    const mid = between(a, b, 0.5)
    expect(bearingOf(mid)).toBeLessThan(10)
    expect(bearingOf(mid) > 340 || bearingOf(mid) < 20).toBe(true)
    expect(shortestTurn(350 * DEG, 20 * DEG)).toBeCloseTo(30 * DEG, 9)
    expect(shortestTurn(20 * DEG, 350 * DEG)).toBeCloseTo(-30 * DEG, 9)
  })

  it('keeps its distance from the target on the way (arcs, never cuts through)', () => {
    for (const t of [0.2, 0.5, 0.8]) expect(Math.hypot(...offset(between(a, b, t)))).toBeCloseTo(Math.hypot(...offset(a)), 6)
  })

  it('takes longer for a bigger turn, but never long', () => {
    const near = moveDuration(a, b)
    const far = moveDuration(a, presetPose('rear', { ...frame, street: 350 }, FOV, 0.56))
    expect(near).toBeGreaterThanOrEqual(450)
    expect(far).toBeGreaterThan(near)
    expect(far).toBeLessThanOrEqual(900)
  })

  it('is skipped when the system asks for less motion (the view cuts to the preset)', () => {
    expect(lessMotion(q => ({ matches: q === '(prefers-reduced-motion: reduce)' }))).toBe(true)
    expect(lessMotion(() => ({ matches: false }))).toBe(false)
    // No matchMedia at all (tests, old browsers): the move plays as before.
    expect(lessMotion(undefined)).toBe(false)
  })
})

describe('the block’s edge towards the street', () => {
  it('is how far the boundary is along a bearing, from inside the block', () => {
    const square: [number, number][] = [
      [0, 0],
      [20, 0],
      [20, 30],
      [0, 30],
    ]
    expect(edgeDistance([10, 10], 0, square)).toBeCloseTo(20, 9)
    expect(edgeDistance([10, 10], 180, square)).toBeCloseTo(10, 9)
    expect(edgeDistance([10, 10], 90, square)).toBeCloseTo(10, 9)
    expect(edgeDistance([10, 10], 45, square)).toBeCloseTo(10 * Math.SQRT2, 9)
  })
})

describe('the street side', () => {
  // 40 m deep, 20 m wide: the long sides face east and west.
  const rect: [number, number][] = [
    [0, 0],
    [20, 0],
    [20, 40],
    [0, 40],
  ]

  it('works out the bearing out of each side, either way round', () => {
    const out = edgeNormals(rect).map(e => Math.round(e.bearing))
    expect(out).toEqual([180, 90, 0, 270])
    expect(
      edgeNormals([...rect].reverse())
        .map(e => Math.round(e.bearing))
        .sort((x, y) => x - y),
    ).toEqual([0, 90, 180, 270])
  })

  it('is the low side until picked, square to the block', () => {
    // The block falls a little east of north: the street is the north side.
    expect(streetBearing(rect, 15)).toBeCloseTo(0, 9)
    expect(streetBearing(rect, 170)).toBeCloseTo(180, 9)
  })

  it('is the side picked by hand', () => {
    expect(streetBearing(rect, 15, 'W')).toBeCloseTo(270, 9)
    expect(streetBearing(rect, 15, 'E')).toBeCloseTo(90, 9)
    expect(streetBearing(rect, 15, 'S')).toBeCloseTo(180, 9)
  })

  it('says the bearing in words', () => {
    expect(bearingName(0)).toBe('north')
    expect(bearingName(44)).toBe('north-east')
    expect(bearingName(-90)).toBe('west')
    expect(bearingName(359)).toBe('north')
    // Any angle, past a full turn or negative, as an atan2 gives it.
    expect(bearingName(405)).toBe('north-east')
    expect(bearingName(-170)).toBe('south')
    expect(bearingShort(-135)).toBe('SW')
  })

  it('frames the house on the synthetic block, looking from its low (north) side', () => {
    const { survey, terrain } = loadBlock()
    const plan = house()
    const f = siteFrame(plan, survey, terrain, 0, 1)
    expect(bearingName(f.street)).toBe('north')
    expect(f.radius).toBeGreaterThan(5)
    expect(f.blockRadius).toBeCloseTo(25, 6)
    // The house's middle, 1.5 m above its floor.
    expect(f.target[1]).toBeCloseTo(28.6 + 1.5, 6)
    // With the plan's street side set (the checks' front edge), it looks from there.
    expect(siteFrame(withStreetSide(plan, survey.boundary, 'E'), survey, terrain, 0, 1).street).toBeCloseTo(90, 6)
    // Before there is a house it frames the block.
    expect(siteFrame(null, survey, terrain, 0, 1).radius).toBeCloseTo(25, 6)
    // Street view stands just inside the north boundary: how far it and the house's front are from the house's middle.
    expect(f.streetEdge).toBeCloseTo(21, 6)
    expect(f.houseEdge).toBeCloseTo(4, 6)
    // How wide the house is from the street and its top, which Street view stands back to fit (here the walls' tops: no roof).
    expect(f.width).toBeGreaterThan(5)
    expect(f.top).toBeGreaterThan(f.target[1])
    const p = presetPose('street', f, FOV, 1.5)
    expect(Math.hypot(offset(p)[0], offset(p)[2])).toBeCloseTo(21 - STREET_INSET, 6)
  })
})

describe('remembering the camera', () => {
  const pose: Pose = { position: [10.12345, 20, -30], target: [1, 2, 3] }

  it('keeps it for each project, rounded to the millimetre, with the Top of view it was left under', () => {
    const s = memory()
    savePose('a', pose, 15, s)
    expect(loadPose('a', s)).toEqual({ position: [10.123, 20, -30], target: [1, 2, 3], up: 15 })
    expect(loadPose('b', s)).toBeNull()
    savePose('b', pose, undefined, s)
    expect(loadPose('b', s)).toEqual({ position: [10.123, 20, -30], target: [1, 2, 3] })
  })

  it('forgets it on Reset', () => {
    const s = memory()
    savePose('a', pose, 0, s)
    forgetPose('a', s)
    expect(loadPose('a', s)).toBeNull()
  })

  it('ignores anything broken, and storage that throws', () => {
    const s = memory()
    s.setItem('camera-v1:a', '{nonsense')
    expect(loadPose('a', s)).toBeNull()
    s.setItem('camera-v1:a', JSON.stringify({ position: [1, 2], target: [0, 0, 0] }))
    expect(loadPose('a', s)).toBeNull()
    s.setItem('camera-v1:a', JSON.stringify({ position: [1, 2, null], target: [0, 0, 0] }))
    expect(loadPose('a', s)).toBeNull()
    const throws = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('full')
      },
      removeItem: () => {
        throw new Error('blocked')
      },
    }
    expect(loadPose('a', throws)).toBeNull()
    expect(() => savePose('a', pose, 0, throws)).not.toThrow()
    expect(() => forgetPose('a', throws)).not.toThrow()
    expect(loadPose('a', null)).toBeNull()
  })

  it('keeps the street side picked for each project', () => {
    const s = memory()
    expect(loadStreetSide('a', s)).toBe('auto')
    saveStreetSide('a', 'W', s)
    expect(loadStreetSide('a', s)).toBe('W')
    expect(loadStreetSide('b', s)).toBe('auto')
    s.setItem('street-side-v1:b', 'up')
    expect(loadStreetSide('b', s)).toBe('auto')
  })

  it('tells projects apart by their survey before they have an id', () => {
    const a = projectKey({ fileName: 'survey.dxf', dxfText: 'one\ntwo' })
    expect(projectKey({ fileName: 'survey.dxf', dxfText: 'one\ntwo' })).toBe(a)
    expect(projectKey({ fileName: 'survey.dxf', dxfText: 'one\nthree' })).not.toBe(a)
    expect(projectKey({ fileName: 'other.dxf', dxfText: 'one\ntwo' })).not.toBe(a)
  })
})

describe('the level read off the ground', () => {
  it('says whether the ground there is natural, cut or filled', () => {
    expect(pinLabel(0)).toBe('Natural ground')
    expect(pinLabel(0.015)).toBe('Natural ground')
    expect(pinLabel(-0.42)).toBe('Finished ground · 0.42 m cut')
    expect(pinLabel(1.2)).toBe('Finished ground · 1.20 m fill')
  })
})
