// Review › Costs: its two parts, Estimate and Quotes; the folds in Estimate (the material choices
// at its head, Rates and About the estimate at its foot); the strip's line; and the card beside
// the plan that says what a line measures. Everything reads the one estimate (src/costs/estimate.ts) worked
// out from the design's own quantities.

import { PausedChip } from '../speed/PausedChip'
import { useEffect, useMemo, useState, type FormEvent, type ReactNode, type RefObject } from 'react'
import { Icon } from '../nav/icons'
import { areaById, type NumberId } from '../nav/menu'
import { navigate, useRouter } from '../nav/router'
import { tabRoute, type AppRoute } from '../nav/route'
import { floorTypeInfo } from '../plan/floorTypes'
import { usePhone } from '../phone/device'
import { shareOrSave } from '../phone/share'
import { saveFile } from '../lib/download'
import { fileSafe } from '../print/export'
import { projectTitle } from '../share/project'
import { m2 } from '../shell/format'
import { ScrollCue } from '../shell/ScrollCue'
import { useLoaded, type Loaded } from '../shell/useSite'
import { Waiting } from '../shell/tabs/Waiting'
import { CHOICE_LINES, choiceDeltas, groupQuoteId, quotedGroup, rateFor, type ChoiceDelta, type CostLine, type Estimate } from './estimate'
import { TRADES } from './buildup'
import { PRICE_SOURCES, priceFor, priceUnitText, type StartingPrice } from './prices'
import { atName, bridgeSteps, choiceMovesText, partPrice, partQty, crossCheckText, dateText, delta, estimateCsv, finishName, incompleteText, money, NO_TOTAL, parseMoney, qtyText, rateText, shortMoney } from './format'
import { today, type CostsData } from './model'
import {
  CHOICE_GROUPS,
  CHOICES,
  CONTINGENCY,
  FINISH_GUIDE_SOURCE,
  finishGuide,
  GROUPS,
  MARGIN,
  NOT_COUNTED,
  OWNER_BUILDER,
  RANGE,
  RATE_GROUPS,
  RATES_AS_AT,
  SOURCES,
  STARTING_RATES,
  type ChoiceGroup,
  type RateId,
} from './rates'
import { useCosts, type Pointed } from './store'
import { keepAndStay, settled } from '../components/fieldKeys'
import { EstimateWords, VerdictChip } from '../shell/SummaryStrip'
import type { ChecksHeadline } from '../shell/headline'
import { useEstimate, useFeeContext, useQuantities, useSiteWorks } from './useEstimate'
import { useKeptScroll } from '../shell/keptScroll'
import { COSTS_PARTS, costsRoute, goCosts, useParts, type CostsPart } from '../shell/parts'
import { PartSwitch } from '../shell/PartSwitch'
import { useFoldFocus } from '../nav/foldFocus'
import { FLOOR_AREA_HOW } from '../plan/floorAreaWords'
import { LookLine } from './FinishLinks'

/** The route now: links from here keep its floor and selection. */
const here = (): AppRoute => {
  const r = useRouter.getState().route
  return r.kind === 'app' ? r : { kind: 'app', area: 'review', tab: 'costs', view: 'plan' }
}

/** Go to where a line's quantity lives: "design/roofs", or a part or More item of a tab, "design/ground/levelling". */
function goAt(at: string) {
  const [area, tab, item] = at.split('/')
  const a = areaById(area)
  if (a) navigate(tabRoute(here(), a.id, tab), item ? { focus: item } : {})
}

const commit = (fn: (d: CostsData) => CostsData) => useCosts.getState().commit(fn)

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

/** Open Rates (the fold at the foot of Estimate), at one rate when it's given (its group unfolded, its box ready to type in), or at a trade's prices. */
function openRates(id: RateId | `trade:${string}` | null = null) {
  useCosts.setState({ rateAt: id })
  goCosts('cost-rates')
}

/** What a line points out, in words, for the card over the plan. */
const pointedOf = (l: CostLine): Pointed => ({
  line: l.id,
  label: l.label,
  what: [l.missing ?? l.from, qtyText(l)].filter(Boolean).join(' · '),
  target: l.missing ? null : l.target,
})

// ---------------------------------------------------------------------------
// The tab: one part at a time

/** Review › Costs: Estimate or Quotes, switched under the panel's title as Design › Ground's parts are. */
export function CostsTab() {
  const part = useParts(s => s.costs)
  const go = (p: CostsPart) => navigate(costsRoute(useRouter.getState().route, p))
  return (
    <>
      <PartSwitch label="Parts of Costs" parts={COSTS_PARTS} on={part} go={go} />
      {part === 'quotes' ? <QuotesTab /> : <EstimateTab />}
    </>
  )
}

// ---------------------------------------------------------------------------
// Estimate

export function EstimateTab() {
  const d = useLoaded()
  return d ? <EstimateBody d={d} /> : <Waiting />
}

function EstimateBody({ d }: { d: Loaded }) {
  const e = useEstimate(d)
  const open = useCosts(s => s.open)
  const opened = useCosts(s => s.opened?.line ?? null)
  const phone = usePhone()
  const ob = e.who === 'owner'
  // The list keeps its place if it's drawn afresh while in use (src/shell/keptScroll.ts).
  const list = useKeptScroll<HTMLDivElement>('estimate-list')
  // Leaving the estimate stops pointing at its lines (a hovered line unmounts without a mouseleave).
  useEffect(() => () => useCosts.setState({ hover: null, opened: null }), [])
  const download = () => {
    // A byte order mark first, so Excel reads "m²" and "’" as they are (it takes a bare UTF-8 CSV for Windows-1252).
    const f = { name: `${fileSafe(projectTitle(d.plan))}-estimate.csv`, data: `\uFEFF${estimateCsv(e, projectTitle(d.plan), RATES_AS_AT)}`, type: 'text/csv' }
    if (phone) void shareOrSave(f, `${projectTitle(d.plan)}: estimate`)
    else saveFile(f.name, f.data, f.type)
  }
  return (
    <div className={`costs-est${ob ? ' ob' : ''}`}>
      <div className="ce-total">
        {e.ready ? (
          <div>
            <div className="ce-big tnum">{money(e.total)}</div>
            <div className="ce-range tnum">
              Likely {money(e.low)} to {money(e.high)}
            </div>
            <div className="ce-range-why">± {Math.round(RANGE * 100)}% on what’s counted: an early estimate is this rough.</div>
            {e.missing.length > 0 && <div className="ce-incomplete">{incompleteText(e.missing)}</div>}
          </div>
        ) : (
          <div>
            <div className="ce-big ce-none">No total yet</div>
            <div className="ce-range">{NO_TOTAL}</div>
          </div>
        )}
        <dl className="ce-right tnum">
          <div title={FLOOR_AREA_HOW}>
            <dt>Floor area</dt>
            <dd>{e.floorArea > 0 ? m2(e.floorArea) : '—'}</dd>
          </div>
          <div title="The whole estimate per m² of floor: site works, outside, fees and contingency included">
            <dt>All in</dt>
            <dd>{e.perM2 === null ? '—' : `${money(e.perM2)}/m²`}</dd>
          </div>
          <div title="The house itself per m² of floor, with the builder’s margin: no site works, outside works, fees or contingency. The finish guides measure this.">
            <dt>House only</dt>
            <dd>{e.housePerM2 === null ? '—' : `${money(e.housePerM2)}/m²`}</dd>
          </div>
        </dl>
        <FinishGuide e={e} />
        {ob && e.ready && (
          <>
            <div className="ce-split" role="img" aria-label={`Materials and fees ${money(e.materials)}, labour ${money(e.labour)}`}>
              <i style={{ width: `${e.total > 0 ? (100 * e.materials) / e.total : 0}%` }} />
            </div>
            <div className="ce-split-labels tnum">
              <span>Materials and fees {money(e.materials)}</span>
              <span>Labour, if you hire trades {money(e.labour)}</span>
            </div>
          </>
        )}
      </div>
      <WhoBuilds />
      <div className="ce-list" ref={list}>
        <MaterialsFold d={d} />
        {/* A table to a screen reader (item, quantity, rate, amount), with the look of a folded list (AX-24). */}
        <div role="table" aria-label="Estimate" className="ce-table">
          <div role="rowgroup" className="ce-sr">
            <div role="row">
              <span role="columnheader">Item</span>
              <span role="columnheader">Quantity</span>
              <span role="columnheader">{ob ? 'Materials and fees' : 'Rate'}</span>
              <span role="columnheader">{ob ? 'Labour' : 'Amount'}</span>
            </div>
          </div>
          {e.groups.map(g => {
            const on = open.includes(g.id)
            return (
              <div key={g.id} role="rowgroup" className={`ce-grp${on ? ' open' : ''}${g.id === 'gov' ? ' gov' : ''}`}>
                <div role="row" className="ce-gh" onClick={() => useCosts.getState().toggleGroup(g.id)}>
                  <span role="rowheader" className="ce-gl">
                    <button className="ce-fold" aria-expanded={on}>
                      <Icon name="chevR" size={14} />
                      {g.label}
                    </button>
                    {g.quoted > 0 && <span className="ce-qchip">{g.whole ? 'Group quoted' : `${g.quoted} ${g.id === 'gov' ? 'from council' : 'quoted'}`}</span>}
                  </span>
                  <Tail ob={ob}>{money(g.total)}</Tail>
                </div>
                {on && (
                  <div role="none" className="ce-lines">
                    {g.id === 'gov' && <Wide className="muted small ce-gov-note">Rough figures from the NSW scales and the council’s plan. Open a line to put in the council’s own figure.</Wide>}
                    {ob && (
                      <div className="ce-colhead" aria-hidden="true">
                        <span />
                        <span>Quantity</span>
                        <span>Materials</span>
                        <span>Labour</span>
                      </div>
                    )}
                    {g.lines.map(l => (
                      <Line key={l.id} l={l} ob={ob} on={opened === l.id} />
                    ))}
                  </div>
                )}
              </div>
            )
          })}
          <Summary e={e} />
        </div>
        <BridgeTable e={e} />
        <FootFold id="cost-rates" title="Rates" says="Every rate and price, to change for this project">
          <RatesSection />
        </FootFold>
        <FootFold id="cost-about" title="About the estimate" says="How it is worked out, and where the figures come from">
          <AboutCostsSection />
        </FootFold>
      </div>
      <div className="ce-foot">
        <p className="muted">
          Starting rates are rough NSW {RATES_AS_AT.slice(-4)} figures:{' '}
          <button className="link" onClick={() => openRates()}>
            Change rates
          </button>
          . Add a quote and it replaces the estimate on its line.
        </p>
        <button className="secondary" onClick={download}>
          <Icon name="download" size={15} /> Download CSV
        </button>
      </div>
    </div>
  )
}

/** A row's cells after its name: the amount under the money columns, and nothing under the others, so each lines up with its header. */
function Tail({ ob, children }: { ob: boolean; children: ReactNode }) {
  return (
    <>
      <span role="cell" className="ce-fill" aria-colspan={ob ? undefined : 2} />
      <span role="cell" className="ce-amt tnum" aria-colspan={ob ? 2 : undefined}>
        {children}
      </span>
    </>
  )
}

/** A row that is one cell across the table: a note, or a line's quote form. */
function Wide({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div role="row" className={className}>
      <div role="cell" aria-colspan={4}>
        {children}
      </div>
    </div>
  )
}

/**
 * Under the groups, always unfolded: what they come to, the builder's margin, the contingency and
 * the total, so the two biggest additions aren't hidden in a group of their own.
 */
function Summary({ e }: { e: Estimate }) {
  const ob = e.who === 'owner'
  return (
    <div className="ce-sum tnum" role="rowgroup">
      <div className="ce-sum-row" role="row">
        <span role="rowheader">Subtotal</span>
        <Tail ob={ob}>{money(e.subtotal)}</Tail>
      </div>
      {e.who === 'builder' ? (
        <div className="ce-sum-row" role="row" onMouseEnter={() => useCosts.setState({ hover: null })}>
          <span role="rowheader">
            Builder’s margin <SharePct label="Builder’s margin" value={e.margin.share} onCommit={v => commit(x => ({ ...x, margin: v }))} />
            <small>Overheads and profit, on the building work</small>
          </span>
          <Tail ob={ob}>+{money(e.margin.amount)}</Tail>
        </div>
      ) : (
        <div className="ce-sum-row muted" role="row">
          <span role="rowheader">
            No builder’s margin
            <small>You build it, as owner-builder</small>
          </span>
          <Tail ob={ob}>$0</Tail>
        </div>
      )}
      <div className="ce-sum-row" role="row">
        <span role="rowheader">
          Contingency <SharePct label="Contingency" value={e.contingency.share} onCommit={v => commit(x => ({ ...x, contingency: v }))} />
          <small>For what can’t be seen yet, on everything above</small>
        </span>
        <Tail ob={ob}>+{money(e.contingency.amount)}</Tail>
      </div>
      <div className="ce-sum-row total" role="row">
        <span role="rowheader">Total</span>
        <Tail ob={ob}>{e.ready ? money(e.total) : '—'}</Tail>
      </div>
      <Wide className="muted small ce-sum-note">
        Type a new margin or contingency in its box above.{' '}
        <button className="link" onClick={() => openRates()}>
          Rates
        </button>{' '}
        has them too, with every other rate.
      </Wide>
    </div>
  )
}

/** Folds opened this visit: they stay as left when Costs is left and come back to, or its part switched. */
const unfolded = new Set<string>()

/** A fold's open state, kept for the visit, that a link or ⌘K result naming it opens (TAB_FOLDS in ../nav/menu.ts). */
function useFold<T extends HTMLElement>(id: string) {
  const [on, setOn] = useState(() => unfolded.has(id))
  const set = (v: boolean) => {
    if (v) unfolded.add(id)
    else unfolded.delete(id)
    setOn(v)
  }
  const ref = useFoldFocus<T>(id, () => set(true))
  return { on, set, ref }
}

/** A share of the total (the margin, the contingency) to type over where it shows, as a percentage; Rates lists the same two. */
function SharePct({ label, value, onCommit }: { label: string; value: number; onCommit: (v: number) => void }) {
  const shown = String(Number((value * 100).toFixed(1)))
  const [editing, setEditing] = useState<string | null>(null)
  const commitText = () => {
    const t = editing
    setEditing(null)
    const n = t === null ? null : parseMoney(t)
    if (n === null || n > 100) return
    if (Math.abs(n / 100 - value) > 1e-9) onCommit(n / 100)
  }
  return (
    <span className="ce-pct">
      <input
        aria-label={`${label}, percent`}
        inputMode="decimal"
        value={editing ?? shown}
        onChange={e => setEditing(e.target.value)}
        onBlur={commitText}
        onClick={e => e.stopPropagation()}
        data-settled={settled(editing, shown)}
        onKeyDown={e => {
          if (e.key === 'Enter') keepAndStay(e.target as HTMLInputElement)
          if (e.key === 'Escape') {
            setEditing(null)
            ;(e.target as HTMLInputElement).blur()
          }
        }}
      />
      %
    </span>
  )
}

/** The material choices, folded into the estimate: a line that says what's picked, opening to the chips and what each choice prices. */
function MaterialsFold({ d }: { d: Loaded }) {
  const { on, set, ref } = useFold<HTMLDivElement>('materials')
  const choices = useCosts(s => s.data.choices)
  const picked = CHOICE_GROUPS.map(g => CHOICES[g].options.find(o => o.id === choices[g])?.label)
    .filter(Boolean)
    .join(' · ')
  return (
    <div ref={ref} className={`ce-grp ce-mat${on ? ' open' : ''}`}>
      <button className="ce-gh" aria-expanded={on} onClick={() => set(!on)}>
        <Icon name="chevR" size={14} />
        <span className="ce-gl">Materials</span>
        <span className="ce-picked">{picked} finish</span>
        <span />
      </button>
      {on && (
        <div className="ce-lines">
          <LookLine />
          <MaterialRows d={d} detail />
          <p className="muted small">Each choice shows what it adds or saves against the one picked now, with every other line as it is. How the floor is built is chosen in Design › Levels, where it also sets the earthworks.</p>
        </div>
      )}
    </div>
  )
}

/** A fold at the foot of the estimate's list (Rates, About the estimate): collapsed until asked for. */
function FootFold({ id, title, says, children }: { id: string; title: string; says: string; children: ReactNode }) {
  const { on, set, ref } = useFold<HTMLDivElement>(id)
  return (
    <div ref={ref} id={`costs-${id}`} className={`ce-grp ce-footfold${on ? ' open' : ''}`}>
      <button className="ce-gh" aria-expanded={on} onClick={() => set(!on)}>
        <Icon name="chevR" size={14} />
        <span className="ce-gl">{title}</span>
        <span className="ce-picked">{says}</span>
        <span />
      </button>
      {on && <div className="ce-footfold-body">{children}</div>}
    </div>
  )
}

function WhoBuilds() {
  const who = useCosts(s => s.data.who)
  const margin = useCosts(s => s.data.margin)
  return (
    <div className="ce-who">
      <span className="muted">Who builds it</span>
      <div className="ce-seg" role="group" aria-label="Who builds it">
        {(
          [
            ['builder', 'A builder'],
            ['owner', 'Me, as owner-builder'],
          ] as const
        ).map(([id, label]) => (
          <button key={id} className={who === id ? 'on' : ''} aria-pressed={who === id} onClick={() => commit(d => ({ ...d, who: id }))}>
            {label}
          </button>
        ))}
      </div>
      <p className="ce-who-says">
        {who === 'owner'
          ? 'Leaves out the builder’s margin and adds the owner-builder permit and course. You hire and run the trades; the lines split into materials and labour.'
          : `A builder runs the job and adds ${Math.round(margin * 100)}% for overheads and profit on the building work.`}
      </p>
    </div>
  )
}

function Line({ l, ob, on }: { l: CostLine; ob: boolean; on: boolean }) {
  // What a built-up line is made of: folded to start.
  const made = useCosts(s => s.made.includes(l.id))
  const point = () => useCosts.setState({ hover: pointedOf(l) })
  const unpoint = () => {
    if (useCosts.getState().hover?.line === l.id) useCosts.setState({ hover: null })
  }
  const toggle = () => useCosts.setState(s => ({ opened: s.opened?.line === l.id ? null : pointedOf(l) }))
  const what = (
    <>
      {l.label}
      <small>{l.quote ? `${l.group === 'gov' ? 'Your figure' : l.byGroup ? 'Part of the group’s quote' : 'Quote'} · ${l.quote.from || 'no name given'}` : (l.missing ?? l.from)}</small>
    </>
  )
  // The line's name opens it (a quote, where its quantity comes from); a click anywhere on the row does too.
  return (
    <div role="none" className={`ce-ln${on ? ' on' : ''}${l.missing ? ' missing' : ''}`} onMouseEnter={point} onMouseLeave={unpoint}>
      <div role="row" className="ce-ln-main" onClick={l.computed ? undefined : toggle}>
        <span role="rowheader" className="ce-what">
          {l.computed ? (
            what
          ) : (
            <button className="ce-fold" aria-expanded={on} onFocus={point} onBlur={unpoint} title={on ? undefined : l.group === 'gov' ? 'Put in the council’s own figure' : l.quote && !l.byGroup ? 'Change or remove the quote' : 'Add a quote for this line'}>
              {what}
            </button>
          )}
          {l.parts && (
            <button
              className="link ce-made-fold"
              aria-expanded={made}
              aria-label={`What ${l.label.toLowerCase()} is made of: ${l.parts.length} items`}
              onClick={ev => {
                ev.stopPropagation()
                useCosts.getState().toggleMade(l.id)
              }}
            >
              <Icon name="chevR" size={12} />
              What it’s made of
            </button>
          )}
          {l.ownRate && l.rateId && (
            <span className="ce-own-rate small">
              Using your own rate. Clear it to price from materials.{' '}
              <button
                className="link"
                onClick={ev => {
                  ev.stopPropagation()
                  clearRate(l.rateId!)
                }}
              >
                Clear it
              </button>
            </span>
          )}
          {l.link && (
            <button
              className="link ce-ln-link"
              onClick={ev => {
                ev.stopPropagation()
                goAt(l.link!.at)
              }}
            >
              {l.link.label}
            </button>
          )}
        </span>
        <span role="cell" className="ce-qty tnum">
          {qtyText(l)}
        </span>
        {ob ? (
          <>
            <span role="cell" className={`ce-amt tnum${l.quote ? ' quoted' : ''}`}>
              {money(l.materials)}
            </span>
            <span role="cell" className="ce-amt tnum muted">
              {money(l.labour)}
            </span>
          </>
        ) : (
          <>
            <span role="cell" className={`ce-rate tnum${l.unit === 'item' ? ' item' : ''}`}>
              {/* The line's rate opens it in Costs › Rates, ready to change. */}
              {l.rate !== null && l.rateId && (
                <button
                  className="ce-rate-link"
                  title={l.parts ? 'Change the prices it’s made of' : 'Change this rate'}
                  aria-label={`${l.unit === 'item' ? 'Rate' : rateText(l.rate, l.unit, !!l.parts)}: change the ${l.parts ? 'prices' : 'rate'} for ${l.label}`}
                  onClick={ev => {
                    ev.stopPropagation()
                    openRates(l.parts && l.trade ? `trade:${l.trade}` : l.rateId)
                  }}
                >
                  {l.unit === 'item' ? 'rate' : rateText(l.rate, l.unit, !!l.parts)}
                </button>
              )}
            </span>
            <span role="cell" className={`ce-amt tnum${l.quote ? ' quoted' : ''}`}>
              {money(l.amount)}
              {l.quote && <s>{money(l.estimate)}</s>}
            </span>
          </>
        )}
      </div>
      {made && l.parts && <Parts l={l} ob={ob} />}
      {on && (
        <Wide>
          <QuoteForm l={l} onDone={() => useCosts.setState({ opened: null })} />
        </Wide>
      )}
    </div>
  )
}

/** Clear a flat rate the project changed: back to the starting rate, or for a built-up line, to its materials. */
function clearRate(id: RateId) {
  commit(x => {
    const rates = { ...x.rates }
    delete rates[id]
    return { ...x, rates }
  })
}

/** Under a built-up line, opened: each thing it's made of, how many, the price and the amount. */
function Parts({ l, ob }: { l: CostLine; ob: boolean }) {
  return (
    <div role="none" className="ce-parts">
      {l.parts!.map(c => (
        <div key={c.id} role="row" className="ce-ln-main ce-part">
          <span role="rowheader" className="ce-what">
            {c.label}
            <small>{c.kind === 'labour' ? 'Labour' : 'Materials'}</small>
          </span>
          <span role="cell" className="ce-qty tnum">
            {partQty(c)}
          </span>
          {ob ? (
            <>
              <span role="cell" className="ce-amt tnum">
                {c.kind === 'materials' ? money(c.amount) : ''}
              </span>
              <span role="cell" className="ce-amt tnum muted">
                {c.kind === 'labour' ? money(c.amount) : ''}
              </span>
            </>
          ) : (
            <>
              <span role="cell" className="ce-rate tnum">
                {partPrice(c)}
              </span>
              <span role="cell" className="ce-amt tnum">
                {money(c.amount)}
              </span>
            </>
          )}
        </div>
      ))}
      {l.quote && <Wide className="muted small ce-part-note">The quote replaces these: they are how the estimate was worked out.</Wide>}
    </div>
  )
}

/** A quote for a line: what it is and who it's from. It replaces the line's estimate. */
function QuoteForm({ l, onDone }: { l: CostLine; onDone: () => void }) {
  // A line under its group's quote has none of its own: a quote here is its own, in place of its share.
  const own = l.byGroup ? null : l.quote
  const [amount, setAmount] = useState(own ? String(Math.round(own.amount * 100) / 100) : '')
  const [from, setFrom] = useState(own?.from ?? '')
  const value = parseMoney(amount)
  const save = (ev: FormEvent) => {
    ev.preventDefault()
    if (value === null) return
    commit(d => ({ ...d, quotes: { ...d.quotes, [l.id]: { amount: value, from: from.trim(), date: own?.date ?? today() } } }))
    onDone()
  }
  const remove = () => {
    commit(d => {
      const quotes = { ...d.quotes }
      delete quotes[l.id]
      return { ...d, quotes }
    })
    onDone()
  }
  // A council or government fee takes the council's own figure in place of the rough one.
  const fee = l.group === 'gov'
  return (
    <form className="ce-quote" onSubmit={save}>
      <div className="ce-quote-row">
        <input
          aria-label={fee ? `${l.label}, dollars` : `Quote for ${l.label}, dollars, GST included`}
          placeholder={fee ? 'Amount, $' : 'Quote, $'}
          inputMode="decimal"
          value={amount}
          onChange={e => setAmount(e.target.value)}
          autoFocus
        />
        <input aria-label={fee ? 'Where the figure is from' : 'Who the quote is from'} placeholder={fee ? 'From (council)' : 'From'} value={from} onChange={e => setFrom(e.target.value)} />
        <button type="submit" className="secondary" disabled={value === null}>
          {fee ? (own ? 'Update' : 'Use this figure') : own ? 'Update quote' : 'Use this quote'}
        </button>
        {own && (
          <button type="button" className="link" onClick={remove}>
            {fee ? 'Back to the rough figure' : 'Remove quote'}
          </button>
        )}
      </div>
      <p className="muted small">
        {own ? `${fee ? 'Added' : 'Quoted'} ${dateText(own.date)}. ` : ''}
        {l.byGroup && `Its share of the quote for the whole group, from ${l.quote!.from || 'no name given'}: a quote here takes its place. `}
        {fee && `Rough figure ${money(l.estimate)}. `}
        {l.missing ? `${l.missing}. ` : ''}
        {l.at && (
          <>
            {fee ? 'Council and pathway from' : 'Quantity from'}{' '}
            <span className="ce-nowrap">
              <button type="button" className="link" onClick={() => goAt(l.at!)}>
                {atName(l.at)}
              </button>
              .
            </span>{' '}
          </>
        )}
        {l.rateId && l.rate !== null && (
          <>
            {l.parts ? `Built up from what it’s made of, ${rateText(l.rate, l.unit, !!l.parts)}` : `Rate ${rateText(l.rate, l.unit, !!l.parts)}`}:{' '}
            <span className="ce-nowrap">
              <button type="button" className="link" onClick={() => openRates(l.parts && l.trade ? `trade:${l.trade}` : l.rateId)}>
                {l.parts ? 'change the prices' : 'change it'}
              </button>
              .
            </span>
          </>
        )}
      </p>
    </form>
  )
}

// ---------------------------------------------------------------------------
// Materials

/** The rows of material choices, each option with what it adds or saves against the one chosen. */
function MaterialRows({ d, detail = false }: { d: Loaded; detail?: boolean }) {
  const q = useQuantities(d)
  const data = useCosts(s => s.data)
  const fees = useFeeContext(d)
  const site = useSiteWorks()
  const deltas = useMemo(() => choiceDeltas(q, data, fees, site), [q, data, fees, site])
  const e = useEstimate(d)
  const floor = q.ground ? q.ground.parts.map(p => floorTypeInfo(p.type).label).join(' and ') : 'No floor yet'
  return (
    <div className={`cm-rows${detail ? ' detail' : ''}`}>
      <div className="cm-row">
        <span className="cm-k">Floor</span>
        <span className="cm-linked">
          {floor} · from{' '}
          <button className="link" onClick={() => goAt('design/floors')}>
            Design › Levels
          </button>
        </span>
      </div>
      {CHOICE_GROUPS.map(g => (
        <div key={g} className="cm-row">
          <span className="cm-k">{CHOICES[g].label}</span>
          <div>
            <div className="cm-chips" role="group" aria-label={CHOICES[g].label}>
              {CHOICES[g].options.map(o => {
                const on = data.choices[g] === o.id
                const dv = deltas[g][o.id].total
                return (
                  <button key={o.id} className={`cm-chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => commit(x => ({ ...x, choices: { ...x.choices, [g]: o.id } }))}>
                    <span>{o.label}</span>
                    {/* Its line is kept when there's nothing to say, so the chips stay the same size. */}
                    {!on && Math.round(dv) !== 0 ? <em className="tnum">{delta(dv)}</em> : <em aria-hidden="true">{'\u00a0'}</em>}
                  </button>
                )
              })}
            </div>
            {detail && <ChoiceNote g={g} e={e} deltas={deltas[g]} />}
          </div>
        </div>
      ))}
    </div>
  )
}

/**
 * The cross-check under the headline: what the NSW guide for the finish picked would make the same
 * design, where the estimate sits against it, and what to make of that in a sentence. One figure
 * is the estimate; this one only checks it (HO-08). While the estimate is missing things (no
 * windows, say) the house reads cheap for the wrong reason, so it says what to draw instead of
 * comparing.
 */
export function FinishGuide({ e }: { e: Estimate }) {
  if (e.housePerM2 === null || !e.guide) return null
  const g = finishGuide(e.finish)
  const name = finishName(e)
  if (e.against === null)
    return (
      <p className="ce-guide tnum" title={FINISH_GUIDE_SOURCE}>
        <span>
          {name} finish guide {money(g.low)} to {money(g.high)} per m² of the house
        </span>
        <span className="ce-guide-wait">Compare once the estimate is complete</span>
      </p>
    )
  const tag = e.against === 'in' ? 'The estimate is within it' : e.against === 'under' ? 'The estimate is under it' : 'The estimate is over it'
  const text = crossCheckText(e)
  // The verdict leads, in the under case, so it is what gets read.
  const lead = e.against === 'under' ? text.slice(0, text.indexOf('.') + 1) : ''
  return (
    <div className="ce-guide" role="group" aria-label="Cross-check" title={FINISH_GUIDE_SOURCE}>
      <p className="ce-two tnum">
        <span className="ce-guide-k">Cross-check</span>
        <span>
          A new house at a {name.toLowerCase()} finish{' '}
          <b>
            {shortMoney(e.guide.low)} to {shortMoney(e.guide.high)}
          </b>
        </span>
        <span className={`ce-guide-tag ${e.against}`}>{tag}</span>
      </p>
      <p className="ce-why">
        {lead && <b>{lead}</b>}
        {text.slice(lead.length)}
        {e.bridge && (
          <>
            {' '}
            <button
              className="link"
              onClick={() => reveal(document.getElementById(BRIDGE_ID))}
            >
              What’s not in the quantities yet
            </button>
          </>
        )}
      </p>
    </div>
  )
}

const BRIDGE_ID = 'ce-bridge'

/**
 * Bring something in the estimate's list into view and put the focus on it. Only the list (on a
 * phone, the page) scrolls: scrollIntoView would also shift the panel under the strip.
 */
function reveal(el: HTMLElement | null) {
  if (!el) return
  let box = el.parentElement
  while (box && !(box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement
  box?.scrollTo({ top: box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - 8 })
  el.focus({ preventScroll: true })
}

/**
 * Under the total, for an estimate that sits under the guide: the sum from one to the other, so
 * the two figures on the screen are one story. Each row is what it is, in dollars, and they add
 * up to the cross-check's low end.
 */
function BridgeTable({ e }: { e: Estimate }) {
  const b = bridgeSteps(e)
  if (!b) return null
  return (
    <table className="ce-bridge tnum" id={BRIDGE_ID} tabIndex={-1}>
      <caption>
        What’s not in the quantities yet
        <small>From the estimate up to the low end of the cross-check. Not a quote: prices from builders replace it.</small>
      </caption>
      <thead className="ce-sr">
        <tr>
          <th scope="col">Step</th>
          <th scope="col">Amount</th>
        </tr>
      </thead>
      <tbody>
        {b.steps.map((x, i) => (
          <tr key={x.label}>
            <th scope="row">
              {x.label}
              {x.note && <small>{x.note}</small>}
            </th>
            <td>
              {i > 0 && '+'}
              {money(x.amount)}
            </td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">{b.to.label}</th>
          <td>{money(b.to.amount)}</td>
        </tr>
      </tfoot>
    </table>
  )
}

/** The rough guides for each finish level, in a line. */
const guidesText = () =>
  CHOICES.finish.options
    .map(o => {
      const g = finishGuide(o.id)
      return `${o.label} ${money(g.low)} to ${money(g.high)}`
    })
    .join(', ')

/** Which lines a choice prices and how much they come to now, the other lines an option changes, and whether they're quoted. */
function ChoiceNote({ g, e, deltas }: { g: ChoiceGroup; e: Estimate; deltas: Record<string, ChoiceDelta> }) {
  const lines = e.lines.filter(l => CHOICE_LINES[g].includes(l.id))
  if (!lines.length) return <p className="muted small">Nothing in the design uses it yet.</p>
  const moves = choiceMovesText(g, e, deltas)
  const words =
    g === 'finish'
      ? `Scales ${lines.map(l => l.label.toLowerCase()).join(', ')}: ${money(lines.reduce((t, l) => t + l.amount, 0))} now.`
      : lines
          .map(l =>
            l.missing
              ? `${l.label}: ${l.missing.toLowerCase()}.`
              : // Walls drawn as masonry keep their own price whatever is picked here: said in a few words.
                l.id === 'cladding-masonry'
                ? `${cap(l.from.split(' priced')[0])} drawn as masonry stay ${l.label.replace('External walls, ', '')}, ${money(l.amount)}.`
                : `${l.label}: ${qtyText(l)} at ${l.rate === null ? '' : rateText(l.rate, l.unit, !!l.parts)}, ${money(l.amount)}.`,
          )
          .join(' ')
  return (
    // Two lines kept for it, whatever is picked: a shorter or longer note never moves the rows below.
    <p className={`muted small${g === 'finish' ? '' : ' cm-note'}`}>
      {words}
      {moves && ` ${moves}`}
      {g === 'finish' && ` Rough guides per m² of the house itself: ${guidesText()} (co-architecture’s 2026 NSW figures for a new house, fees taken out).${e.housePerM2 === null ? '' : ` This design: ${money(e.housePerM2)}.`}`}
    </p>
  )
}

/** Over the plan on a desktop, on the Estimate tab: what a hovered line measures. The material choices are in the panel. */
export function EstimateAside() {
  const d = useLoaded()
  const pointed = useCosts(s => s.hover ?? s.opened)
  const phone = usePhone()
  const part = useParts(s => s.costs)
  if (!d || phone || part !== 'estimate') return null
  return <Aside pointed={pointed} />
}

function Aside({ pointed }: { pointed: Pointed | null }) {
  return (
    <div className="float-card costs-legend" role="status">
      {pointed ? (
        <>
          <b>{pointed.label}</b> · {pointed.what}
          {!pointed.target && <span className="muted"> · nothing to show on the plan</span>}
        </>
      ) : (
        <>
          <b>Hover a line</b> to see what it measures on the plan. Quantities update as the design changes.
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Quotes

export function QuotesTab() {
  const d = useLoaded()
  return d ? <QuotesBody d={d} /> : <Waiting />
}

function QuotesBody({ d }: { d: Loaded }) {
  const e = useEstimate(d)
  const quotes = useCosts(s => s.data.quotes)
  const [editing, setEditing] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const quoted = e.lines.filter(l => l.quote)
  // Each quote once: a line's own, or a whole group's (on its lines without one of their own).
  const own = quoted.filter(l => !l.byGroup)
  const whole = e.groups.filter(g => g.whole)
  const inUse = new Set([...own.map(l => l.id), ...whole.map(g => groupQuoteId(g.id))])
  const elsewhere = Object.entries(quotes).filter(([id]) => !inUse.has(id))
  const sum = quoted.reduce((t, l) => t + l.amount, 0)
  const est = quoted.reduce((t, l) => t + l.estimate, 0)
  const remove = (id: string) =>
    commit(x => {
      const qs = { ...x.quotes }
      delete qs[id]
      return { ...x, quotes: qs }
    })
  return (
    <div className="costs-quotes">
      <p className="cq-sum">
        <b>
          {e.quoted} of {e.quotable} lines quoted
        </b>
        {quoted.length > 0 && (
          <span className="muted tnum">
            {' '}
            · quotes come to {money(sum)} against {money(est)} estimated ({delta(sum - est)})
          </span>
        )}
      </p>
      {adding ? (
        <AddQuote e={e} onDone={() => setAdding(false)} />
      ) : (
        <div className={quoted.length === 0 ? 'cq-empty' : 'cq-add-row'}>
          {quoted.length === 0 && <p className="muted">No quotes yet. When someone gives you a price, add it for the line or group it covers: it replaces the estimate there.</p>}
          <button className="secondary" onClick={() => setAdding(true)}>
            <Icon name="plus" size={15} /> Add a quote
          </button>
        </div>
      )}
      {whole.map(g => {
        const id = groupQuoteId(g.id)
        const covered = g.lines.filter(l => l.byGroup)
        const q = covered[0].quote!
        const estimated = covered.reduce((t, l) => t + l.estimate, 0)
        return (
          <div key={id} className="cq-row">
            <div className="cq-head">
              <div className="cq-what">
                <b>{g.label}, the whole group</b>
                <small className="muted">
                  {covered.length === g.lines.length ? `All ${covered.length} lines` : `${covered.length} of its ${g.lines.length} lines, the rest quoted on their own`} · {q.from || 'no name given'}
                  {q.date && ` · ${dateText(q.date)}`}
                </small>
              </div>
              <div className="cq-amt tnum">
                <span className="quoted">{money(q.amount)}</span>
                <s>{money(estimated)}</s>
                <small className="muted">{delta(q.amount - estimated)}</small>
              </div>
            </div>
            {editing === id ? (
              <AddQuote e={e} at={id} onDone={() => setEditing(null)} />
            ) : (
              <div className="cq-actions">
                <button className="link" onClick={() => setEditing(id)}>
                  Change
                </button>
                <button className="link" onClick={() => remove(id)}>
                  Remove
                </button>
              </div>
            )}
          </div>
        )
      })}
      {own.map(l => (
        <div key={l.id} className="cq-row">
          <div className="cq-head">
            <div className="cq-what">
              <b>{l.label}</b>
              <small className="muted">
                {GROUPS.find(g => g.id === l.group)?.label} · {l.quote!.from || 'no name given'}
                {l.quote!.date && ` · ${dateText(l.quote!.date)}`}
              </small>
            </div>
            <div className="cq-amt tnum">
              <span className="quoted">{money(l.amount)}</span>
              <s>{money(l.estimate)}</s>
              <small className="muted">{delta(l.amount - l.estimate)}</small>
            </div>
          </div>
          {editing === l.id ? (
            <QuoteForm l={l} onDone={() => setEditing(null)} />
          ) : (
            <div className="cq-actions">
              <button className="link" onClick={() => setEditing(l.id)}>
                Change
              </button>
              <button className="link" onClick={() => remove(l.id)}>
                Remove
              </button>
            </div>
          )}
        </div>
      ))}
      {elsewhere.length > 0 && (
        <>
          <h3>Not in the estimate now</h3>
          <p className="muted small explain">The design has nothing for these at the moment (a door type removed, say, or a group whose lines all have quotes of their own). Their quotes are kept until you remove them.</p>
          {elsewhere.map(([id, q]) => (
            <div key={id} className="cq-row">
              <div className="cq-head">
                <div className="cq-what">
                  <b>{lineName(id)}</b>
                  <small className="muted">
                    {q.from || 'no name given'}
                    {q.date && ` · ${dateText(q.date)}`}
                  </small>
                </div>
                <div className="cq-amt tnum">{money(q.amount)}</div>
              </div>
              <div className="cq-actions">
                <button className="link" onClick={() => remove(id)}>
                  Remove
                </button>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  )
}

/**
 * Add a quote from the Quotes tab (or change a whole group's): the line or group it replaces, the
 * price, who it's from and when. A group's quote covers its lines that have no quote of their own.
 */
function AddQuote({ e, at, onDone }: { e: Estimate; at?: string; onDone: () => void }) {
  const quotes = useCosts(s => s.data.quotes)
  const groups = e.groups.filter(g => g.id !== 'gov')
  const [key, setKey] = useState(at ?? '')
  const had = key ? (quotes[key] ?? null) : null
  const [amount, setAmount] = useState(had ? String(Math.round(had.amount * 100) / 100) : '')
  const [from, setFrom] = useState(had?.from ?? '')
  const [date, setDate] = useState(had?.date || today())
  const value = parseMoney(amount)
  const group = quotedGroup(key)
  const line = group ? null : (e.lines.find(l => l.id === key) ?? null)
  const pick = (k: string) => {
    setKey(k)
    // A line or group that has a quote already: change that one.
    const q = quotes[k]
    if (q) {
      setAmount(String(Math.round(q.amount * 100) / 100))
      setFrom(q.from)
      setDate(q.date || today())
    }
  }
  const save = (ev: FormEvent) => {
    ev.preventDefault()
    if (value === null || !key) return
    commit(d => ({ ...d, quotes: { ...d.quotes, [key]: { amount: value, from: from.trim(), date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today() } } }))
    onDone()
  }
  const estimated = group ? (groups.find(g => g.id === group)?.lines.filter(l => !l.quote || l.byGroup).reduce((t, l) => t + l.estimate, 0) ?? 0) : (line?.estimate ?? null)
  return (
    <form className="cq-add" onSubmit={save} aria-label={at ? 'Change the quote' : 'Add a quote'}>
      <label className="num cq-for">
        <span>What it’s for</span>
        <select value={key} onChange={ev => pick(ev.target.value)} disabled={!!at} autoFocus={!at}>
          <option value="">Pick a line or a group…</option>
          {groups.map(g => (
            <optgroup key={g.id} label={g.label}>
              <option value={groupQuoteId(g.id)}>All of {g.label.toLowerCase()}</option>
              {g.lines
                .filter(l => !l.computed)
                .map(l => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </label>
      <div className="ce-quote-row">
        <input aria-label="Quote, dollars, GST included" placeholder="Quote, $" inputMode="decimal" value={amount} onChange={ev => setAmount(ev.target.value)} autoFocus={!!at} />
        <input aria-label="Who the quote is from" placeholder="From" value={from} onChange={ev => setFrom(ev.target.value)} />
        <input aria-label="Date of the quote" type="date" value={date} onChange={ev => setDate(ev.target.value)} />
      </div>
      <p className="muted small cq-add-note">
        {group
          ? `It covers every line in the group without a quote of its own, shared out by their estimates${estimated ? ` (${money(estimated)} now)` : ''}.`
          : line
            ? `It replaces this line’s estimate of ${money(line.estimate)}.`
            : 'It replaces the estimate for what it covers.'}
      </p>
      <div className="cq-actions">
        <button type="submit" className="secondary" disabled={value === null || !key}>
          {had ? 'Update quote' : 'Add quote'}
        </button>
        <button type="button" className="link" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  )
}

/** A line's name from its id, for a quote whose line has gone. */
function lineName(id: string): string {
  const r = STARTING_RATES.find(x => x.id === id)
  if (r) return r.label
  const group = quotedGroup(id)
  if (group) return `${GROUPS.find(g => g.id === group)!.label}, the whole group`
  const names: Record<string, string> = { frame: 'Wall frames and roof trusses', roof: 'Roofing', cladding: 'External walls', 'cladding-masonry': 'External walls drawn as masonry', windows: 'Windows' }
  return names[id] ?? id
}

// ---------------------------------------------------------------------------
// More

/** The flat rates whose lines a trade builds up from what they are made of: their prices stand in for them. */
const BUILT_RATES = new Set<string>(TRADES.flatMap(t => t.rates))

/** A price's unit after its box: "/m²", "a thousand", "%". */
const priceUnit = (p: StartingPrice) => priceUnitText(p.unit)

/**
 * Every rate, changeable for this project, folded by group, each changed one with its starting
 * rate to go back to. The lines built up from what they are made of show their trade's prices in
 * place of their flat rate (a flat rate the project changed stays, to clear). "Show only what I
 * changed" hides the rest, and opens every group that has one.
 */
export function RatesSection() {
  const data = useCosts(s => s.data)
  const [open, setOpen] = useState<string[]>([])
  const [onlyChanged, setOnlyChanged] = useState(false)
  // A rate asked for from the estimate: its group unfolds, and its box is brought into view, ready to
  // type in. A trade's prices: their group unfolds and comes into view.
  const rateAt = useCosts(s => s.rateAt)
  // The one asked for last time round: it goes back to none below, so asking for the same rate again finds it again.
  const [asked, setAsked] = useState<string | null>(null)
  if (rateAt !== asked) {
    setAsked(rateAt)
    if (rateAt) {
      const g = rateAt.startsWith('trade:') ? rateAt : STARTING_RATES.find(r => r.id === rateAt)!.group
      setOnlyChanged(false)
      setOpen(o => (o.includes(g) ? o : [...o, g]))
    }
  }
  useEffect(() => {
    if (!rateAt) return
    const row = document.getElementById(rateAt.startsWith('trade:') ? groupId(rateAt) : rateRowId(rateAt as RateId))
    reveal(row)
    row?.querySelector('input')?.focus({ preventScroll: true })
    useCosts.setState({ rateAt: null })
  }, [rateAt])
  const changedRate = (id: RateId, start: number) => Math.abs(rateFor(data, id) - start) > 1e-9
  const changedPrice = (p: StartingPrice) => Math.abs(priceFor(data, p.id) - p.price) > 1e-9
  const extras = [
    {
      id: 'margin',
      label: 'Builder’s margin and overheads, on the building work',
      value: data.margin,
      start: MARGIN,
      source: 'Rough figure: builders usually add 15–25%. Left out when you build it yourself.',
      set: (v: number) => commit(x => ({ ...x, margin: v })),
    },
    {
      id: 'contingency',
      label: 'Contingency, on everything above',
      value: data.contingency,
      start: CONTINGENCY,
      source: 'For what can’t be seen yet: rock, extra steel, changes.',
      set: (v: number) => commit(x => ({ ...x, contingency: v })),
    },
  ]
  const groups = [
    ...RATE_GROUPS.map(g => ({
      id: g.id as string,
      label: g.label,
      // A built-up line's flat rate only while the project has changed it, to clear.
      rates: STARTING_RATES.filter(r => r.group === g.id && (!BUILT_RATES.has(r.id) || changedRate(r.id, r.rate))),
      prices: [] as StartingPrice[],
      extras: [] as typeof extras,
    })),
    ...TRADES.filter(t => t.prices.length).map(t => ({ id: `trade:${t.id}`, label: `${t.label}: what it’s made of`, rates: [], prices: [...t.prices], extras: [] as typeof extras })),
    { id: 'summary', label: 'Margin and contingency', rates: [], prices: [] as StartingPrice[], extras },
  ].filter(g => g.rates.length + g.prices.length + g.extras.length > 0)
  const changedIn = (g: (typeof groups)[number]) =>
    g.rates.filter(r => changedRate(r.id, r.rate)).length + g.prices.filter(changedPrice).length + g.extras.filter(x => Math.abs(x.value - x.start) > 1e-9).length
  const total = groups.reduce((t, g) => t + changedIn(g), 0)
  const resetAll = () =>
    commit(x => {
      const { prices: _, ...rest } = x
      return { ...rest, rates: {}, margin: MARGIN, contingency: CONTINGENCY }
    })
  return (
    <div className="costs-rates">
      <p className="muted small explain">
        Dollars per unit, GST included. Fit-out rates are for a mid finish; Materials › Finish scales them. Lines built up from what they are made of are priced from their trade’s
        prices instead of a rate. A change applies to this project only, and Undo takes it back.
      </p>
      <div className="cr-tools">
        <label className="check">
          <input type="checkbox" checked={onlyChanged} onChange={e => setOnlyChanged(e.target.checked)} />
          Show only what I changed{total > 0 ? ` (${total})` : ''}
        </label>
        {total > 0 && (
          <button className="link" onClick={resetAll}>
            Reset all
          </button>
        )}
      </div>
      {onlyChanged && total === 0 && <p className="muted small">Nothing changed yet: every rate is the starting rate.</p>}
      {groups.map(g => {
        const n = changedIn(g)
        if (onlyChanged && n === 0) return null
        const on = onlyChanged || open.includes(g.id)
        const count = g.rates.length + g.prices.length + g.extras.length
        const noun = g.prices.length ? 'price' : 'rate'
        return (
          <div key={g.id} id={groupId(g.id)} className={`cr-group${on ? ' open' : ''}`}>
            <button
              className="cr-gh"
              aria-expanded={on}
              disabled={onlyChanged}
              onClick={() => setOpen(o => (o.includes(g.id) ? o.filter(x => x !== g.id) : [...o, g.id]))}
            >
              <Icon name="chevR" size={14} />
              <span>{g.label}</span>
              <span className="cr-count">{n > 0 ? `${n} changed` : `${count} ${count === 1 ? noun : `${noun}s`}`}</span>
            </button>
            {on && (
              <div className="cr-lines">
                {g.rates
                  .filter(r => !onlyChanged || changedRate(r.id, r.rate))
                  .map(r => (
                    <RateRow
                      key={r.id}
                      id={rateRowId(r.id)}
                      asked={asked === r.id}
                      label={r.label + ('finish' in r && r.finish ? ' (mid finish)' : '')}
                      unit={r.unit === 'item' ? '' : r.unit === 'each' ? 'each' : r.unit === 'room' ? 'a room' : `/${r.unit === 'm² face' ? 'm² of face' : r.unit}`}
                      value={rateFor(data, r.id)}
                      start={r.rate}
                      source={BUILT_RATES.has(r.id) ? `Your own rate, used in place of the prices of what it’s made of. Reset it to price the line from materials. ${r.source}` : r.source}
                      onCommit={v => setRate(r.id, v)}
                    />
                  ))}
                {g.prices
                  .filter(p => !onlyChanged || changedPrice(p))
                  .map(p => (
                    <RateRow
                      key={p.id}
                      id={`price-${p.id}`}
                      label={`${p.label}${p.kind === 'labour' ? ' (labour)' : ''}${p.finish ? ' (mid finish)' : ''}`}
                      unit={priceUnit(p)}
                      percent={p.unit === 'share'}
                      cents
                      value={priceFor(data, p.id)}
                      start={p.price}
                      source={p.source}
                      word="price"
                      onCommit={v => setPrice(p, v)}
                    />
                  ))}
                {g.extras
                  .filter(x => !onlyChanged || Math.abs(x.value - x.start) > 1e-9)
                  .map(x => (
                    <RateRow key={x.id} label={x.label} unit="%" percent value={x.value} start={x.start} source={x.source} onCommit={x.set} />
                  ))}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

const groupId = (id: string) => `rates-${id.replace(':', '-')}`

function setRate(id: RateId, v: number) {
  commit(x => {
    const rates = { ...x.rates }
    const start = STARTING_RATES.find(r => r.id === id)!.rate
    if (Math.abs(v - start) < 1e-9) delete rates[id]
    else rates[id] = v
    return { ...x, rates }
  })
}

/** Change a price for this project; back at its starting price, it's no longer kept. */
function setPrice(p: Pick<StartingPrice, 'id' | 'price'>, v: number) {
  commit(x => {
    const prices = { ...x.prices }
    if (Math.abs(v - p.price) < 1e-9) delete prices[p.id]
    else prices[p.id] = v
    const { prices: _, ...rest } = x
    return Object.keys(prices).length ? { ...rest, prices } : rest
  })
}

const rateRowId = (id: RateId) => `rate-${id}`

function RateRow({
  id,
  asked = false,
  label,
  unit,
  value,
  start,
  source,
  percent = false,
  cents = false,
  word = 'rate',
  onCommit,
}: {
  id?: string
  asked?: boolean
  label: string
  unit: string
  value: number
  start: number
  source: string
  percent?: boolean
  /** Its starting value is shown to the cent where it has cents: a price of $0.45. */
  cents?: boolean
  /** What it is, in its reset button's words: the starting rate, or the starting price. */
  word?: 'rate' | 'price'
  onCommit: (v: number) => void
}) {
  const shown = percent ? String(Number((value * 100).toFixed(2))) : String(Math.round(value * 100) / 100)
  const [editing, setEditing] = useState<string | null>(null)
  const changed = Math.abs(value - start) > 1e-9
  const commitText = () => {
    const t = editing
    setEditing(null)
    if (t === null) return
    const n = parseMoney(t)
    if (n === null) return
    const v = percent ? n / 100 : n
    if (percent && v > 1) return
    if (Math.abs(v - value) > 1e-9) onCommit(v)
  }
  return (
    <div id={id} className={`cr-row${changed ? ' changed' : ''}${asked ? ' asked' : ''}`}>
      <label className="cr-label">
        <span>{label}</span>
        <span className="cr-input">
          {!percent && <em>$</em>}
          <input
            inputMode="decimal"
            value={editing ?? shown}
            onChange={e => setEditing(e.target.value)}
            onBlur={commitText}
            data-settled={settled(editing, shown)}
            onKeyDown={e => {
              if (e.key === 'Enter') keepAndStay(e.target as HTMLInputElement)
              if (e.key === 'Escape') {
                setEditing(null)
                ;(e.target as HTMLInputElement).blur()
              }
            }}
          />
          <em className="cr-unit">{unit}</em>
        </span>
      </label>
      {changed && (
        <button className="cr-reset" onClick={() => onCommit(start)} title={`Back to the starting ${word}`} aria-label={`Reset ${label} to the starting ${word}`}>
          <Icon name="rotate" size={13} /> {word === 'price' && 'Starting price '}
          {percent ? `${Number((start * 100).toFixed(2))}%` : cents && Math.round(start) !== start ? `$${start.toFixed(2)}` : money(start)}
        </button>
      )}
      <p className="muted small">{source}</p>
    </div>
  )
}

/** How the estimate is made, where the rates come from, and the NSW owner-builder rules. */
function AboutCostsSection() {
  return (
    <div className="costs-about">
      <p className="small">
        Each line is a quantity measured from the design, times a rate. The quantities are the ones the rest of the app shows (floor area, cut and fill, retaining wall faces,
        the roof’s sloping area), so they change as the design does. A quote replaces its line’s estimate.
      </p>
      <p className="small">
        Some lines are built up from what they are made of instead: the outside walls, for one, count the bricks, mortar, ties, lintels and laying (or the boards, paint and
        carpenter) their area needs, each with its waste, and the labour to put them in. Open one in the estimate to see them, and change any price in Rates, the fold above this one. A
        rate you changed for such a line before it was built up is kept, and the line says so.
      </p>
      <p className="small">
        A builder adds a margin for overheads and profit on the building work. Building it yourself leaves that out, adds the owner-builder permit and course, and shows how much
        is materials and how much is labour if you hire trades. Then a contingency goes on top. The likely range is {Math.round(RANGE * 100)}% either way.
      </p>
      <h3>The cross-check</h3>
      <p className="small">
        The estimate prices what is drawn at rough trade rates, so it is a floor, not a budget. Under it is a cross-check: what the same house would come to at co-architecture’s 2026 figures for
        a new NSW house at the finish picked, with everything else as estimated. Where the estimate sits under that, “What’s not in the quantities yet” (under the total)
        is the sum from one to the other: mostly a one-off builder’s prices over the rates here, and things with no line yet ({NOT_COUNTED.join(', ')}).
      </p>
      <h3>How amounts are written</h3>
      <p className="small">
        In the estimate, the quotes and the CSV, amounts are whole dollars, each rounded on its own, so a total can be a dollar or two off the sum of its lines. Where the total is quoted at a glance (the strip, the Overview, the cross-check) it
        is rounded to three figures: $561k, $1.06M.
      </p>
      <h3>Council and government fees</h3>
      <p className="small">
        Rough figures on the cost of the building work: the development application fee from the NSW scale for 2026/27 (none for complying development), the long
        service levy (0.25% of work costing $250,000 or more; owner-builders can apply for up to half off), and the council’s development contribution where the
        app has its plan (Wollongong’s section 7.12 levy so far). Put the council’s own figure on a line once you have it.
      </p>
      <h3>Owner-builder in NSW</h3>
      <p className="small">
        Work worth more than {money(OWNER_BUILDER.permitOver)} (GST included) needs an owner-builder permit; over {money(OWNER_BUILDER.courseOver)} you also need the approved
        course. The permit is {money(OWNER_BUILDER.permitFee)} for a year from July 2026. Checked on nsw.gov.au in November 2026.
      </p>
      <h3>Not included</h3>
      <p className="small">
        The land and stamp duty, water and sewer contributions, contributions the app has no figure for, furniture, a pool, and anything not drawn. Heating and cooling and window
        coverings are included, as rough allowances on lines of their own, until you draw the air conditioners or replace them with quotes.
      </p>
      <h3>Sources</h3>
      <p className="small">Starting rates are rough figures for NSW as at {RATES_AS_AT}, GST included. Where a public guide gave a range, Rates names it and the rate sits in or near it. Fixed prices such as fees and the owner-builder permit are as published. The rest say plainly that they are rough. In December 2026 the lines were checked one by one against what each trade charges, and several were corrected. Replace them with quotes as you get them.</p>
      <ul className="costs-sources">
        {[...SOURCES, ...PRICE_SOURCES].map(s => (
          <li key={s.url}>
            <a href={s.url} target="_blank" rel="noreferrer noopener">
              {s.label}
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}

// ---------------------------------------------------------------------------
// The strip

/**
 * The Costs area's line under the top bar: Estimate about $X (or $X or more) · Cross-check · Per m² · N of M lines
 * quoted · Overview. The estimate and per m² step back to a label while the Estimate panel shows
 * them. The total is rounded here as on every strip (src/costs/format.ts has the rule); the
 * dollars are a hover away. Chips that don't fit page sideways, as the main strip's do (PH-21).
 */
export function CostsStrip({
  d,
  route,
  shown,
  verdict,
  onOverview,
  overviewOpen,
}: {
  d: Loaded
  route: AppRoute
  /** The checks' verdict, so the two answers Review gives (is it allowed, what will it cost) stay side by side. */
  verdict?: ChecksHeadline
  shown: Partial<Record<NumberId, string>>
  onOverview: () => void
  overviewOpen: boolean
}) {
  const e = useEstimate(d)
  const phone = usePhone()
  const to = (part: CostsPart) => () => navigate(costsRoute(route, part))
  // The panel shows the total on Estimate only: on Quotes the strip's own chip is the one to read.
  const inPanel = useParts(s => s.costs) === 'estimate' ? shown.cost : undefined
  const exact = `${money(e.total)}, likely ${money(e.low)} to ${money(e.high)}`
  const perM2 = e.perM2 !== null && (
    <>
      <span className="chip-label">All in</span> <b className="tnum">{money(e.perM2)}</b> <span className="chip-label">per m²</span>
    </>
  )
  // The other figure on the Estimate tab, so the strip doesn't quote one without the other (HO-08).
  // Not on a phone: its strip has room for one chip at a time, and this one is wider than that.
  const check = !phone && e.against !== null && e.guide && (
    <>
      <span className="chip-label">Cross-check</span>{' '}
      <b className="tnum">
        {shortMoney(e.guide.low)} to {shortMoney(e.guide.high)}
      </b>
    </>
  )
  const checkTitle = e.against === null ? undefined : crossCheckText(e)
  return (
    <div className="summary-strip costs-strip" role="region" aria-label="Costs">
      <PausedChip />
      <ScrollCue
        className="chips-cue"
        label="numbers"
        count
        onMore={onOverview}
        render={ref => (
          <div className="chips" ref={ref as RefObject<HTMLDivElement | null>}>
            {/* On a phone the strip has room for the estimate only; Checks is a tab away. */}
            {verdict && !phone && <VerdictChip verdict={verdict} route={route} readOnly={false} />}
            {inPanel ? (
              // Already in the panel: still there to read, quieter (C33).
              <>
                <span className="chip echo" title={`${exact}. Also ${inPanel}.`}>
                  {e.ready ? <EstimateWords total={e.total} under={e.against === 'under'} /> : <><span className="chip-label">Estimate</span> <b className="tnum">–</b></>}
                </span>
                {check && (
                  <span className="chip echo" title={checkTitle}>
                    {check}
                  </span>
                )}
                {perM2 && (
                  <span className="chip echo" title={`Also ${inPanel}.`}>
                    {perM2}
                  </span>
                )}
              </>
            ) : (
              <>
                {e.ready ? (
                  <button className="chip" onClick={to('estimate')} title={[exact, incompleteText(e.missing)].filter(Boolean).join('. ')}>
                    <EstimateWords total={e.total} under={e.against === 'under'} />
                    {e.missing.length > 0 && <span className="badge warn">Incomplete</span>}
                  </button>
                ) : (
                  <button className="chip ghost" onClick={to('estimate')} title={NO_TOTAL}>
                    Estimate <em>no walls yet</em>
                  </button>
                )}
                {check && (
                  <button className="chip" onClick={to('estimate')} title={checkTitle}>
                    {check}
                  </button>
                )}
                {perM2 && (
                  <button className="chip" onClick={to('estimate')}>
                    {perM2}
                  </button>
                )}
              </>
            )}
            <button className="chip" onClick={to('quotes')}>
              <i className="dot accent" />
              {e.quoted} of {e.quotable} lines quoted
            </button>
          </div>
        )}
      />
      <button className={`overview-button${overviewOpen ? ' on' : ''}`} onClick={onOverview} aria-expanded={overviewOpen}>
        Overview <Icon name={overviewOpen ? 'chevU' : 'chevD'} size={14} />
      </button>
    </div>
  )
}
