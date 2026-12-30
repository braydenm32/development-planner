// The plan editor's bundle (env.ts) for the plan as a drag has it so far, made from the one it was last drawn with.

import { useMemo } from 'react'
import { landOf } from '../landscape/model'
import type { Plan } from '../plan/model'
import { sketchOf } from '../sketch/ops'
import type { PlanEnv } from './env'
import { planHandles } from './handles'
import { screenAt } from './onScreen'
import { planSymbols } from './symbols'
import { useHouseParts } from './usePlanScene'

/** What is on the block stays put on the screen, whatever the house does. */
export function useCarriedEnv(env: PlanEnv, moving: Plan): PlanEnv {
  const { plan, up } = env.now
  const { dragKind } = env.hand
  const now = useMemo(() => ({ ...env.now, plan: moving }), [env, moving])
  const parts = useHouseParts(now, dragKind)
  const scene = useMemo(() => ({ ...env.scene, ...parts }), [env, parts])
  const screen = useMemo(() => (moving.placement === plan.placement ? env.screen : screenAt(env.screen, up, plan.placement, moving.placement)), [env, up, plan.placement, moving.placement])
  const tools = useMemo(() => {
    const { sk, ld } = env.tools
    return {
      ...env.tools,
      sk: moving.sketch === plan.sketch ? sk : { ...sk, ...sk.draw(sketchOf(moving)) },
      ld: moving.landscape === plan.landscape ? ld : { ...ld, ...ld.draw(landOf(moving)) },
    }
  }, [env, plan, moving])
  return useMemo(() => ({ ...env, now, scene, screen, tools, handles: planHandles(scene, screen), symbols: planSymbols(now, scene, screen) }), [env, now, scene, screen, tools])
}
