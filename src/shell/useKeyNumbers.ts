// The numbers the summary strip and the Overview show. Every one comes from the same helper
// as the panel that is its home (CALM 8), so a number reads the same wherever it appears.

import { useMemo } from 'react'
import { usePlacementInfo, useRetainingWalls } from '../components/planNumbers'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { balancingShift } from '../lib/earthworks'
import { needsEngineer } from '../checks/engineer'
import { boundaryCrossings } from '../grading/counted'
import { deepestCutFill } from '../grading/deepest'
import { balanceStatus, type BalanceKind } from '../grading/balanceStatus'
import { balancedRL as balanceTo, buildingHeight, crossedBoundaries, levelSummaries, roomsTotal, roofAboveGround, type PlacementInfo } from '../plan/keyNumbers'
import { housePadRL } from '../plan/platforms'
import { floorRL, isRetaining, slabBedOf, sortedLevels, type Plan, type Roof } from '../plan/model'
import { roofGeometry } from '../plan/roof'
import { useSettledPlan } from '../plan/settled'
import type { Earth } from '../plan/useEarthworks'
import type { SunFacts } from '../sun/facts'
import { useSunFacts } from '../sun/useSun'
import { roofEavesRL } from '../plan/roofline'
import { impliedTotals, impliedWalls, type ImpliedTotals } from '../grading/implied'

export interface KeyNumbers {
  /** Each level's floor area (outside of walls), lowest first. */
  levels: { id: string; name: string; area: number; roomsTotal: number; rooms: number }[]
  /** All levels' floor areas together; null before any walls enclose a floor. */
  floorArea: number | null
  /**
   * Levels whose walls are drawn but don't close round a floor (a gap in the outside walls), by
   * id: there is no floor area for them, and the strip says why rather than dropping the number.
   */
  open?: string[]
  /** The ground floor's RL. */
  ffl: number
  /** Every level's floor RL, lowest first: a split-level house has more than one floor level. */
  floors: { id: string; name: string; rl: number }[]
  earth: {
    cut: number
    fill: number
    /** Cut less fill: more than zero is soil to take away. */
    net: number
    pad: number
    deepestCut: number
    deepestFill: number
    /** Where Balance would put the floor, to the 10 mm it sets; null when it can't. */
    balancedRL: number | null
    /** Balance would move the floor by more than the slab's own bed accounts for, and the design doesn't mean to. */
    outOfBalance: boolean
    /** The earth left over is no more than the slab's own bed (balanceStatus's 'bed'): said plainly, never as a warning. */
    bedOnly: boolean
    /** How cut and fill stand (src/grading/balanceStatus.ts): about balanced, the slab's bed, or earth to take away or bring in. */
    balance: BalanceKind
    /** The depth dug under a slab on ground (m). */
    slabBed: number
  } | null
  /**
   * The retaining walls: the drawn ones, and with them the walls the earthworks imply (vertical
   * edges, src/grading/implied.ts) while those are counted. `maxHeight` and `engineer` take in both;
   * `impliedTallest` says the tallest is an implied one.
   */
  retaining: { count: number; length: number; maxHeight: number; face: number; engineer: boolean; implied?: ImpliedTotals | null; impliedTallest?: boolean } | null
  /**
   * Building height: the highest point of the roofs and the walls above the natural ground, the
   * same measure Review › Checks and Design › Sections give (buildingHeight). Null with no house.
   */
  height?: number | null
  /** The roof that rises highest above the ground. */
  roof: RoofNumbers | null
  /** Every roof that builds, highest first. */
  roofs: RoofNumbers[]
  /** All the roofs' areas together (their sloping surface); 0 with none. */
  roofArea: number
  /** Sides of the block the batters run into, in words: "the north and east boundaries", "all four boundaries"; null when none. */
  batters: string | null
  placement: PlacementInfo | null
  /** Winter sun to the living areas and the shadow over the boundary, on 21 June. */
  sun?: SunFacts | null
}

export interface RoofNumbers {
  roof: Roof
  /** The most it rises above the natural ground under it. */
  height: number
  /** RL of its highest point. */
  top: number
  area: number
}

export function useKeyNumbers(live: Plan, survey: Survey, terrain: Terrain, earth: Earth | null): KeyNumbers {
  // A beat behind a drag, and with the earthworks that belong to it (src/plan/settled.ts).
  const plan = useSettledPlan(live)
  const summary = useMemo(() => levelSummaries(plan), [plan])
  const walls = useRetainingWalls(plan, survey, terrain, earth)
  const implied = useMemo(() => impliedTotals(impliedWalls(survey, earth)), [survey, earth])
  const placement = usePlacementInfo(plan, survey, terrain)
  const sun = useSunFacts(plan, survey, terrain, earth)
  const ffl = floorRL(plan)
  // Balance searches for the level where cut and fill are equal; only redo it when the earthworks change.
  const shift = useMemo(() => (earth && earth.platforms.length > 0 ? balancingShift(earth.prep) : null), [earth])
  // As Cut and fill and Versions give it: never shallower than the wall that holds it.
  const deepest = useMemo(() => (earth && earth.platforms.length > 0 ? deepestCutFill(plan, survey, earth) : null), [plan, survey, earth])
  const balancedRL = balanceTo(ffl, shift)
  const roofs = useMemo(() => {
    const out: RoofNumbers[] = []
    for (const r of plan.roofs) {
      const g = roofGeometry(r)
      if (g.error) continue
      const base = roofEavesRL(plan, r)
      out.push({ roof: r, height: roofAboveGround(plan, r, g, survey, terrain), top: base + g.height, area: g.area })
    }
    return out.sort((a, b) => b.height - a.height)
  }, [plan, survey, terrain])
  const height = useMemo(() => buildingHeight(plan, survey, terrain), [plan, survey, terrain])
  const floors = useMemo(() => sortedLevels(plan).map(l => ({ id: l.id, name: l.name, rl: floorRL(plan, l.id) })), [plan])

  return useMemo(() => {
    const levels = summary.map(s => ({
      id: s.level.id,
      name: s.level.name,
      area: s.gross.area,
      roomsTotal: roomsTotal(s.rooms),
      rooms: s.rooms.length,
    }))
    const total = levels.reduce((t, l) => t + l.area, 0)
    const open = levels.filter(l => l.area <= 0 && plan.walls.some(w => w.level === l.id && !isRetaining(w))).map(l => l.id)
    const r = earth?.result
    const hasEarth = !!r && !!earth && earth.platforms.length > 0
    // By volume, the one rule Design › Ground › Cut and fill uses too (src/grading/balanceStatus.ts).
    const status = hasEarth ? balanceStatus(plan, earth.prep, r) : null
    const bedOnly = status?.kind === 'bed'
    return {
      levels,
      floorArea: total > 0 ? total : null,
      open,
      ffl,
      floors,
      earth: hasEarth
        ? {
            cut: r.cut,
            fill: r.fill,
            net: r.cut - r.fill,
            pad: housePadRL(plan),
            deepestCut: deepest?.cut ?? r.maxCut,
            deepestFill: deepest?.fill ?? r.maxFill,
            balancedRL,
            // A design that cuts or fills on purpose said so: the chip stays quiet. So does the slab's own bed.
            outOfBalance: !!status?.out,
            bedOnly,
            balance: status!.kind,
            slabBed: slabBedOf(plan),
          }
        : null,
      retaining:
        walls.length || implied
          ? {
              count: walls.length,
              length: walls.reduce((t, w) => t + w.length, 0),
              maxHeight: Math.max(0, ...walls.map(w => w.maxHeight), implied?.maxHeight ?? 0),
              face: walls.reduce((t, w) => t + w.faceArea, 0),
              engineer: walls.some(w => needsEngineer(w.maxHeight)) || !!implied?.engineer,
              implied,
              impliedTallest: !!implied && implied.maxHeight > Math.max(0, ...walls.map(w => w.maxHeight)),
            }
          : null,
      height: height > 0 ? height : null,
      roof: roofs[0] ?? null,
      roofs,
      // Each roof as it is shown, to 0.1 m², so the total is the sum of the rows under it, as Costs prices it (LF-21).
      roofArea: Math.round(roofs.reduce((t, r) => t + Math.round(r.area * 10), 0)) / 10,
      // As the checks count them: a driveway meeting the street, or a pool's dig, isn't a warning (src/grading/counted.ts).
      batters: hasEarth ? crossedBoundaries(boundaryCrossings(plan, earth, survey).counted, survey) : null,
      placement,
      sun,
    }
  }, [plan, summary, earth, deepest, ffl, floors, balancedRL, walls, implied, roofs, height, survey, placement, sun])
}
