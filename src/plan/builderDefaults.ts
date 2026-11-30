// The builder's defaults for the earthworks: what a builder would start a house on a sloping block
// with, before anyone changes a setting. Each is one constant, so a later change flips it here and
// everything that reads it follows. A project that saved its own value keeps it: these only fill in
// what a plan doesn't say (earthworksOf in ./model.ts reads a saved value first).

/**
 * Level ground past the edges of a slab before a batter starts (m): room for formwork, edge beams,
 * scaffold and a drain at the toe of a cut, and for the ground to fall away from the house.
 */
export const LEVEL_AREA_PAST_SLAB = 1

/**
 * The most ground a wall the app proposes holds back as concrete sleepers between steel posts (m).
 * Above this it proposes reinforced concrete block. Walls against the house stay block.
 */
export const SLEEPER_MAX_RETAINED = 1

/** Dug earth takes up about this much more room once it's loose in a truck (×). */
export const BULKING = 1.25

/**
 * The steepest fill batter offered, as metres across for each metre up: compacted fill no steeper
 * than 1 in 2 (NCC Housing Provisions Part 3.2). A plan saved with a steeper one keeps it, flagged.
 */
export const STEEPEST_FILL_BATTER = 2

/** A batter this flat or flatter can be mown (metres across for each metre up). */
export const MOWABLE_BATTER = 3

/** Wall thicknesses as the presets have them (src/plan/model.ts WALL_PRESETS): sleepers and block (m). */
export const SLEEPER_WALL_THICKNESS = 0.15
export const BLOCK_WALL_THICKNESS = 0.2

/** How thick a retaining wall the app proposes is, for the ground it holds back: sleepers up to SLEEPER_MAX_RETAINED, block above. */
export const proposedWallThickness = (retained: number) => (retained <= SLEEPER_MAX_RETAINED ? SLEEPER_WALL_THICKNESS : BLOCK_WALL_THICKNESS)

/**
 * Topsoil a builder strips off the ground the works disturb before levelling it (m): it can't go
 * back as fill under a house, so it's stockpiled and spread back on the garden (or carted away).
 */
export const TOPSOIL_STRIP = 0.1

/** Earth dug out, as it fills a truck: the in-ground volume bulked up (m³). */
export const looseVolume = (inGround: number) => inGround * BULKING

/**
 * Where a new house's slab floor starts: at the mean ground under its walls, but never so low that
 * its pad (the slab's bed below the floor) is dug below the lowest ground round it. On a flat block
 * that puts the slab edge its bed above the ground, with the ground falling away from the house,
 * not sunk with its floor at the ground in a dish that holds water (CE-04). On a slope the mean wins.
 * To 50 mm, rounded up where the pad decides it.
 */
export function startingSlabFloor(mean: number, lowest: number, bed: number): number {
  const byMean = Math.round(mean * 20) / 20
  const byPad = Math.ceil((lowest + bed) * 20 - 1e-6) / 20
  return Math.max(byMean, byPad)
}
