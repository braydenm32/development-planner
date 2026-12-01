// The paper and scale choices of Share › Plans, apart from the sheets themselves (./plans.ts) so
// what only reads or saves the choice (the project's preferences) doesn't bring the sheets with it.

export type Paper = 'A3' | 'A4'

/** The scale choices for the floor and roof plans in Share › Plans. */
export type FloorScale = 'auto' | 50 | 100 | 200
export const FLOOR_SCALES: readonly FloorScale[] = ['auto', 50, 100, 200]
/** A saved choice read back: anything else is Auto. */
export const floorScaleOf = (v: unknown): FloorScale => (v === 50 || v === 100 || v === 200 ? v : 'auto')
