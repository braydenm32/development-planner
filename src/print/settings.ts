// The 3D print's settings and their defaults, apart from the model builder (./build.ts) so what
// only reads or saves them (the project's preferences) doesn't bring the builder with it.

/** Print settings; every length here is in millimetres on the printed model. */
export interface PrintSettings {
  /** The model is 1:scale. */
  scale: number
  /** Thinnest wall, post or roof edge worth printing. Never less than two lines of plastic (`line`). */
  minFeature: number
  /**
   * The width of one line of plastic from the printer: its nozzle, near enough. Nothing in the
   * model is left narrower than two of them side by side (two perimeters), which is the least
   * that prints as a solid wall rather than a single thread.
   */
  line: number
  /** Gap left between parts that fit together. */
  clearance: number
  /** How far parts key into each other. */
  key: number
  /** Solid base under the lowest point of the ground. */
  base: number
  /** Printer bed size. */
  bedX: number
  bedY: number
  /** Cut the terrain, and any floor or roof, into pieces when it is bigger than the bed. */
  tiles: boolean
  /** Stand the furniture on the floor of its level. */
  furniture: boolean
  /** Put trees, sheds and fences from Site features on the terrain. */
  siteFeatures: boolean
  /** The terrain: the whole block, or the ground around the house out to `margin`. */
  terrain: 'block' | 'house'
  /** How far the terrain reaches past the house, around the house (m, on the ground). */
  margin: number
  /** Hollow the terrain from underneath, in pockets that bridge without supports. */
  hollow: boolean
}

/**
 * The nozzle everything started at before new projects started at the usual 0.4 mm. A project, or a
 * browser's print choices, saved with no nozzle of its own was made with this one, and keeps it.
 */
export const OLD_LINE = 0.2

export const DEFAULT_PRINT: PrintSettings = {
  scale: 100,
  minFeature: 1.2,
  line: 0.4,
  clearance: 0.2,
  key: 1.2,
  base: 3,
  bedX: 225,
  bedY: 225,
  tiles: true,
  furniture: false,
  siteFeatures: false,
  terrain: 'block',
  margin: 5,
  hollow: true,
}

/** The least width that prints as a solid wall: two lines of plastic side by side (mm). */
export const leastWidth = (s: Pick<PrintSettings, 'line'>): number => 2 * (s.line > 0 ? s.line : OLD_LINE)

/** The thinnest wall or post as printed (mm): what was asked for, and never less than two lines. */
export const thinnest = (s: Pick<PrintSettings, 'line' | 'minFeature'>): number => Math.max(s.minFeature, leastWidth(s))

/**
 * The bed before it was 225 × 225 mm was 220 × 220. Settings are saved whole, so a project or
 * browser that kept 220 × 220 kept the old default rather than a bed someone typed: it reads as
 * today's default.
 */
export function withCurrentBed(s: PrintSettings): PrintSettings {
  return s.bedX === 220 && s.bedY === 220 ? { ...s, bedX: DEFAULT_PRINT.bedX, bedY: DEFAULT_PRINT.bedY } : s
}
