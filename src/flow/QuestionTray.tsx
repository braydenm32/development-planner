// The plan's questions, in one calm list at the foot of the plan (C19). Folded, it's a small pill
// that says how many wait; nothing in it opens by itself or sits over the drawing, so it never
// takes a click meant for the plan. Open, it lists them (./questions.ts) and answers one at a
// time in place. A question just asked lights the pill once the tool is put down, not while
// you're still drawing.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { hideHint, TIPS, useHintPrefs } from '../guide/hints'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { Icon } from '../nav/icons'
import { tabRoute } from '../nav/route'
import { navigate, useRouter } from '../nav/router'
import { groundedLevels } from '../plan/levelMenu'
import { usePlan } from '../plan/store'
import { StreetAsk } from '../start/StreetAsk'
import { answerStreet, settleStreetSide, useStreetPending } from '../start/streetQuestion'
import { localFeatures } from '../site/store'
import { isRetaining, type Plan } from '../plan/model'
import { stillToName } from '../plan/autoRooms'
import { askName } from '../components/nameFocus'
import { EdgesCard, FloorTypeCard, OfferCard } from './FlowCards'
import { isDefault, openAt, questionOpened, questionsFor, setQuestionsCover, staysInView, tallestSoFar, useQuestionContext, waiting, type Question } from './questions'
import { useFlow } from './store'
import { usePhoneMode } from '../phone/device'

interface Props {
  plan: Plan
  level: string
  survey: Survey
  terrain: Terrain
  phone: boolean
  /** A phone in View: the to-do still shows, and opening it switches to Edit to answer. */
  viewOnly?: boolean
}

export function QuestionTray({ plan, level, survey, terrain, phone, viewOnly = false }: Props) {
  const ask = useFlow(s => s.ask)
  const offer = useFlow(s => s.offer)
  const edges = useFlow(s => s.edges)
  const dismissed = useFlow(s => s.dismissed)
  const street = useStreetPending(plan, survey.boundary)
  const hints = useHintPrefs()
  const facts = useQuestionContext(s => s.facts)
  const tool = usePlan(s => s.tool)
  // A split level that sits on the ground is asked its floor type too, and keeps waiting through a reload.
  const onGround = useMemo(() => groundedLevels(plan, survey, terrain.grid), [plan, survey, terrain])
  const qs = useMemo(
    () => questionsFor({ plan, level, street, ask: ask && { level: ask.space.level }, dismissed, onGround, offer, edges, hints, facts }),
    [plan, level, street, ask, dismissed, onGround, offer, edges, hints, facts],
  )
  const [open, setOpen] = useState(false)
  const [answering, setAnswering] = useState<string | null>(null)
  const current = qs.find(q => q.id === answering) ?? null
  // The block's sides answer the street question only while it's open here.
  const streetOpen = open && current?.kind === 'street'
  useEffect(() => {
    answerStreet(streetOpen)
    return () => answerStreet(false)
  }, [streetOpen])
  // Check everything (src/steps) asked for a question: open the list at it, to answer there.
  const asked = useQuestionContext(s => s.asked)
  useEffect(() => {
    if (!asked) return
    const q = qs.find(x => x.id === asked.id)
    questionOpened()
    if (!q) return
    if (viewOnly) usePhoneMode.getState().setMode('edit')
    setOpen(true)
    setAnswering(q.kind === 'street' || q.kind === 'floor-type' || q.kind === 'retain-offer' || q.kind === 'edges' ? q.id : null)
    // Only a new ask opens it; the list changing under it doesn't.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked])

  // The street side, once the first wall is drawn and the tool put down (not while drawing, when a
  // click on the block's side is a wall's): taken from the survey where it shows it, else asked
  // here, open at its card. Once for a project; after that it waits in the list.
  const hasWall = plan.walls.some(w => !isRetaining(w))
  useEffect(() => {
    if (!street || !hasWall || tool !== 'select' || viewOnly) return
    if (settleStreetSide(survey, localFeatures(undefined, true)) !== 'ask') return
    setOpen(true)
    setAnswering('street')
  }, [street, hasWall, tool, viewOnly, survey])

  // A room just closed on retaining walls asks about its open sides straight away, open at its card:
  // the walls are finished, so it takes no click meant for them (the owner asked for it to appear).
  useEffect(() => {
    if (!edges || viewOnly) return
    setOpen(true)
    setAnswering(`edges:${edges.pad}`)
  }, [edges, viewOnly])

  // Picking up a drawing tool folds the list (its own "Add a roof" button does, and so does a key):
  // open, it sits beside the tool's card over the house and would take the clicks meant for the plan (HO-15).
  useEffect(() => {
    if (tool === 'select') return
    setAnswering(null)
    setOpen(false)
  }, [tool])
  // On a phone the open list covers the lower half of the plan: the plan is told how much, and
  // fits the block above it, since the street question's answer is a side of the block (PH-15).
  const tray = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const el = tray.current
    if (!phone || !open || !el) return
    // From the tray's top to the foot of the plan it sits in.
    const measure = () => setQuestionsCover(Math.round((el.parentElement ?? el).getBoundingClientRect().bottom - el.getBoundingClientRect().top) + 12)
    measure()
    // An answer's card arrives a moment after the list opens, and is taller.
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    ro?.observe(el)
    return () => {
      ro?.disconnect()
      setQuestionsCover(0)
    }
  }, [phone, open])

  // On a computer the pill and the open list sit above the plan's hint at the foot, however many
  // lines it has just grown to ("The walls close round a space…"): its height, for flow.css. The
  // hint grows and shrinks as the pointer comes onto the plan and leaves it, and the pill moved
  // with it, out from under a pointer heading for it: the click landed on the plan and started a
  // wall. So the pill keeps to the tallest the hint has been with this tool, and only moves down
  // when the tool changes.
  const pill = useRef<HTMLButtonElement>(null)
  const shown = qs.length > 0
  useLayoutEffect(() => {
    const editor = (tray.current ?? pill.current)?.closest<HTMLElement>('.plan-editor')
    const hint = editor?.querySelector<HTMLElement>(':scope > .readout')
    if (phone || !editor || !hint) return
    const tallest = tallestSoFar()
    const measure = () => {
      const h = tallest(Math.round(hint.getBoundingClientRect().height))
      if (h !== null) editor.style.setProperty('--readout-h', `${h}px`)
    }
    measure()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    ro?.observe(hint)
    return () => {
      ro?.disconnect()
      editor.style.removeProperty('--readout-h')
    }
  }, [phone, open, shown, tool])

  if (!qs.length) return null
  const n = waiting(qs)
  // Something you did just asked; say so once the tool is down, so drawing isn't interrupted.
  const fresh = qs.some(q => q.fresh) && tool === 'select'

  if (!open)
    return (
      <button
        ref={pill}
        type="button"
        className={`q-pill${fresh ? ' fresh' : ''}`}
        onClick={() => {
          const first = openAt(qs, phone)
          // The street side is a fact about the block, not a drawing: a phone answers it without leaving View (PH-15).
          if (viewOnly && !staysInView(qs)) usePhoneMode.getState().setMode('edit')
          setOpen(true)
          setAnswering(first)
        }}
        aria-expanded={false}
      >
        <i className="q-dot" aria-hidden="true" />
        {n > 0 ? `${n} question${n > 1 ? 's' : ''} waiting` : qs.every(isDefault) ? 'Assumed for now' : 'Next step'}
        <Icon name="chevU" size={14} />
      </button>
    )

  const close = () => {
    setAnswering(null)
    setOpen(false)
  }
  return (
    <section ref={tray} className="q-tray" aria-label="Questions waiting for you" data-owns-keys>
      <header>
        {current ? (
          <button type="button" className="q-back" onClick={() => setAnswering(null)}>
            <Icon name="chevL" size={14} /> All questions
          </button>
        ) : (
          // "Waiting for you" only for what only you can answer (R5); defaults and tips aren't waiting.
          <h2>
            {n > 0 ? 'Waiting for you' : 'Assumed for now'} <span className="q-count">{qs.length}</span>
          </h2>
        )}
        <button type="button" className="q-x" onClick={close} aria-label="Fold the questions away" title="Fold away">
          <Icon name="chevD" size={16} />
        </button>
      </header>
      {current ? (
        <Answer q={current} survey={survey} terrain={terrain} phone={phone} done={() => setAnswering(null)} />
      ) : (
        <ul className="q-list">
          {qs.map(q => (
            <Row key={q.id} q={q} phone={phone} answer={() => (q.kind === 'room-names' ? renameRooms(plan, level, close) : setAnswering(q.id))} fold={close} />
          ))}
        </ul>
      )}
    </section>
  )
}

/** Room names' Change: the first room still called Room 1 (or nothing) on this level, picked with its Name box ready to type in. */
function renameRooms(plan: Plan, level: string, fold: () => void) {
  const room = plan.rooms.find(r => r.level === level && stillToName(r))
  if (!room) return
  const st = usePlan.getState()
  st.setTool('select')
  st.select({ type: 'room', id: room.id })
  askName(room.id)
  fold()
}

function Row({ q, phone, answer, fold }: { q: Question; phone: boolean; answer: () => void; fold: () => void }) {
  // A default: one line that says it, with a Change link (R5); what it means is the link's hint.
  if (isDefault(q))
    return (
      <li className="q-default">
        <div className="q-text">
          <b>{q.title}</b>
        </div>
        <button type="button" className="link q-change" onClick={answer} title={q.detail} aria-label={`Change: ${q.title}`}>
          Change
        </button>
      </li>
    )
  const tip = q.hint ? TIPS[q.hint] : null
  const how = tip && (phone ? tip.phone : tip.desk)
  // The stair's tip names its two floors, then says how.
  const detail = q.hint === 'stair' ? `${q.detail} ${how}` : (how ?? q.detail)
  let action
  if (tip)
    action = (
      <>
        <button
          type="button"
          className="q-go"
          onClick={() => {
            // The next click belongs to the plan: the list folds as its tool starts.
            if (q.level) usePlan.getState().setActiveLevel(q.level)
            usePlan.getState().setTool(tip.tool)
            fold()
          }}
        >
          {tip.button}
        </button>
        <button type="button" className="q-hide" aria-label={`Hide the tip: ${q.title}`} title="Hide this tip" onClick={() => hideHint(q.hint!)}>
          <Icon name="x" size={13} />
        </button>
      </>
    )
  else if (q.kind === 'facts')
    action = (
      <button
        type="button"
        className="q-go"
        onClick={() => {
          const r = useRouter.getState().route
          navigate(tabRoute(r, 'review', 'checks'))
        }}
      >
        Add them
      </button>
    )
  else
    action = (
      <button type="button" className="q-go" onClick={answer}>
        Answer
      </button>
    )
  return (
    <li className={q.fresh ? 'fresh' : undefined}>
      <div className="q-text">
        <b>{q.title}</b>
        {detail && <span>{detail}</span>}
      </div>
      <div className="q-actions">{action}</div>
    </li>
  )
}

function Answer({ q, survey, terrain, phone, done }: { q: Question; survey: Survey; terrain: Terrain; phone: boolean; done: () => void }) {
  const offer = useFlow(s => s.offer)
  if (q.kind === 'street') return <StreetAsk survey={survey} terrain={terrain} phone={phone} />
  if (q.kind === 'floor-type' && q.level) return <FloorTypeCard level={q.level} onDone={done} />
  if (q.kind === 'retain-offer' && offer) return <OfferCard o={offer} />
  if (q.kind === 'edges') return <EdgesCard onDone={done} />
  return null
}
