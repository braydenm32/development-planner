// The heat map's colours: how good a spot is, from red (poor) through amber to green (good).

/** Shades from poor to good: the heat map paints each spot in the nearest. */
export const HEAT_SHADES = 8

/** The colour of a shade, red (0) through amber to green (HEAT_SHADES - 1). */
export const heatColour = (k: number) => `hsl(${Math.round((120 * k) / (HEAT_SHADES - 1))} 70% 42%)`

/** Which shade a score gets, against the block's lowest and highest. */
export function heatShade(score: number, min: number, max: number): number {
  if (max - min < 1e-6) return HEAT_SHADES - 1
  return Math.min(HEAT_SHADES - 1, Math.max(0, Math.round(((score - min) / (max - min)) * (HEAT_SHADES - 1))))
}
