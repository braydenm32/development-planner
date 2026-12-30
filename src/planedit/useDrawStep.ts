// Undo while something is being drawn takes its last corner off, and a phone says where to tap next.

import { useEffect, useLayoutEffect, useRef } from 'react'
import { usePlan } from '../plan/store'
import type { PlanEnv } from './env'
import { STAIR_NEXT } from './hints'
import { setDrawStep } from '../pointer/drawStep'
import { startSectionLine, useSections } from '../sections/store'

export function useDrawStep(env: PlanEnv) {
  const { tool, touch, viewOnly } = env.now
  const { areaPts, chain, setAreaPts, setChain, stairStart, updateDraft } = env.draft
  const { looseCorner } = env.run
  const { ld, mn, rectRoom, sections, site, sk } = env.tools
  const { notify } = usePlan.getState()
  // While something is being drawn, Undo takes its last corner off before anything finished
  // (journey-03). A wall of the run is a step of the plan's own, and takes its corner with it (above).
  const takeBack = useRef<(() => void) | null>(null)
  const dropStairStart = () => {
    updateDraft(() => ({ stairStart: null }))
    if (usePlan.getState().notice === STAIR_NEXT) notify(null)
  }
  useLayoutEffect(() => {
    const sectionFrom = sections.active && useSections.getState().drawing?.a
    const [label, back]: [string, (() => void) | null] = viewOnly
      ? ['', null]
      : site.drawing
        ? ['last point', site.back]
        : sectionFrom
          ? ['last point', startSectionLine]
          : mn.drawing
            ? ['last point', mn.back]
            : sk.loose
              ? ['last point', sk.back]
              : ld.drawing
                ? ['last point', ld.back]
                : rectRoom.drawing
                  ? ['first corner', rectRoom.back]
                  : stairStart
                    ? ['start of the stair', dropStairStart]
                    : areaPts.length
                      ? ['last corner', () => setAreaPts(areaPts.slice(0, -1))]
                      : looseCorner()
                        ? ['last corner', () => setChain(chain.slice(0, -1))]
                        : ['', null]
    takeBack.current = back
    setDrawStep(back ? { label, back: () => takeBack.current?.() } : null)
  })
  useEffect(() => () => setDrawStep(null), [])

  const lone = chain.length === 1 ? chain[0] : areaPts.length === 1 ? areaPts[0] : null
  // On a phone the first corner also says what to do next, as the stair's start does (journey-27).
  const nextTap = !touch?.phone || viewOnly ? null : lone || (ld.points === 1 && tool !== 'steps') ? 'Tap the next corner.' : rectRoom.drawing ? 'Tap the opposite corner.' : ld.points === 1 ? 'Tap the other end of the steps.' : null
  useEffect(() => {
    if (!nextTap) return
    notify(nextTap)
    return () => {
      if (usePlan.getState().notice === nextTap) notify(null)
    }
  }, [nextTap, notify])
}
