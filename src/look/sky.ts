// The sky behind the 3D view and the haze towards its horizon, matched to the light: a soft
// daytime blue usually, warmer near the horizon while the sun study has the sun low, and dusk
// once it has set. Plain maths here; SceneLook paints it.

export interface SkyColours {
  zenith: string
  horizon: string
  /** Below the horizon (seen past the block's edge): a muted ground colour. */
  below: string
}

type RGB = [number, number, number]

const DAY: SkyColours = { zenith: '#8fb4d9', horizon: '#e9eff4', below: '#dcdcd6' }
const LOW: SkyColours = { zenith: '#7f9fc6', horizon: '#f2d6b8', below: '#cfc6b8' }
const DUSK: SkyColours = { zenith: '#2c3a55', horizon: '#6d6f86', below: '#4a4a52' }

const hex = (c: string): RGB => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)) as RGB
const css = (c: RGB) => `#${c.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`
const mix = (a: string, b: string, t: number) => {
  const x = hex(a)
  const y = hex(b)
  return css([0, 1, 2].map(i => x[i] + (y[i] - x[i]) * t) as RGB)
}
const blend = (a: SkyColours, b: SkyColours, t: number): SkyColours => ({ zenith: mix(a.zenith, b.zenith, t), horizon: mix(a.horizon, b.horizon, t), below: mix(a.below, b.below, t) })

/** The sky for the sun this many degrees above the horizon; null for the fixed light (the sun study off). */
export function skyColours(elevation: number | null): SkyColours {
  if (elevation === null) return DAY
  if (elevation <= -4) return DUSK
  // Setting: dusk to a low sun over the last few degrees.
  if (elevation < 2) return blend(DUSK, LOW, (elevation + 4) / 6)
  // Rising: a low warm sky to day by 25°.
  return blend(LOW, DAY, Math.min(1, (elevation - 2) / 23))
}

/** Haze: none near the block, fading into the horizon well past it. Distances in metres. */
export function fogRange(span: number): [number, number] {
  return [span * 2.5, span * 9]
}

/** How bright the scene's light is overall, so the picture doesn't brighten past day as the sky dims. */
export function skyLight(elevation: number | null): number {
  if (elevation === null) return 1
  return Math.max(0.25, Math.min(1, (elevation + 4) / 20))
}
