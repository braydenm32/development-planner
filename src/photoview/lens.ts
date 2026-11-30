// A photo's lens angle from what the photo says about itself: sums with no 3D engine behind them,
// so reading a photo in (./load.ts) doesn't bring the engine along. (./camera.ts hands them on.)

const D = Math.PI / 180

/** A normal phone's main lens, about 65° across its long side, when the photo doesn't say. */
export const PHONE_FOV_LONG = 65

/** The lens angle across a photo `w` × `h` px from its 35 mm-equivalent focal length (which is by the frame's diagonal). */
export function fovFromFocal35(focal35: number, w: number, h: number): number {
  const tanHalfDiag = Math.hypot(36, 24) / 2 / focal35
  return (2 * Math.atan((tanHalfDiag * w) / Math.hypot(w, h))) / D
}

/** A normal phone lens's angle across a photo `w` × `h` px: PHONE_FOV_LONG across its long side. */
export function phoneFov(w: number, h: number): number {
  const tanLong = Math.tan((PHONE_FOV_LONG * D) / 2)
  return (2 * Math.atan((tanLong * w) / Math.max(w, h))) / D
}
