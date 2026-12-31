// Review › Checks: the design against the Housing Code (CDC), or a council's LEP and DCP (DA),
// live. A verdict card first ("4 to fix · 5 to confirm"), straight under it the rows that need you
// (to fix and to confirm) as a plain list, each naming its group, then every other row grouped by
// topic and folded, each group's worst first, with what was measured beside what's allowed on every row. Rows to fix or
// confirm get a numbered pin on the plan, and pointing at a row draws what it measures there.
// Every row names its clause and how sure the research is of it.

import { DemFlag } from '../../map/DemNotes'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Num, Select, SteadyNote } from '../../components/fields'
import type { Measures } from '../../checks/measure'
import { CDC_LAND, CDC_LAND_MAPPED, controlCount, NEED_FRONT, notChecked } from '../../checks/rules'
import { setTreeRemoval, useUnsizedTrees } from '../../checks/siteTrees'
import { activeCouncil, checkSettingsOf, COUNCILS, type Council } from '../../checks/councils'
import { checkedAgainst, mapCouncil, NEED_COUNCIL, PATHWAY_LABEL, PATHWAY_MEANS, pathwayLong, setCheckSettings, setRoute } from '../../checks/settings'
import type { CheckResult, CheckSettings, Pathway } from '../../checks/types'
import { useChecks, type Checks as ChecksData } from '../../checks/useChecks'
import { Termed } from '../../guide/Term'
import { foldedText, groupBadges, groupChecks, isLoud, pinNumbers, verdictOf, WORD_OF, WORD_TEXT, type Group } from '../../checks/topics'
import { fixOf, targetOf, type CheckTarget } from '../../checks/targets'
import { lepValue } from '../../checks/lep'
import { routeDifferences } from '../../checks/differ'
import { clearCheckPins, hoverCheck, pickCheck, pointedRow, setCheckPins, useChecksPointing, type Pin } from '../../checks/pointStore'
import { MiniPlan } from '../../checks/MiniPlan'
import { TreeRemoval } from '../../checks/TreeRemoval'
import { useMap } from '../../map/store'
import { navigate, useRouter } from '../../nav/router'
import { tabRoute } from '../../nav/route'
import { useHeld } from '../../plan/settled'
import { usePlan } from '../../plan/store'
import { compassOf, edgeBearings } from '../../plan/streetSide'
import { useProjectsState } from '../../projects/session'
import { setSketchStreet } from '../../start/sketchStreet'
import { Caveat } from '../../legal/CaveatNote'
import { pickTool, useLoaded, type Loaded } from '../useSite'
import { Waiting } from './Waiting'
import { usePhone } from '../../phone/device'
import { goToStreetSide } from '../../phone/streetSideWords'
import { DriveFromSlab } from '../../components/DriveFromSlab'
import { ConfirmTick } from '../../checks/ConfirmTick'
import { drawnTwice } from '../../plan/drawnTwice'
import { removeTheCopy } from '../../plan/twiceActions'
import { goToFix } from '../../steps/go'

/** A row's title as it reads inside a sentence: "Driveway grade" to "driveway grade", but "B85 car can drive in" as it is. */
const midSentence = (t: string) => (/^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t)

const CONFIDENCE_TEXT = { read: 'Read', secondary: 'Summary', unverified: 'Unverified' }
const CONFIDENCE_TIP = {
  read: 'Read from the official text',
  secondary: 'From an official summary or explainer, not the legal text',
  unverified: 'Not confirmed yet: check before relying on it',
}

export function ChecksTab() {
  const d = useLoaded()
  return d ? <Checks d={d} /> : <Waiting />
}

/** A row that needs you: one to fix or to confirm. */
const needsYou = (r: CheckResult) => r.status === 'fail' || r.status === 'warn'

/** Whether a row's children hold a field (the street side, an LEP figure). */
const hasAsk = (children: ReactNode) => (Array.isArray(children) ? children.some(Boolean) : !!children)

/** Draw a driveway: the Area tool, kind Driveway, on the plan. */
function drawDriveway() {
  usePlan.getState().drawDriveways()
  pickTool('area')
}

function Checks({ d }: { d: Loaded }) {
  const phone = usePhone()
  const c = useChecks(d.plan, d.survey, d.terrain, d.earth)
  const unsized = useUnsizedTrees()
  // The rows and the verdict stay with the last design until a change's earthworks arrive, as the strip's numbers do.
  const updating = useHeld(st => !!st.plan)
  const groups = useMemo(() => groupChecks(c.results), [c.results])
  const targets = useMemo(() => {
    const out: Record<string, CheckTarget> = {}
    for (const r of c.results) {
      const t = targetOf(r, c.measures)
      if (t) out[r.id] = t
    }
    return out
  }, [c.results, c.measures])
  const numbers = useMemo(() => pinNumbers(groups, r => !!targets[r.id]), [groups, targets])
  const pins = useMemo<Pin[]>(
    () =>
      [...numbers].map(([id, n]) => {
        const r = c.results.find(x => x.id === id)!
        return { id, n, word: r.status === 'fail' ? 'fix' : 'confirm', title: r.title }
      }),
    [numbers, c.results],
  )
  // The plan shows the pins while this panel is open, and none once it closes.
  useEffect(() => setCheckPins(pins, targets), [pins, targets])
  useEffect(() => clearCheckPins, [])
  const differs = useMemo(() => routeDifferences(c.results, c.measures, c.pathway, c.council), [c.results, c.measures, c.pathway, c.council])
  // The controls read the plan itself, so they answer at once; the rows follow when the checks are worked out (src/plan/settled.ts).
  const s = useMemo(() => checkSettingsOf(d.plan.checks), [d.plan.checks])
  const live = useMemo(() => ({ pathway: s.pathway, council: activeCouncil(s) }), [s])
  // The rows that need you, straight under the verdict in pin order, each with its group's name;
  // every other row stays in its group below (a row shows once).
  const todo = useMemo(() => groups.flatMap(g => g.rows.filter(needsYou).map(r => ({ r, group: g.title }))), [groups])
  const others = useMemo(() => groupChecks(c.results.filter(r => !needsYou(r))), [c.results])
  // The street side is asked once in each group, in the first row that waits for it.
  const askStreet = useMemo(() => new Set(others.flatMap(g => g.rows.find(r => r.status === 'unknown' && r.note === NEED_FRONT)?.id ?? [])), [others])

  // Every group starts folded; each remembers being opened or closed. (The rows that need you are above them, unfolded.)
  const [opened, setOpened] = useState<Record<string, boolean>>({})
  const [unfolded, setUnfolded] = useState<Record<string, boolean>>({})
  const list = useRef<HTMLDivElement>(null)
  // A pin clicked on the plan: open its group, unfold it, and bring the row into view.
  const reveal = useChecksPointing(st => st.reveal)
  useEffect(() => {
    if (!reveal) return
    // A row to fix or confirm is in the list above the groups, always open.
    const g = others.find(x => x.rows.some(r => r.id === reveal.id))
    if (g) {
      setOpened(o => ({ ...o, [g.id]: true }))
      setUnfolded(u => ({ ...u, [g.id]: true }))
    }
    const t = setTimeout(() => list.current?.querySelector(`[data-check="${CSS.escape(reveal.id)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 30)
    return () => clearTimeout(t)
    // Only a new click reveals; the groups changing under it doesn't.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reveal])

  const verdict = verdictOf(c.results)
  const route = c.pathway === 'cdc' ? 'CDC' : 'DA'
  const row = (r: CheckResult, group?: string) => (
    <CheckRow key={r.id} r={r} n={numbers.get(r.id)} placed={!!targets[r.id]} differ={differs.get(r.id)} measures={c.measures} group={group} factLink>
      {askStreet.has(r.id) && <StreetPick m={c.measures} s={s} />}
      {r.id === 'da-fsr' && r.status === 'unknown' && <MapFact what="fsr" />}
      {r.id === 'da-height' && r.status !== 'incomplete' && !lepValue(c.measures, 'height') && <MapFact what="height" />}
    </CheckRow>
  )
  return (
    <div className="checks" ref={list}>
      <DemFlag what="the checks that use ground levels (height, cut and fill, retaining walls)" />
      {/* A phone's sheet shows a few lines: the verdict leads them, and the route picker follows it (PH-33). */}
      {!phone && <RouteControl c={live} />}
      <section className={`checks-verdict${updating ? ' updating' : ''}`} aria-live="polite" aria-busy={updating || undefined} aria-label="What the checks say">
        <h3>
          <span className="cv-route">{route}:</span>{' '}
          {verdict.head.map((h, i) => (
            <span key={h.word} className={`cv-${h.word}`}>
              {i > 0 && ' · '}
              {h.text}
            </span>
          ))}
        </h3>
        <p className="muted">{verdict.rest.join(' · ')}</p>
        <MiniPlan ms={c.measures} />
        {pins.length > 0 && <p className="muted small checks-mini-hint">Tap a pin to see that check in the list.</p>}
      </section>
      {/* Straight under the verdict, the rows it counts, open (the owner's one exception to folding, REVIEW-7). */}
      {todo.length > 0 && (
        <ul className="check-list checks-todo" aria-label="Checks that need you">
          {todo.map(t => row(t.r, t.group))}
        </ul>
      )}
      {phone && <RouteControl c={live} />}
      {c.pathway === 'cdc' && (
        <p className="checks-land" role="note">
          {/* "section 10.7 planning certificate" explains itself on hover, focus or a tap. */}
          <Termed text={c.planning ? CDC_LAND_MAPPED : CDC_LAND} only={['planning-certificate']} />
        </p>
      )}
      {todo.length > 0 && <h4 className="checks-others">All other checks</h4>}
      <div className="check-groups">
        {others.map(g => (
          <TopicGroup
            key={g.id}
            g={g}
            open={opened[g.id] ?? false}
            onToggle={() => setOpened(o => ({ ...o, [g.id]: !(o[g.id] ?? false) }))}
            unfolded={!!unfolded[g.id]}
            onUnfold={() => setUnfolded(u => ({ ...u, [g.id]: !u[g.id] }))}
            row={r => row(r)}
          />
        ))}
        <LotFacts m={c.measures} s={s} council={c.council} pathway={c.pathway} open={opened.facts} onToggle={open => setOpened(o => ({ ...o, facts: open }))} />
      </div>
      <details className="checks-more">
        <summary>Not checked yet</summary>
        <ul>
          {notChecked(c.pathway, c.council).map(t => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        {c.measures.trees.length === 0 && <p className="muted small explain">Trees and their protection zones join the checks once they’re added under Site › Existing features, with a trunk size.</p>}
        <p className="muted small explain">Works on an easement join the checks once the easement is drawn under Site › Existing features.</p>
        {unsized > 0 && (
          <p className="muted small">
            {unsized} tree{unsized > 1 ? 's have' : ' has'} no trunk size, so no protection zone to check. Add it under Site › Existing features.
          </p>
        )}
      </details>
      {/* What comes after the checks, for a DA: the concept pack for council (REVIEW-13). */}
      {c.pathway === 'da' && (
        <p className="checks-next">
          <button className="link" onClick={() => navigate(tabRoute(useRouter.getState().route, 'share', 'da-pack'))}>
            Next: the DA pack, in Share › DA pack
          </button>
        </p>
      )}
      <p className="muted small explain">A guide to the rules as we read them, not legal advice. OK is not an approval.</p>
      <Caveat />
    </div>
  )
}

/** "Make it a driveway", for a concrete slab that looks like one (src/components/DriveFromSlab.tsx). */
function SlabDrive() {
  const d = useLoaded()
  return d ? <DriveFromSlab plan={d.plan} survey={d.survey} /> : null
}

function TopicGroup({ g, open, onToggle, unfolded, onUnfold, row }: { g: Group; open: boolean; onToggle: () => void; unfolded: boolean; onUnfold: () => void; row: (r: CheckResult) => ReactNode }) {
  // A tree planned for removal stays in view, so ticking its box doesn't send the row into the fold.
  const shown = (r: CheckResult) => isLoud(r) || r.status === 'pending'
  const loud = g.rows.filter(shown)
  const quiet = g.rows.filter(r => !shown(r))
  const badges = groupBadges(g)
  return (
    <section className={`check-group ${g.worst}${open ? ' open' : ''}`}>
      <div className="cg-head">
        <button className="cg-toggle" aria-expanded={open} onClick={onToggle}>
          <span className="cg-chev" aria-hidden />
          <span className="cg-title">{g.title}</span>
          <span className="cg-badges">
            {/* An undrawn driveway says so with its button instead. */}
            {!g.undrawn && badges.map(b => (
              <span key={b.word} className={`check-badge ${b.word}`}>
                {b.text}
              </span>
            ))}
          </span>
        </button>
        {g.undrawn && (
          <button className="secondary cg-action" onClick={drawDriveway}>
            Draw a driveway
          </button>
        )}
      </div>
      {/* A driveway drawn as a concrete slab isn't one to these checks: offer to make it one. */}
      {g.undrawn && <SlabDrive />}
      {open && (
        <>
          {g.undrawn ? (
            <p className="muted small cg-note">
              {g.rows.length} checks of the drive and its street crossing wait for one: {g.rows.map(r => midSentence(r.title)).join(', ')}.
            </p>
          ) : (
            <ul className="check-list">
              {loud.map(row)}
              {quiet.length > 0 && (unfolded || !loud.length) && quiet.map(row)}
            </ul>
          )}
          {!g.undrawn && quiet.length > 0 && loud.length > 0 && (
            <button className="link cg-fold" aria-expanded={unfolded} onClick={onUnfold}>
              {unfolded ? 'Fold away the rest' : foldedText(quiet)}
            </button>
          )}
        </>
      )}
    </section>
  )
}

/**
 * One check: what it is, what to do (Fix, Confirm, OK), the design's number beside what's allowed,
 * and why CDC and DA differ where they do. Opened, the reasoning, the clause and where it's fixed.
 * With `n`, its pin's number; pointing at it (or tapping) draws it on the plan when it's `placed` there.
 */
export function CheckRow({
  r,
  n,
  placed = false,
  differ,
  children,
  measures,
  group,
  factLink = false,
}: {
  r: CheckResult
  n?: number
  placed?: boolean
  differ?: string
  children?: ReactNode
  measures?: Pick<Measures, 'drives'>
  /** The topic it's listed under, said on the row when it's out of its group (the list of rows that need you). */
  group?: string
  /** An "Add a fact" row whose fact is typed elsewhere gives the way there on the row (Review › Checks; Design › Driveway is that place). */
  factLink?: boolean
}) {
  const [open, setOpen] = useState(false)
  const pointed = useChecksPointing(st => pointedRow(st) === r.id)
  const word = WORD_OF[r.status]
  const fix = fixOf(r, measures)
  const point = placed ? { onMouseEnter: () => hoverCheck(r.id), onMouseLeave: () => hoverCheck(null) } : {}
  return (
    <li className={`check-row ${r.status} w-${word}${pointed ? ' pointed' : ''}`} data-check={r.id} {...point}>
      <button
        className="check-head"
        onClick={() => {
          setOpen(!open)
          if (placed) pickCheck(open ? null : r.id)
        }}
        onFocus={placed ? () => hoverCheck(r.id) : undefined}
        onBlur={placed ? () => hoverCheck(null) : undefined}
        aria-expanded={open}
      >
        {n ? (
          <span className={`check-pin ${word}`} aria-label={`Pin ${n} on the plan`}>
            {n}
          </span>
        ) : (
          <span className={`check-dot ${r.status}`} aria-hidden />
        )}
        <span className="check-title">
          {r.title}
          {group && <span className="check-group-name"> · {group}</span>}
        </span>
        <span className={`check-badge ${word}`}>{r.confirmed ? 'Confirmed' : WORD_TEXT[word]}</span>
      </button>
      {(r.value || r.limit) && (
        <div className="check-value">
          {r.value}
          {r.value && r.limit && <span className="muted"> · </span>}
          {r.limit && (
            <span className="check-limit">
              {/* "Rule:", not "Allowed": several limits are sentences ("Over 600 mm needs an engineer…") that read as their opposite after "Allowed". */}
              <span className="muted">Rule: </span>
              {r.limit}
            </span>
          )}
        </div>
      )}
      {differ && <div className="check-differ">{differ}</div>}
      {children}
      {/* A fact typed elsewhere (the kerb level, a battle-axe drive): the way there, on the row, without opening it. */}
      {factLink && word === 'fact' && !hasAsk(children) && r.note !== NEED_FRONT && fix && (
        <div className="check-fact">
          <button className="link" onClick={() => goToFix(fix)}>
            Add it in {fix.where}
          </button>
        </div>
      )}
      {r.tree && r.removable && <TreeRemoval remove={r.status === 'pending'} onChange={v => setTreeRemoval(r.tree!, v)} />}
      <ConfirmTick r={r} />
      {r.pick?.copy && <RemoveCopy id={r.pick.sel.id} />}
      {open && (
        <div className="check-detail">
          {r.note && <p>{r.note}</p>}
          {/* The drawing's own rows aren't a rule from anywhere. */}
          {!r.pick && (
            <div className="check-source">
              <span className={`conf ${r.source.confidence}`} title={CONFIDENCE_TIP[r.source.confidence]}>
                {CONFIDENCE_TEXT[r.source.confidence]}
              </span>
              <span className="muted">
                {r.source.clause} · {r.source.asAt}
              </span>
            </div>
          )}
          {fix && (word === 'fix' || word === 'confirm' || word === 'draw') && (
            <div>
              <button className="link" onClick={() => goToFix(fix)}>
                Go to fix: {fix.where}
              </button>
            </div>
          )}
        </div>
      )}
    </li>
  )
}

/** "Remove the copy": a stair, door, window or wall drawn on top of another goes, with Undo. */
function RemoveCopy({ id }: { id: string }) {
  const remove = () => {
    const plan = usePlan.getState().plan
    const t = plan && drawnTwice(plan).find(x => x.id === id)
    // From Checks the plan stays as it is: nothing is picked.
    if (t) removeTheCopy(t, false)
  }
  return (
    <div className="check-fact">
      <div className="row">
        <button className="secondary" onClick={remove}>
          Remove the copy
        </button>
      </div>
    </div>
  )
}

/** The approval route as one control: "CDC | DA with [council]". */
function RouteControl({ c }: { c: Pick<ChecksData, 'pathway' | 'council'> }) {
  const fromMap = useMap(st => mapCouncil(st.place?.planning))
  const pick = useRef<HTMLSelectElement>(null)
  // DA was picked with no council to check against: the switch can't move, so it says why (it used to do nothing visible).
  const [needCouncil, setNeedCouncil] = useState(false)
  const chooseDa = () => {
    const k = c.council ?? fromMap
    if (k) setRoute('da', k.id)
    else {
      setNeedCouncil(true)
      pick.current?.focus()
    }
  }
  const coverage = c.council ? controlCount(c.council) : null
  return (
    // The route is a way of reading the checks, not a change to the plan: it stays live in a phone's View.
    <div className="checks-route" data-view-reads>
      <div className="cr-row">
        <span className="cr-label">Approval route</span>
        <div className="segmented-choice" role="radiogroup" aria-label="Approval route">
          {(['cdc', 'da'] as Pathway[]).map(p => (
            <button
              key={p}
              role="radio"
              aria-checked={c.pathway === p}
              className={c.pathway === p ? 'on' : ''}
              onClick={() => {
                if (p === 'da') return chooseDa()
                setNeedCouncil(false)
                setRoute('cdc')
              }}
              title={pathwayLong(p, p === 'da' ? (c.council ?? fromMap) : null)}
            >
              {PATHWAY_LABEL[p]}
            </button>
          ))}
        </div>
        <label className={`cr-council${needCouncil && !c.council ? ' need' : ''}`}>
          <span>{c.pathway === 'da' ? 'with' : 'DA with'}</span>
          <select
            ref={pick}
            value={c.council?.id ?? ''}
            onChange={e => setRoute('da', e.target.value ? (e.target.value as Council['id']) : null)}
            aria-label="Council for a DA"
            aria-describedby={needCouncil && !c.council ? 'cr-need' : undefined}
            aria-invalid={needCouncil && !c.council ? true : undefined}
          >
            <option value="">{c.council ? 'No council (CDC only)' : 'Pick your council'}</option>
            {COUNCILS.map(k => (
              <option key={k.id} value={k.id}>
                {k.name}
                {fromMap?.id === k.id ? ' (from the map)' : ''}
              </option>
            ))}
          </select>
        </label>
      </div>
      {/* What else the route and the council change, so it isn't a surprise (REVIEW-8). */}
      <p className="muted small">Also changes the council fees in Review › Costs, the checks’ name on the strip and the DA pack.</p>
      {/* Right under the switch and the list it points to, before the words about the route. */}
      {needCouncil && !c.council && (
        <p id="cr-need" className="notice small cr-need" role="status">
          {NEED_COUNCIL}
        </p>
      )}
      {/* The longer explanation is behind the panel's ⓘ. */}
      <p className="muted small explain">{PATHWAY_MEANS[c.pathway]}</p>
      <p className="muted small">
        {checkedAgainst(c.pathway, c.council)}
        {c.pathway === 'da' && coverage && coverage.have < coverage.of ? `: ${coverage.have} of its ${coverage.of} controls so far` : ''}.
        {!c.council && !fromMap && ' NSW only: a council not listed has only the state-wide Housing Code checks so far.'}
      </p>
    </div>
  )
}

/** "Which side is the street?" in the row that waits for it. */
function StreetPick({ m, s }: { m: Measures; s: CheckSettings }) {
  const options = [{ id: -1, label: 'Pick a side' }, ...m.edges.map(e => ({ id: e.index, label: `${e.label} · ${e.length.toFixed(2)} m` }))]
  return (
    <div className="check-fact">
      <Select label={s.battleAxe ? 'Which side faces the lot in front?' : 'Which side is the street?'} value={s.frontEdge ?? -1} options={options} onChange={v => setCheckSettings({ frontEdge: v < 0 ? undefined : v, rearEdge: undefined })} />
    </div>
  )
}

/** The LEP map's floor space ratio or height, typed in the row, or taken from the planning maps when the lot is placed. */
function MapFact({ what }: { what: 'fsr' | 'height' }) {
  const plan = usePlan(st => st.plan)
  const facts = useMap(st => st.place?.planning ?? null)
  const s = checkSettingsOf(plan?.checks)
  const fromMap = facts?.[what] ?? null
  const value = what === 'fsr' ? s.lepFsr : s.lepHeight
  return (
    <div className="check-fact">
      {what === 'fsr' ? (
        <Num label="Floor space ratio from the LEP map" value={value ?? 0} unit=":1" decimals={2} min={0} unset="Not set" onCommit={v => setCheckSettings({ lepFsr: v > 0 ? v : undefined })} />
      ) : (
        <Num label="Height limit from the LEP map" value={value ?? 0} unit="m" decimals={1} min={0} unset="Not set" onCommit={v => setCheckSettings({ lepHeight: v > 0 ? v : undefined })} />
      )}
      <div className="row">
        {fromMap !== null ? (
          <button className="secondary" onClick={() => setCheckSettings(what === 'fsr' ? { lepFsr: fromMap } : { lepHeight: fromMap })}>
            Use the map’s {what === 'fsr' ? `${fromMap}:1` : `${fromMap} m`}
          </button>
        ) : (
          <button className="link" onClick={() => navigate({ kind: 'app', area: 'site', tab: 'map', view: 'plan' })}>
            {facts ? 'Read the planning maps again under Site › Map' : 'Not looked up yet: put the block on Site › Map'}
          </button>
        )}
      </div>
    </div>
  )
}


/** The lot's facts the survey doesn't hold, as the last group: folded until opened, its badge counting what's missing. */
function LotFacts({ m, s, council, pathway, open, onToggle }: { m: Measures; s: CheckSettings; council: Council | null; pathway: Pathway; open?: boolean; onToggle: (open: boolean) => void }) {
  const needsFront = s.frontEdge === undefined
  const sketch = useProjectsState(s => s.opened?.survey?.sketch)
  const da = pathway === 'da' && !!council
  // The planning maps fill in the LEP's values once the block is placed; typing one here overrides the map.
  const lepH = lepValue(m, 'height')
  const lepF = lepValue(m, 'fsr')
  const missing = [needsFront, da && !!council?.fsr && !lepF, da && !!council?.height && !lepH].filter(Boolean).length
  const shown = open ?? false
  // Until the map value is entered the box is empty, with the council's own DCP figure in grey where it has one:
  // a figure shown as the box's value couldn't be typed in to keep it.
  const fallback = activeCouncil(s)?.height?.fallback?.max
  const edgeOptions = [{ id: -1, label: 'Not set' }, ...m.edges.map(e => ({ id: e.index, label: `${e.label} · ${e.length.toFixed(2)} m` }))]
  return (
    <section className={`check-group lot-facts${missing ? ' fact' : ''}${shown ? ' open' : ''}`}>
      <div className="cg-head">
        <button className="cg-toggle" aria-expanded={shown} onClick={() => onToggle(!shown)}>
          <span className="cg-chev" aria-hidden />
          <span className="cg-title">Lot facts</span>
          <span className="cg-badges">{missing > 0 ? <span className="check-badge fact">{missing} fact{missing > 1 ? 's' : ''} to add</span> : <span className="check-badge ok">Set</span>}</span>
        </button>
      </div>
      {shown && (
        <div className="lot-facts-body">
          <p className="muted small">What the survey doesn’t say. Kept with the plan.</p>
          <label className="check">
            <input type="checkbox" checked={s.battleAxe} onChange={e => setCheckSettings({ battleAxe: e.target.checked })} />
            Battle-axe lot (the survey boundary leaves out the access handle)
          </label>
          <Select
            label={s.battleAxe ? 'Faces the lot in front' : 'Faces the street'}
            value={s.frontEdge ?? -1}
            options={edgeOptions}
            onChange={v => {
              // On a sketch block the street is part of the sketch: the same setting as Site › Block's, through its review.
              const facing = v < 0 ? null : edgeBearings(m.edges.map(e => e.a))[v]
              if (sketch) return facing !== null && facing !== undefined ? setSketchStreet(sketch, compassOf(facing)) : undefined
              setCheckSettings({ frontEdge: v < 0 ? undefined : v, rearEdge: undefined })
            }}
          />
          <p className="muted small">
            The same as the street side in{' '}
            <button className="link" onClick={goToStreetSide}>
              Site › Block
            </button>
            , which Street view in 3D looks from.
          </p>
          {!s.battleAxe && (
            <>
              <Select
                label="Second street"
                value={m.edges.find(e => e.role === 'second')?.index ?? -1}
                options={[{ id: -1, label: 'None' }, ...m.edges.filter(e => e.role === 'side' || e.role === 'second').map(e => ({ id: e.index, label: `${e.label} · ${e.length.toFixed(2)} m` }))]}
                onChange={v => setCheckSettings({ secondEdge: v < 0 ? undefined : v })}
              />
              <p className="muted small">Only on a corner block: the other side with a street. If it isn’t listed, change Rear first.</p>
            </>
          )}
          <Select
            label="Rear"
            value={m.edges.find(e => e.role === 'rear')?.index ?? -1}
            options={edgeOptions}
            onChange={v => setCheckSettings({ rearEdge: v < 0 ? undefined : v, ...(v >= 0 && v === s.secondEdge ? { secondEdge: undefined } : {}) })}
          />
          <Num label="Lot width at the building line" value={s.lotWidth ?? 0} unit="m" decimals={2} min={0} unset="Not set" onCommit={v => setCheckSettings({ lotWidth: v > 0 ? v : undefined })} />
          <SteadyNote which={s.lotWidth === undefined ? 0 : 1} notes={['Not set: side setbacks show the result for both ways of reading it.', 'Side setbacks are read at this width.']} />
          <div className="muted small">Survey boundary {m.lotArea.toFixed(1)} m²</div>
          <Num label="Title area" value={s.titleArea ?? m.lotArea} unit="m²" decimals={1} min={1} onCommit={v => setCheckSettings({ titleArea: v })} />
          <Num
            label="LEP height limit"
            value={lepH?.value ?? 0}
            unit="m"
            decimals={1}
            min={0}
            unset={fallback ? `Not set (DCP ${fallback} m)` : 'Not set'}
            onCommit={v => setCheckSettings({ lepHeight: v > 0 ? v : undefined })}
          />
          <Num label="LEP floor space ratio" value={lepF?.value ?? 0} unit=":1" decimals={2} min={0} unset="Not set" onCommit={v => setCheckSettings({ lepFsr: v > 0 ? v : undefined })} />
          {(lepH?.from === 'map' || lepF?.from === 'map') && <div className="muted small">From the NSW planning map for your lot. Type a value to use your own instead.</div>}
        </div>
      )}
    </section>
  )
}
