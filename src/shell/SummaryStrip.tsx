// One quiet line of the key numbers under the top bar. Each chip goes to the panel that is
// its number's home. A number the open panel or the plan already shows keeps its value, dimmed,
// with where else it is in its tooltip (C33): an arrow read as a link or an error. Every label
// says what it is in plain words first, with the planning term after it (C36). Out of balance is
// the one loud chip, and its button says what Balance will do.
//
// Share has a strip of its own (`variant="share"`): the numbers that go on the plans, with
// nothing to change from there. Costs has its own too (src/costs/CostsTabs.tsx).

import { PausedChip } from '../speed/PausedChip'
import { useHeld } from '../plan/settled'
import { Fragment, type ReactNode, type RefObject } from 'react'
import { retainedText } from '../components/planNumbers'
import { estimatePhrase, shortMoney } from '../costs/format'
import { Icon } from '../nav/icons'
import { areaById, type NumberId } from '../nav/menu'
import { navigate } from '../nav/router'
import { tabRoute, type AppRoute } from '../nav/route'
import { ENGINEER_RULE, ENGINEER_WARNING } from '../checks/engineer'
import { TO_CHECK_ID, useSiteWarnings } from '../site/sync'
import { andList, m2, netText, slabBedText } from './format'
import { balanceWords, checksName, floorsText, type ChecksHeadline, type CostHeadline } from './headline'
import type { KeyNumbers } from './useKeyNumbers'
import type { Council } from '../checks/councils'
import { waitingWords, type CheckCounts } from '../checks/rules'
import { checkedAgainst } from '../checks/settings'
import type { Pathway } from '../checks/types'
import { ScrollCue } from './ScrollCue'
import { openPlace } from './useSite'
import { costsRoute, onGroundTabs } from './parts'
import { FLOOR_AREA_HOW } from '../plan/floorAreaWords'

/** Where each number lives. */
const HOME: Record<NumberId, [AppRoute['area'], string, string?]> = {
  'floor-area': ['design', 'more', 'rooms'],
  ffl: ['design', 'ground', 'place'],
  'cut-fill': ['design', 'ground', 'levelling'],
  retaining: ['design', 'ground', 'retaining'],
  'roof-height': ['design', 'roofs'],
  warnings: ['design', 'ground', 'levelling'],
  checks: ['review', 'checks'],
  'site-checks': ['site', 'features'],
  cost: ['review', 'costs', 'estimate'],
}

interface Props {
  route: AppRoute
  numbers: KeyNumbers | null
  /** The compliance checks' tally for the chosen pathway. */
  checks?: { pathway: Pathway; council: Council | null; counts: CheckCounts }
  /** The same checks' verdict, in Review › Checks' words. */
  verdict?: ChecksHeadline
  /** The estimate's total, where there is one. */
  cost?: CostHeadline
  /** Numbers already in view: on the plan or in the open panel or inspector, and where. */
  shown: Partial<Record<NumberId, string>>
  onBalance: () => void
  /** Open or close the Overview; left out while the project is still loading, when there is no Overview to open. */
  onOverview?: () => void
  /** A shared view: the checks chip opens its list of checks, to read. */
  onChecks?: () => void
  overviewOpen: boolean
  /** A shared view (src/share-links): the same numbers, as plain labels, with nothing to go to or change. */
  readOnly?: boolean
  /** Share's own strip: what goes on the plans, with no fixes offered. */
  variant?: 'share'
  /** The level being drawn on, so a house of several levels says that level's floor first. */
  level?: string
  /** What the strip says in place of the numbers while there are none (see ./drawn.ts). */
  emptyText?: string
}

function Chip({ id, label, shown, children, title, term, route, readOnly }: { id: NumberId; label: string; shown?: string; children: ReactNode; title?: string; term?: string; route: AppRoute; readOnly?: boolean }) {
  const [area, tab, item] = HOME[id]
  const go = () => openPlace({ kind: 'app', area, tab, item, view: areaById(area)!.tabs.find(t => t.id === tab)?.view ?? route.view, level: route.level, sel: route.sel })
  // A chip whose label is a planning word says what it means (src/guide/Term.tsx), with its own note under that.
  const note = shown ? [title, `Also ${shown}.`].filter(Boolean).join(' ') : title
  const tip = term ? { 'data-term': term, 'data-term-note': note } : { title: note }
  const body = (
    <>
      <span className="chip-label">{label}</span> {children}
    </>
  )
  // Already in view: still there to read, quieter, and no need to go anywhere for it.
  if (shown)
    return (
      <span className="chip echo" {...tip}>
        {body}
      </span>
    )
  if (readOnly)
    return (
      <span className="chip" {...tip}>
        {body}
      </span>
    )
  return (
    <button className="chip" onClick={go} {...tip}>
      {body}
    </button>
  )
}

export function SummaryStrip({ route, numbers: n, checks, verdict, cost, shown, onBalance, onOverview, onChecks, overviewOpen, readOnly = false, variant, level, emptyText = 'Key numbers show once the survey and plan load.' }: Props) {
  // New earthworks are being worked out for a change: the numbers on show are the last plan's until they arrive.
  const updating = useHeld(st => !!st.plan) && !readOnly
  // Easements and tree zones the plan reaches into: the amber ones only, as Site features counts them.
  const siteChecks = useSiteWarnings().filter(w => w.severity === 'attn').length
  const share = variant === 'share'
  // In Share nothing is changed from the strip: the earthworks' fix waits in Design › Ground.
  const calm = readOnly || share
  // A house of several levels: the floor being drawn first, then all of them.
  const here = n && n.levels.length > 1 && level ? n.levels.find(l => l.id === level) : undefined
  // Walls drawn with a gap in them enclose no floor: the Floor and Estimate chips stay and say so (LD-34).
  const openAll = !!n && n.floorArea === null && !!n.open?.length
  const openHere = !!here && !!n?.open?.includes(here.id)
  // The earthworks numbers lead on Design's ground tabs, where they're what each change moves.
  const earthworksFirst = onGroundTabs(route) && !share
  // Each chip, set out once; the order follows below.
  const verdictChip = (
    n && (
      <Fragment key="verdictChip">{verdict && share && <VerdictChip verdict={verdict} route={route} readOnly={readOnly} />}</Fragment>
    )
  )
  const openChip = (
    n && (
      <Fragment key="openChip">{openAll && <OpenOutlineChip route={route} readOnly={calm} />}</Fragment>
    )
  )
  const floorChip = (
    n && (
      <Fragment key="floorChip">{n.floorArea !== null && (
      <Chip
        id="floor-area"
        label={here ? `Floor, ${here.name}` : n.levels.length > 1 ? 'Floor, all levels' : 'Floor'}
        shown={shown['floor-area']}
        route={route}
        readOnly={readOnly}
        title={[FLOOR_AREA_HOW, ...n.levels.map(l => `${l.name}: ${m2(l.area)}`)].join('\n')}
      >
        {openHere ? (
          <>
            <b>—</b>
            <em className="chip-note"> {OUTLINE_OPEN.toLowerCase()}</em>
          </>
        ) : (
          <b>{m2(here ? here.area : n.floorArea)}</b>
        )}
        {here && <span className="chip-label">of {m2(n.floorArea)}</span>}
      </Chip>
    )}</Fragment>
    )
  )
  const checksChip = (
    n && (
      <Fragment key="checksChip">{checks && !share && <ChecksChip checks={checks} shown={shown.checks} route={route} readOnly={readOnly} onRead={onChecks} />}</Fragment>
    )
  )
  const costChip = (
    n && (
      <Fragment key="costChip">{cost && !shown.cost && <CostChip cost={cost} route={route} readOnly={readOnly} />}</Fragment>
    )
  )
  const costGhost = (
    n && (
      <Fragment key="costGhost">{cost && !cost.ready && openAll && (
      <span className="chip ghost" title={OUTLINE_OPEN_WHY}>
        Estimate <em>— {OUTLINE_OPEN.toLowerCase()}</em>
      </span>
    )}</Fragment>
    )
  )
  const fflChip = (
    n && (
      <Fragment key="fflChip"><Chip id="ffl" label={n.floors.length > 1 ? 'Floor levels (FFL)' : 'Floor level (FFL)'} shown={shown.ffl} route={route} readOnly={readOnly} term="ffl" title={n.floors.length > 1 ? n.floors.map(f => `${f.name}: RL ${f.rl.toFixed(2)}`).join('\n') : 'The ground floor’s level'}>
      <b>{floorsText(n.floors, n.ffl)}</b>
    </Chip></Fragment>
    )
  )
  const heightChip = (
    n && (
      <Fragment key="heightChip">{n.height != null && (
      <Chip id="roof-height" label="Building height" shown={shown['roof-height']} route={route} readOnly={readOnly} term="height" title="The highest point of the roof or walls above the natural ground under it, as Review › Checks measures it">
        <b>{n.height.toFixed(2)} m</b>
      </Chip>
    )}</Fragment>
    )
  )
  const earthChip = (
    n && (
      <Fragment key="earthChip">{n.earth &&
      (n.earth.outOfBalance && !shown['cut-fill'] && !calm ? (
        <span className="chip attn">
          <Icon name="warn" size={14} />
          <button className="attn-text" data-term="out-of-balance" onClick={() => navigate({ kind: 'app', area: 'design', tab: 'ground', item: 'levelling', view: 'plan', level: route.level, sel: route.sel })}>
            Out of balance<span className="attn-net"> · {netText(n.earth.net)}</span>
          </button>
          <button
            className="act"
            onClick={onBalance}
            title={
              n.earth.balancedRL === null
                ? 'Moving the floor can’t balance cut and fill here; see Cut and fill'
                : `Move the floor to RL ${n.earth.balancedRL.toFixed(2)}, where cut and fill are about equal, so less earth is trucked away or brought in`
            }
          >
            {balanceWords(n.ffl, n.earth.balancedRL)}
          </button>
        </span>
      ) : n.earth.outOfBalance && !shown['cut-fill'] && readOnly ? (
        <span className="chip attn">
          <Icon name="warn" size={14} />
          {/* Reading only: it opens the Overview, where cut and fill are set out. */}
          <button className="attn-text" onClick={onOverview} title="Open the Overview for the cut and fill numbers">
            Out of balance<span className="attn-net"> · {netText(n.earth.net)}</span>
          </button>
        </span>
      ) : (
        <Chip id="cut-fill" label="Cut · fill" shown={shown['cut-fill']} route={route} readOnly={readOnly} term="cut-fill" title={n.earth.bedOnly ? `The ${slabBedText(n.earth.net, n.earth.slabBed)}.` : undefined}>
          <b>
            {n.earth.cut.toFixed(1)} · {n.earth.fill.toFixed(1)} m³
          </b>
        </Chip>
      ))}</Fragment>
    )
  )
  const retainChip = (
    n && (
      <Fragment key="retainChip">{n.retaining && (
      <Chip
        id="retaining"
        label="Retained"
        shown={shown.retaining}
        route={route}
        readOnly={readOnly}
        term="retaining-wall"
        title={`The most earth a retaining wall holds back. Holds back up to ${retainedText(n.retaining.maxHeight)}${n.retaining.impliedTallest ? '. An implied wall: a vertical edge of the cut and fill, not drawn yet.' : ''}`}
      >
        <b>{n.retaining.maxHeight.toFixed(2)} m</b>
        {n.retaining.impliedTallest && <em className="chip-note"> implied</em>}
        {n.retaining.engineer && (
          <span className="badge warn" title={ENGINEER_RULE}>
            {ENGINEER_WARNING}
          </span>
        )}
      </Chip>
    )}</Fragment>
    )
  )
  const battersChip = (
    n && (
      <Fragment key="battersChip">{n.batters &&
      (calm && !shown.warnings ? (
        <span className="chip warn" data-term="batter" data-term-note={`The earthworks run past ${n.batters}: the slopes of earth at the edges of the cut and fill.`}>
          <i className="dot" /> Earth slopes (batters) cross {n.batters}
        </span>
      ) : shown.warnings ? (
        <span className="chip echo warn" data-term="batter" data-term-note={`The earthworks run past ${n.batters}: the slopes of earth at the edges of the cut and fill. Also ${shown.warnings}.`}>
          <i className="dot" /> Earth slopes (batters) cross {n.batters}
        </span>
      ) : (
        <button
          className="chip warn"
          onClick={() => navigate({ kind: 'app', area: 'design', tab: 'ground', item: 'levelling', view: 'plan', level: route.level, sel: route.sel })}
          data-term="batter"
          data-term-note={`The earthworks run past ${n.batters}: the slopes of earth at the edges of the cut and fill. Hold them back with a retaining wall, or move the house.`}
        >
          <i className="dot" /> Earth slopes (batters) cross {n.batters}
        </button>
      ))}</Fragment>
    )
  )
  const siteChip = (
    n && (
      <Fragment key="siteChip">{siteChecks > 0 &&
      !share &&
      (readOnly ? (
        <span className="chip warn" title="Easements and tree protection zones the house, driveway or cut and fill reach into.">
          <i className="dot" /> Site · {siteChecks} to check
        </span>
      ) : shown['site-checks'] ? (
        <span className="chip echo warn" title="Easements and tree protection zones the house, driveway or cut and fill reach into. Also in the panel.">
          <i className="dot" /> Site · {siteChecks} to check
        </span>
      ) : (
        <button
          className="chip warn"
          onClick={() => navigate(tabRoute(route, 'site', 'features'), { focus: TO_CHECK_ID })}
          title="Easements and tree protection zones the house, driveway or cut and fill reach into. Opens Site › Existing features."
        >
          <i className="dot" /> Site · {siteChecks} to check
        </button>
      ))}</Fragment>
    )
  )
  return (
    <div className={`summary-strip${share ? ' share-strip' : ''}${updating ? ' updating' : ''}`} role="region" aria-label="Key numbers" aria-busy={updating || undefined}>
      {!readOnly && <PausedChip />}
      <ScrollCue
        className="chips-cue"
        label="numbers"
        count
        onMore={onOverview}
        render={ref => (
          <div className="chips" ref={ref as RefObject<HTMLDivElement | null>}>
            {!n ? (
              <span className="chip ghost">{emptyText}</span>
            ) : (
              <>
                {/* In Earthworks the earthworks numbers come first, so they're the last to go behind "+3" (NU-09). */}
                {(earthworksFirst
                  ? [openChip, earthChip, retainChip, battersChip, fflChip, floorChip, checksChip, costChip, costGhost, heightChip, siteChip]
                  : [verdictChip, openChip, floorChip, checksChip, costChip, costGhost, fflChip, heightChip, earthChip, retainChip, battersChip, siteChip])}
              </>
            )}
          </div>
        )}
      />
      {onOverview && (
        <button className={`overview-button${overviewOpen ? ' on' : ''}`} onClick={onOverview} aria-expanded={overviewOpen}>
          Overview <Icon name={overviewOpen ? 'chevU' : 'chevD'} size={14} />
        </button>
      )}
    </div>
  )
}

/** What the Floor and Estimate chips say while the outside walls have a gap. */
const OUTLINE_OPEN = 'Outline not closed'
const OUTLINE_OPEN_WHY = 'The outside walls don’t join up all the way round, so there is no floor to measure or price yet. Close the gap and the floor area and the estimate come back.'

/** Floor, with no area to give: the walls don't close. It goes to the plan, where the gap is. */
function OpenOutlineChip({ route, readOnly }: { route: AppRoute; readOnly: boolean }) {
  const body = (
    <>
      <i className="dot" /> <span className="chip-label">Floor</span> <b>—</b> {OUTLINE_OPEN}
    </>
  )
  if (readOnly)
    return (
      <span className="chip warn" title={OUTLINE_OPEN_WHY}>
        {body}
      </span>
    )
  return (
    <button className="chip warn" title={`${OUTLINE_OPEN_WHY} Opens Design › Plan.`} onClick={() => navigate(tabRoute(route, 'design', 'plan'))}>
      {body}
    </button>
  )
}

/** What the strip waits for before it shows a figure. */
const BASICS = new Set(['outside walls', 'rooms', 'roof'])

/** "Estimate about $698k" or "Estimate $698k or more": the one phrase for it (estimatePhrase). */
export function EstimateWords({ total, under }: { total: number; under: boolean }) {
  const p = estimatePhrase(total, under)
  return (
    <>
      <span className="chip-label">Estimate</span> {p.before && <span className="chip-note">{p.before}</span>} <b>{p.figure}</b>
      {p.after && <span className="chip-note">{p.after}</span>}
    </>
  )
}

/** The estimate's total, to its tab. */
function CostChip({ cost, route, readOnly }: { cost: CostHeadline; route: AppRoute; readOnly: boolean }) {
  if (!cost.ready) return null
  // Under the guide for new houses, the figure is a floor: said here as on Review › Costs (HO-08).
  const floor = cost.under ? `. A floor, not a budget: new houses like it run ${shortMoney(cost.under.low)} to ${shortMoney(cost.under.high)} (Review › Costs)` : ''
  const title = `Likely ${shortMoney(cost.low)} to ${shortMoney(cost.high)}${cost.missing.length ? `. Incomplete: no ${cost.missing.join(', no ')}` : ''}${floor}`
  // Until the house has its walls, rooms and a roof, a dollar figure for a bare box misleads (U15):
  // the strip says what it still needs; Review › Costs keeps the working.
  const needs = cost.missing.filter(m => BASICS.has(m))
  const body = needs.length ? (
    <>
      <span className="chip-label">Estimate</span> <span className="chip-note">needs {andList(needs)}</span>
    </>
  ) : (
    <>
      <EstimateWords total={cost.total} under={!!cost.under} />
      {cost.missing.length > 0 && <span className="badge warn">Incomplete</span>}
    </>
  )
  if (readOnly)
    return (
      <span className="chip" title={title}>
        {body}
      </span>
    )
  return (
    <button className="chip" title={title} onClick={() => navigate(costsRoute(route, 'estimate'))}>
      {body}
    </button>
  )
}

/** Share's strip leads with the verdict, as the plans' checks sheet does. */
export function VerdictChip({ verdict, route, readOnly }: { verdict: ChecksHeadline; route: AppRoute; readOnly: boolean }) {
  const cls = `chip${verdict.word === 'fix' ? ' fail' : verdict.word === 'confirm' ? ' warn' : ''}`
  const body = (
    <>
      {(verdict.word === 'fix' || verdict.word === 'confirm') && <i className="dot" />}
      <span className="chip-label">{checksName(verdict.name)}</span> <b>{verdict.head}</b>
    </>
  )
  if (readOnly)
    return (
      <span className={cls} data-term={verdict.term} data-term-note={verdict.rest}>
        {body}
      </span>
    )
  return (
    <button className={cls} data-term={verdict.term} data-term-note={verdict.rest} onClick={() => navigate(tabRoute(route, 'review', 'checks'))}>
      {body}
    </button>
  )
}

/** The checks: a warning chip when something fails or needs checking, otherwise a quiet label (the strip is crowded on a phone). */
function ChecksChip({ checks: { pathway, council, counts }, shown, route, readOnly = false, onRead }: { checks: { pathway: Pathway; council: Council | null; counts: CheckCounts }; shown?: string; route: AppRoute; readOnly?: boolean; onRead?: () => void }) {
  const name = checksName(pathway === 'cdc' ? 'CDC' : 'DA')
  const term = pathway === 'cdc' ? 'cdc' : 'da'
  const go = () => navigate({ kind: 'app', area: 'review', tab: 'checks', view: route.view, level: route.level, sel: route.sel })
  const loud = counts.fail + counts.warn > 0
  const against = checkedAgainst(pathway, council)
  const note = shown ? `${against} Also ${shown}.` : against
  const parts = [counts.fail && `${counts.fail} to fix`, counts.warn && `${counts.warn} to confirm`].filter(Boolean).join(' · ')
  if (shown || !loud) {
    // A design that isn't drawn enough to check says so before anything passes.
    const text = loud ? parts : counts.incomplete ? waitingWords(counts).join(' · ') : counts.unknown ? `${counts.unknown} fact${counts.unknown > 1 ? 's' : ''} to add` : 'OK'
    const cls = shown ? 'chip echo' : 'chip ghost'
    if (readOnly && onRead && !shown)
      return (
        <button className={cls} onClick={onRead} title="See each check">
          {name} <em>{text}</em>
        </button>
      )
    if (readOnly || shown)
      return (
        <span className={cls} data-term={term} data-term-note={note}>
          {name} <em>{text}</em>
        </span>
      )
    return (
      <button className={cls} onClick={go} data-term={term} data-term-note={note}>
        {name} <em>{text}</em>
      </button>
    )
  }
  if (readOnly && onRead)
    return (
      <button className={`chip ${counts.fail ? 'fail' : 'warn'}`} onClick={onRead} title="See each check">
        <i className="dot" /> {name} · {parts}
      </button>
    )
  if (readOnly)
    return (
      <span className={`chip ${counts.fail ? 'fail' : 'warn'}`} data-term={term} data-term-note={against}>
        <i className="dot" /> {name} · {parts}
      </span>
    )
  return (
    <button className={`chip ${counts.fail ? 'fail' : 'warn'}`} onClick={go} data-term={term} data-term-note={against}>
      <i className="dot" /> {name} · {parts}
    </button>
  )
}
