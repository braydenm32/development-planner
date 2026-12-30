// The guided first house on screen (R4): a card at the head of the panel column with the step's
// words, the one thing to do there, Back and Next, and Skip. Each step opens the tab its work is on.

import { useEffect, useLayoutEffect, useRef } from 'react'
import { Icon } from '../nav/icons'
import { navigate, useRouter } from '../nav/router'
import { tabRoute } from '../nav/route'
import { usePlan } from '../plan/store'
import { roofTheHouse } from '../plan/roofHouse'
import { askBalance } from '../grading/balanceAsk'
import { pickTool, selectOnPlan } from '../shell/useSite'
import { useProjects } from '../projects/session'
import { blankPlan, GUIDE_NEXT, GUIDE_STEPS, onPhone, stepDone, stepSays, type GuideStep } from './steps'
import { usePhone } from '../phone/device'
import { forTouch } from '../phone/words'
import { StepClip } from './StepClip'
import { closeGuide, guideKnown, loadGuide, openGuide, useFirstHouse } from './store'
import { showNext, showStep } from './go'

/** The one thing each step offers to do for you, where there is one. */
function StepAction({ step }: { step: GuideStep }) {
  const plan = usePlan(s => s.plan)
  if (!plan) return null
  const here = useRouter.getState().route
  if (step.id === 'block' && !(here.kind === 'app' && here.area === 'site'))
    return (
      <button type="button" className="secondary" onClick={() => showStep(0)}>
        Show me the block
      </button>
    )
  if (step.id === 'outline')
    return (
      <div className="row">
        <button type="button" className="primary" onClick={() => pickTool('wall')}>
          Draw the outside walls
        </button>
        <button type="button" className="secondary" onClick={() => navigate(tabRoute(useRouter.getState().route, 'design', 'more'), { focus: 'starter-houses' })}>
          Start from a house
        </button>
        {/* A builder's plan or a picture of one: the other ways in (SITE-7), at their homes in Design › More. */}
        <button type="button" className="link" onClick={() => navigate(tabRoute(useRouter.getState().route, 'design', 'more'), { focus: 'fit-plan' })}>
          Fit a builder’s plan
        </button>
        <button type="button" className="link" onClick={() => navigate(tabRoute(useRouter.getState().route, 'design', 'more'), { focus: 'trace-plan' })}>
          Trace a plan picture
        </button>
      </div>
    )
  if (step.id === 'levels' && !blankPlan(plan))
    return (
      <button type="button" className="secondary" onClick={askBalance}>
        Balance cut and fill
      </button>
    )
  if (step.id === 'roof' && plan.roofs.length === 0 && plan.rooms.length > 0)
    return (
      <button
        type="button"
        className="primary"
        onClick={() => {
          const st = usePlan.getState()
          st.commit(p => roofTheHouse(p, st.roofDefaults))
          const first = usePlan.getState().plan?.roofs[0]
          if (first) selectOnPlan(first.level, { type: 'roof', id: first.id })
        }}
      >
        Roof the whole house
      </button>
    )
  return null
}

export function FirstHouseGuide() {
  const open = useFirstHouse(s => s.open)
  const n = useFirstHouse(s => s.step)
  const seen = useFirstHouse(s => s.seen)
  const opened = useProjects().opened
  const project = opened?.id ?? null
  const plan = usePlan(s => s.plan)
  const planReady = !!plan
  const phone = usePhone()

  // Each project keeps its own place; a new, empty one offers the guide once.
  useEffect(() => {
    loadGuide(project)
    if (!project || guideKnown(project)) return
    if (blankPlan(usePlan.getState().plan)) openGuide(0)
  }, [project, planReady])

  // A step starts at its title, however far down the last one was read (the card scrolls on a phone,
  // and the column round it with the phone turned).
  const card = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    for (const e of [card.current, card.current?.parentElement]) if (e) e.scrollTop = 0
  }, [n])

  if (!open || !plan) return null
  const step = GUIDE_STEPS[n]
  const said = stepSays(step, opened?.survey?.sketch)
  const last = n === GUIDE_STEPS.length - 1
  return (
    <section ref={card} className="float-card first-house" aria-label="Your first house, step by step">
      <header>
        <span className="muted small">
          First house · step {n + 1} of {GUIDE_STEPS.length}
        </span>
        <button type="button" className="icon-button" onClick={() => closeGuide()} aria-label="Close the guide" title="Close (⌘K › First house brings it back)">
          <Icon name="x" size={14} />
        </button>
      </header>
      <ol className="fh-dots">
        {GUIDE_STEPS.map((s, i) => (
          <li key={s.id}>
            <button
              type="button"
              className={`fh-dot${i === n ? ' on' : ''}${stepDone(s, plan, seen) ? ' done' : ''}`}
              aria-current={i === n ? 'step' : undefined}
              aria-label={`${i + 1}. ${s.title}${stepDone(s, plan, seen) ? ' (done)' : ''}`}
              title={s.title}
              onClick={() => showStep(i)}
            />
          </li>
        ))}
      </ol>
      <h3>{step.title}</h3>
      <p className="small">{forTouch(phone ? onPhone(said) : said)}</p>
      <StepAction step={step} />
      <StepClip key={step.id} id={step.id} title={step.title} />
      {last && (
        <nav className="fh-next" aria-label="What comes next">
          <span className="small">What comes next:</span>
          {GUIDE_NEXT.map(x => (
            <button key={x.label} type="button" className="link" onClick={() => showNext(x)}>
              {x.label}
            </button>
          ))}
        </nav>
      )}
      <footer>
        <button type="button" className="link" onClick={() => closeGuide(true)}>
          Skip the guide
        </button>
        <span className="fh-nav">
          {n > 0 && (
            <button type="button" className="secondary" onClick={() => showStep(n - 1)}>
              Back
            </button>
          )}
          {last ? (
            <button type="button" className="primary" onClick={() => closeGuide()}>
              Finish
            </button>
          ) : (
            <button type="button" className={stepDone(step, plan, seen) || !step.done ? 'primary' : 'secondary'} onClick={() => showStep(n + 1)}>
              Next: {GUIDE_STEPS[n + 1].title.toLowerCase()}
            </button>
          )}
        </span>
      </footer>
    </section>
  )
}
