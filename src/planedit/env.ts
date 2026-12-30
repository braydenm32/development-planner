// What the plan editor's handlers and drawings all go by, in one bundle, made afresh each time the plan
// is drawn (src/components/PlanEditor.tsx).

import type { Aim } from './aim'
import type { PlanHandles } from './handles'
import type { PlanSymbols } from './symbols'
import type { Drafting } from './useDraft'
import type { Hand } from './useHand'
import type { PlanScene } from './usePlanScene'
import type { PlanState } from './usePlanState'
import type { PlanTools } from './usePlanTools'
import type { PlanScreen } from './useViewport'
import type { WallRun } from './useWallRun'

/** Whether things in the plan that haven't changed themselves would be drawn just the same in these two: the view and what is picked are as they were. */
export const sameLook = (a: PlanEnv, b: PlanEnv) =>
  a === b || (a.screen.viewSig === b.screen.viewSig && a.now.selection === b.now.selection && a.now.extra === b.now.extra && a.now.tool === b.now.tool && a.now.viewOnly === b.now.viewOnly)

export interface PlanEnv {
  now: PlanState
  hand: Hand
  draft: Drafting
  scene: PlanScene
  screen: PlanScreen
  handles: PlanHandles
  symbols: PlanSymbols
  aim: Aim
  run: WallRun
  tools: PlanTools
}
