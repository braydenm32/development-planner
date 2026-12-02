// Older plans: retaining walls all the way round the house, as "Retain the edges" added them (now
// each thing's edge choice, src/plan/edges.ts; such a plan keeps them as drawn walls when it opens).
// For tests that build such a plan: the app no longer adds these walls.

import { pointInPolygon, signedArea, type Vec2 } from '../../lib/geom'
import { levelBuildsAs, levelOnPad } from '../floorTypes'
import { buildingOutline, offsetPolygon, planarFaces } from '../geometry'
import { floorRL, isRetaining, newId, sortedLevels, type Plan, type Wall } from '../model'

type EdgeWall = Pick<Wall, 'level' | 'a' | 'b' | 'thickness' | 'kind'>

/** How thick the walls are (m). */
const THICKNESS = 0.2

/** Two points closer than this are the same corner (m). */
const SAME = 0.02

/** Floors closer in level than this meet without a step that needs a wall (m). */
const SAME_LEVEL = 0.15

/** The walls that retain a ring's edges: centred half their thickness outside it, so their inner face is its edge. */
function edgeWalls(ring: Vec2[], level: string): EdgeWall[] {
  if (ring.length < 3) return []
  // offsetPolygon moves each edge to its left; outward is the left of a clockwise ring.
  const out = signedArea(ring) < 0 ? THICKNESS / 2 : -THICKNESS / 2
  const line = offsetPolygon(ring, ring.map(() => out))
  const walls: EdgeWall[] = []
  for (let i = 0; i < line.length; i++) {
    const a = line[i]
    const b = line[(i + 1) % line.length]
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.01) continue
    walls.push({ level, a: [a[0], a[1]], b: [b[0], b[1]], thickness: THICKNESS, kind: 'retaining' })
  }
  return walls
}

/**
 * The house's outline on each level built on the ground (not framed over another), with the
 * walls its edges need. An edge shared with another such level's outline is inside the house:
 * left out where the two floors are level with each other (or the other one is lower, whose own
 * edge is the one that counts), and kept where the other is a higher slab on the ground, since
 * that edge is the step between the two pads and holds the upper one's ground.
 */
export function houseEdgeWalls(plan: Plan): EdgeWall[] {
  const levels = sortedLevels(plan).filter(l => levelBuildsAs(plan, l.id) !== 'framed')
  const outlines = new Map(levels.map(l => [l.id, buildingOutline(planarFaces(plan.walls.filter(w => w.level === l.id))).outlines]))
  const out: EdgeWall[] = []
  for (const l of levels) {
    const others = levels.filter(o => o.id !== l.id)
    for (const ring of outlines.get(l.id) ?? []) {
      for (const w of edgeWalls(ring, l.id)) {
        const mid: Vec2 = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2]
        const beside = others.filter(o => (outlines.get(o.id) ?? []).some(r => pointInPolygon(mid[0], mid[1], r)))
        const step = levelOnPad(plan, l.id) && beside.length > 0 && beside.every(o => levelOnPad(plan, o.id) && floorRL(plan, o.id) - floorRL(plan, l.id) >= SAME_LEVEL)
        if (beside.length && !step) continue
        out.push(w)
      }
    }
  }
  return out
}

const near = (p: Vec2, q: Vec2) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= SAME

/** Is there already a retaining wall along this one, on its level? */
const hasWall = (plan: Plan, w: Pick<Wall, 'level' | 'a' | 'b'>) =>
  plan.walls.some(x => isRetaining(x) && x.level === w.level && ((near(x.a, w.a) && near(x.b, w.b)) || (near(x.a, w.b) && near(x.b, w.a))))

/** Add whichever of `walls` the plan doesn't have yet. */
export function addEdgeWalls(plan: Plan, walls: EdgeWall[]): Plan {
  const add: Wall[] = walls.filter(w => !hasWall(plan, w)).map(w => ({ ...w, id: newId('wall') }))
  return add.length ? { ...plan, walls: [...plan.walls, ...add] } : plan
}
