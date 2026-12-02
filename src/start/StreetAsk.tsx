// "Which side faces the street?", once, on the plan, for a survey that doesn't show it: when the
// first wall is drawn or the Site area first opened (src/start/streetQuestion.ts). The answer is
// the plan's street side (src/plan/streetSide.ts): the checks' front edge and Street view in 3D.
// Nothing is picked to start (the low side is marked, but it's often not the street); a side is
// picked here or by clicking it on the plan, which shows the one picked (and the one pointed at),
// and Use confirms.
// The card sits beside the block rather than over it. Each side can be set again later in
// Site › Block or Review › Checks.

import { useEffect } from 'react'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { withFrontEdge } from '../plan/streetSide'
import { usePlan } from '../plan/store'
import { projectsNow } from '../projects/session'
import { showToast } from '../safety/store'
import { localFeatures, useSiteStore } from '../site/store'
import { answerStreet, chooseStreetEdge, hoverStreetEdge, settleStreetSide, streetAsked, streetChoices, useStreetAsk, useStreetAskOpen, useStreetPending } from './streetQuestion'

/**
 * On the Site area's plan, the first time it's opened while the street side waits: taken from the
 * survey where it shows it, else asked here, beside the block, whose sides can be clicked to answer.
 * Once for a project; after that the question waits in Design's question list.
 */
export function SiteStreetPrompt({ survey, terrain, phone }: { survey: Survey; terrain: Terrain; phone: boolean }) {
  const plan = usePlan(s => s.plan)
  const pending = useStreetPending(plan, survey.boundary)
  // The site's features (the survey's kerbs and roads) are read in once the survey is.
  const ready = useSiteStore(s => s.origin !== null)
  const project = projectsNow().currentId
  const open = useStreetAsk(s => s.siteAsk !== null && s.siteAsk === project)
  useEffect(() => {
    if (!pending || !ready) return
    if (settleStreetSide(survey, localFeatures(undefined, true)) === 'ask') useStreetAsk.setState({ siteAsk: projectsNow().currentId })
  }, [pending, ready, survey])
  useEffect(() => {
    if (!open) return
    answerStreet(true)
    return () => answerStreet(false)
  }, [open])
  if (!open || !pending) return null
  // Where the plan's questions sit in Design, at the foot of the plan.
  return (
    <section className="q-tray site-street-ask" aria-label="The street side">
      <StreetAsk survey={survey} terrain={terrain} phone={phone} />
    </section>
  )
}

export function StreetAsk({ survey, terrain, phone = false }: { survey: Survey; terrain: Terrain; phone?: boolean }) {
  const plan = usePlan(s => s.plan)
  const open = useStreetAskOpen(plan, survey.boundary)
  const picked = useStreetAsk(s => s.chosen)
  // Not asked for this project, or answered already in Site › Block or Review › Checks.
  if (!open || !plan) return null
  const choices = streetChoices(survey, plan.placement, terrain.stats.fallBearing)
  const chosen = choices.find(c => c.index === picked) ?? null
  if (!choices.length) return null
  const use = () => {
    if (!chosen) return
    usePlan.getState().commit(p => withFrontEdge(p, chosen.index))
    streetAsked()
    showToast({ text: `The street is on the ${chosen.label.toLowerCase()}. Change it any time in Site › Block.` })
  }
  return (
    <section className="flow-card street-ask" aria-label="Street side">
      <header>
        <h2>Which side faces the street?</h2>
        <p>
          The survey doesn’t show it. The checks measure the front setback from it, and Street view in 3D looks from it. {phone ? 'Tap' : 'Click'} a side here or on the plan.
        </p>
      </header>
      <div className="flow-choices street-choices" role="radiogroup" aria-label="Sides of the block" onPointerLeave={() => hoverStreetEdge(null)}>
        {choices.map(c => (
          <button
            key={c.index}
            type="button"
            role="radio"
            aria-checked={c.index === chosen?.index}
            className={`flow-choice${c.index === chosen?.index ? ' on' : ''}`}
            onClick={() => chooseStreetEdge(c.index)}
            onPointerEnter={() => hoverStreetEdge(c.index)}
            onFocus={() => hoverStreetEdge(c.index)}
            onBlur={() => hoverStreetEdge(null)}
          >
            <b>
              {c.label}
              {c.low && <em className="street-low">low side</em>}
            </b>
            <span>{c.length.toFixed(1)} m long</span>
          </button>
        ))}
      </div>
      <footer>
        <button type="button" className="flow-pri" onClick={use} disabled={!chosen}>
          {chosen ? `Use the ${chosen.label.toLowerCase()}` : 'Pick a side'}
        </button>
        <button type="button" className="flow-quiet" onClick={streetAsked}>
          Not sure yet
        </button>
      </footer>
    </section>
  )
}
