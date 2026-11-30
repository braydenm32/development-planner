// Each level's floor against the natural ground under it, for Design › Ground › Place: on a split level
// every level sits on its own part of the block, so one "ground floor level" says too little. And
// the level a new house's first floor starts at: the mean ground under its first walls.

import type { Survey } from '../lib/survey'
import type { Heightfield } from '../lib/terrain'
import { signedArea, type Vec2 } from '../lib/geom'
import { buildingOutline, offsetPolygon, planarFaces } from './geometry'
import { groundRange } from './groundOverlay'
import { startingSlabFloor } from './builderDefaults'
import { levelOnPad } from './floorTypes'
import { earthworksOf, fflForGroundRL, floorRL, houseWalls, slabBedOf, sortedLevels, toSite, wallLength, type Plan, type Wall } from './model'

export interface LevelGround {
  id: string
  name: string
  /** The level's floor RL. */
  floor: number
  /** The lowest and highest natural ground under its outline; null before it has walls round a floor. */
  ground: { min: number; max: number } | null
}

/** Every level, lowest first, with its floor and the natural ground under it. */
export function levelGrounds(plan: Plan, origin: Vec2, natural: Heightfield): LevelGround[] {
  return sortedLevels(plan).map(l => {
    const rings = buildingOutline(planarFaces(houseWalls(plan.walls.filter(w => w.level === l.id)))).outlines
    let ground: LevelGround['ground'] = null
    for (const r of rings) {
      const g = groundRange(r, plan.placement, origin, natural)
      if (g) ground = ground ? { min: Math.min(ground.min, g.min), max: Math.max(ground.max, g.max) } : g
    }
    return { id: l.id, name: l.name, floor: floorRL(plan, l.id), ground }
  })
}

/** The mean natural ground along some walls, sampled every half metre or so; null with none on the block. */
export function meanGroundUnder(walls: Pick<Wall, 'a' | 'b'>[], plan: Plan, survey: Pick<Survey, 'origin'>, natural: Heightfield): number | null {
  return groundUnderWalls(walls, plan, survey, natural)?.mean ?? null
}

/** The mean and the lowest natural ground along some walls, sampled every half metre or so; null with none on the block. */
export function groundUnderWalls(walls: Pick<Wall, 'a' | 'b'>[], plan: Plan, survey: Pick<Survey, 'origin'>, natural: Heightfield): { mean: number; min: number } | null {
  let sum = 0
  let n = 0
  let min = Infinity
  for (const w of walls) {
    const steps = Math.max(1, Math.ceil(wallLength(w) / 0.5))
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const p = toSite([w.a[0] + (w.b[0] - w.a[0]) * t, w.a[1] + (w.b[1] - w.a[1]) * t], plan.placement, survey.origin)
      const z = natural.sample(p[0], p[1])
      if (!Number.isFinite(z)) continue
      sum += z
      n++
      min = Math.min(min, z)
    }
  }
  return n ? { mean: sum / n, min } : null
}

/**
 * Where a house's lowest floor starts, from the natural ground under its walls: the mean ground,
 * and for a slab on ground no lower than keeps its pad out of a dish (startingSlabFloor). Null with
 * no ground under them.
 */
export function startingFloorRL(plan: Plan, walls: Pick<Wall, 'a' | 'b'>[], survey: Pick<Survey, 'origin'>, natural: Heightfield): number | null {
  const g = groundUnderWalls(walls, plan, survey, natural)
  if (!g) return null
  const lowest = sortedLevels(plan)[0]?.id
  if (lowest === undefined || !levelOnPad(plan, lowest)) return Math.round(g.mean * 20) / 20
  return startingSlabFloor(g.mean, g.min, slabBedOf(plan, lowest))
}

/**
 * A house's first walls: the plan had none before this run of walls and has some now. Its floor
 * goes to the mean ground under them (to 50 mm), so a new house starts sitting on its ground, not
 * stuck out over the low side or dug into the high side; a slab no lower than keeps it out of a
 * dish (startingFloorRL). Null when nothing should change.
 */
/** `raised`: the floor is above the mean ground, to keep the slab's pad out of a dish. */
export function firstFloorPlan(before: Plan, now: Plan, survey: Pick<Survey, 'origin'>, natural: Heightfield): { plan: Plan; rl: number; raised: boolean } | null {
  if (houseWalls(before.walls).length || !houseWalls(now.walls).length) return null
  const lowest = sortedLevels(now)[0]?.id
  const walls = houseWalls(now.walls).filter(w => w.level === lowest)
  const rl = startingFloorRL(now, walls, survey, natural)
  if (rl === null) return null
  if (Math.abs(rl - floorRL(now)) < 0.005) return null
  const mean = meanGroundUnder(walls, now, survey, natural)
  const raised = mean !== null && rl > Math.round(mean * 20) / 20 + 0.001
  return { plan: { ...now, placement: { ...now.placement, ffl: fflForGroundRL(now, rl) } }, rl, raised }
}

/** How far out past the level area round a slab the ground is read for a dish (m). */
const DISH_READ = 0.5

/** The ground round the slab is this much above its pad everywhere before it's a dish (m). */
const DISH_RISE = 0.05

/**
 * Whether the house's lowest slab sits in a dish (CE-04): the finished ground just past the level
 * area round it is above the pad on every side, so rain that runs off the roof and the ground has
 * nowhere to go but against the slab. With `rise` the least it rises anywhere round it, and `floor`
 * the RL its floor would need for its pad to be at the lowest natural ground there. Null when it
 * isn't (the ground falls away somewhere), or the lowest level isn't a slab.
 */
export function slabDish(plan: Plan, origin: Vec2, natural: Heightfield, finished: Heightfield): { rise: number; floor: number } | null {
  const lowest = sortedLevels(plan)[0]?.id
  if (lowest === undefined || !levelOnPad(plan, lowest)) return null
  const rings = buildingOutline(planarFaces(houseWalls(plan.walls.filter(w => w.level === lowest)))).outlines
  if (!rings.length) return null
  const bed = slabBedOf(plan, lowest)
  const pad = floorRL(plan, lowest) - bed
  const out = earthworksOf(plan).margin + DISH_READ
  let least = Infinity
  let lowNatural = Infinity
  for (const r of rings) {
    const ring = offsetPolygon(r, r.map(() => (signedArea(r) > 0 ? -out : out)))
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]
      const b = ring[(i + 1) % ring.length]
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5))
      for (let k = 0; k < n; k++) {
        const p = toSite([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n], plan.placement, origin)
        const f = finished.sample(p[0], p[1])
        const g = natural.sample(p[0], p[1])
        if (Number.isFinite(f)) least = Math.min(least, f - pad)
        if (Number.isFinite(g)) lowNatural = Math.min(lowNatural, g)
      }
    }
  }
  if (!Number.isFinite(least) || least <= DISH_RISE) return null
  return { rise: least, floor: Math.ceil((lowNatural + bed) * 20 - 1e-6) / 20 }
}
