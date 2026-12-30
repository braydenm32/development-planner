// The plan editor with its canvases switched off (localStorage 'plan-canvas' = 'off', src/plancanvas/switch.ts):
// everything its own tests hold with them on is held with the plan all SVG, as it is exported and printed.

import { setPlanCanvas } from '../../plancanvas/switch'

setPlanCanvas(false)

await import('./planMoves.test')
await import('./planDrags.test')
await import('./planPress.test')
await import('./planGlide.test')
await import('./oneUpdate.test')
