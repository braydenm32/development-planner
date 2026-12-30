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
