// The empty floor's tip at the top of the plan (draw its walls), said the way drawing works
// there: keys and clicks on a desktop, taps on a phone. The next steps' tips (name the rooms…)
// wait in the plan's question list instead, off the drawing (src/flow/QuestionTray.tsx). Its button picks the tool it talks about; the link opens that
// step of the guide; × hides it for good, and Hide tips hides them all.

import { useState } from 'react'
import { Icon } from '../nav/icons'
import { lazily } from '../shell/lazily'
import type { Plan } from '../plan/model'
import { usePlan } from '../plan/store'
import { useWallMode } from '../plan/wallMode'
import { useFirstHouse } from '../firsthouse/store'
import { hideAllHints, hideHint, nextHint, TIPS, useHintPrefs } from './hints'
import { openGuide } from './store'
import { MORE } from '../nav/menu'
import { tabRoute } from '../nav/route'
import { navigate, useRouter } from '../nav/router'

/** Design › More at one of its ways to start (a builder's plan, a plan picture to trace). */
const toMore = (item: string) => navigate(tabRoute(useRouter.getState().route, 'design', MORE), { focus: item })

// The starter houses arrive when their sheet is first opened.
const StarterSheet = lazily(() => import('../starters/StarterCards').then(m => m.StarterSheet), null)

export function PlanHints({ plan, level, phone }: { plan: Plan; level: string; phone: boolean }) {
  const prefs = useHintPrefs()
  const tool = usePlan(s => s.tool)
  const roomMode = useWallMode(s => s.mode) !== 'line'
  // An empty block's other way in: a starter house to change (src/starters).
  const [starters, setStarters] = useState(false)
  const id = nextHint(plan, level, prefs)
  // The first-house guide says the same thing in its own card; two cards would overlap.
  const guiding = useFirstHouse(s => s.open)
  if (id !== 'walls' || guiding) return null
  // A phone's plan has no room for both the tip and the tool it talks about: with a tool in hand the tip
  // would cover the ground to draw on and the tool's own card. It's back when the tool is put down.
  if (phone && tool !== 'select') return null
  const tip = TIPS[id]
  const using = tool === tip.tool
  // With another tool in hand, Rectangle room included, the tip would tell how to use the wrong one (draw-26).
  if (tool !== 'select' && (!using || roomMode)) return null
  return (
    <section className="plan-hint" aria-label="Tip">
      <div className="plan-hint-text">
        <b>{tip.title}</b>
        <span>{phone ? tip.phone : tip.desk}</span>
      </div>
      <div className="plan-hint-actions">
        {!using && (
          <button type="button" className="plan-hint-go" onClick={() => usePlan.getState().setTool(tip.tool)}>
            {tip.button}
          </button>
        )}
        <button type="button" className="plan-hint-link" onClick={() => setStarters(true)}>
          Or start from a house
        </button>
        {/* The other ways to start the house, at their homes in Design › More (SITE-7). */}
        <button type="button" className="plan-hint-link" onClick={() => toMore('fit-plan')}>
          Fit a builder’s plan
        </button>
        <button type="button" className="plan-hint-link" onClick={() => toMore('trace-plan')}>
          Trace a plan picture
        </button>
        <button type="button" className="plan-hint-link" onClick={() => openGuide(tip.section)}>
          Getting started
        </button>
        <button type="button" className="plan-hint-link quiet" onClick={hideAllHints}>
          Hide tips
        </button>
      </div>
      <button type="button" className="plan-hint-x" aria-label="Hide this tip" title="Hide this tip" onClick={() => hideHint(id)}>
        <Icon name="x" size={14} />
      </button>
      {starters && <StarterSheet onClose={() => setStarters(false)} />}
    </section>
  )
}
