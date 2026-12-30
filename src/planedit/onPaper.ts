// The plan editor's bundle (env.ts) for what is drawn under the plan's words, the house and all under it:
// where that is written while the plan is on canvases (paper.ts), which a pan moves along.

import type { PlanEnv } from './env'
import { planSymbols } from './symbols'

/** `env` itself unless the plan has been panned since that was written. */
export function onPaper(env: PlanEnv): PlanEnv {
  const { paper, v } = env.screen
  if (!paper.along[0] && !paper.along[1]) return env
  const screen = { ...env.screen, ...paper, v }
  return { ...env, screen, symbols: planSymbols(env.now, env.scene, screen) }
}
