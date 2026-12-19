// Review › Costs and the Costs strip as drawn, on the example project (a made-up house on the
// made-up sample block): one headline with the cross-check under it and the bridge between them
// under the total, the estimate marked up as a table, and the strip rounded as every strip is.

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { exampleProjectText } from '../../example/exampleProject'
import { areaRoute, tabRoute } from '../../nav/route'
import { earthFrom, earthInputs } from '../../plan/useEarthworks'
import { readSite } from '../../safety/files'
import { parseProjectFile } from '../../share/project'
import type { Loaded } from '../../shell/useSite'
import type { Estimate } from '../estimate'
import { estimatePhrase, money, shortMoney } from '../format'
import { useCosts } from '../store'

const opened = parseProjectFile(exampleProjectText())
const site = readSite(opened.survey)
const earth = earthFrom(site.terrain.grid, site.survey.boundary, earthInputs(opened.plan, site.survey))
const d = { plan: opened.plan, survey: site.survey, terrain: site.terrain, earth } as unknown as Loaded

vi.mock('../../shell/useSite', () => ({ useLoaded: () => d }))

const { CostsStrip, EstimateTab, QuotesTab } = await import('../CostsTabs')
const { useEstimate } = await import('../useEstimate')

/** Set the costs store, for a static render too (which reads the store's first state). */
function setCosts(patch: Partial<ReturnType<typeof useCosts.getState>>) {
  useCosts.setState(patch)
  Object.assign(useCosts.getInitialState(), useCosts.getState())
}

/** The estimate as the panel has it: the same hook, read in a render. */
function estimateNow(): Estimate {
  let out: Estimate | null = null
  const Probe = () => {
    out = useEstimate(d)
    return null
  }
  renderToStaticMarkup(<Probe />)
  return out!
}

const e = estimateNow()
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

describe('Review › Costs', () => {
  setCosts({ open: ['site'] })
  const html = renderToStaticMarkup(<EstimateTab />)

  it('has one headline, and the other figure as a cross-check that says what to make of it (HO-08)', () => {
    // Priced from what each trade is made of (December 2026), the example's house comes under the
    // guide for a new house at a mid finish (its low end, $3,000 per m²): a build-up counts only
    // what it names. The sentence says what to make of that.
    expect(e.against).toBe('under')
    expect(e.housePerM2!).toBeGreaterThan(2700)
    expect(e.housePerM2!).toBeLessThan(2900)
    expect(html).toContain(`<div class="ce-big tnum">${money(e.total)}</div>`)
    expect(html.split('ce-big').length - 1).toBe(1)
    const t = text(html)
    expect(t).toContain(`Cross-check A new house at a mid finish ${shortMoney(e.guide!.low)} to ${shortMoney(e.guide!.high)} The estimate is under it`)
    expect(t).toContain('Treat the estimate as a floor, not a budget.')
    expect(t).not.toContain('From quantities')
  })

  it('bridges the two under the total, in a table whose rows add up (HO-08, DB-15)', () => {
    // Big lines quoted at next to nothing put the house under the guide.
    const before = useCosts.getState().data
    const quotes = Object.fromEntries(['frame', 'kitchen', 'roof', 'cladding', 'linings', 'windows'].map(id => [id, { amount: 1, from: 'A trade', date: '2026-11-30' }]))
    setCosts({ data: { ...before, quotes } })
    const e = estimateNow()
    const html = renderToStaticMarkup(<EstimateTab />)
    setCosts({ data: before })
    expect(e.against).toBe('under')
    expect(text(html)).toContain('Treat the estimate as a floor, not a budget.')
    const table = /<table class="ce-bridge[^>]*>(.*?)<\/table>/.exec(html)![1]
    expect(table).toContain('<caption>What’s not in the quantities yet')
    const amounts = [...table.matchAll(/<td>(\+?)\$([\d,]+)<\/td>/g)].map(m => Number(m[2].replace(/,/g, '')))
    expect(amounts.length).toBe(4)
    expect(amounts[0]).toBe(Math.round(e.total))
    expect(amounts[0] + amounts[1] + amounts[2]).toBe(amounts[3])
    expect(amounts[3]).toBe(Math.round(e.guide!.low))
    expect(table).toMatch(/<th scope="row">Not counted in the house itself<small>/)
  })

  it('is a table to a screen reader: column headers, a row header per item, the fold button in the first cell (AX-24)', () => {
    expect(html).toContain('<div role="table" aria-label="Estimate" class="ce-table">')
    expect(html).toContain('<span role="columnheader">Item</span><span role="columnheader">Quantity</span><span role="columnheader">Rate</span><span role="columnheader">Amount</span>')
    // A group's row: its name is the button that folds it, and its total sits under Amount.
    expect(html).toMatch(/<div role="row" class="ce-gh"><span role="rowheader" class="ce-gl"><button class="ce-fold" aria-expanded="true">.*?Site works<\/button><\/span><span role="cell" class="ce-fill" aria-colspan="2"><\/span><span role="cell" class="ce-amt tnum">\$[\d,]+<\/span><\/div>/)
    // A line: name, quantity, rate, amount, each a cell of its own (they used to be one button). Its
    // rate is a button of its own that opens it in Costs › Rates.
    const cut = e.lines.find(l => l.id === 'cut')!
    expect(html).toMatch(
      new RegExp(
        `<div role="row" class="ce-ln-main"><span role="rowheader" class="ce-what"><button class="ce-fold" aria-expanded="false"[^>]*>Dig out \\(cut\\)<small>From Design › Ground</small></button></span><span role="cell" class="ce-qty tnum">${cut.qty.toFixed(1)} m³</span><span role="cell" class="ce-rate tnum"><button class="ce-rate-link" title="Change this rate" aria-label="\\$55/m³: change the rate for Dig out \\(cut\\)">\\$55/m³</button></span><span role="cell" class="ce-amt tnum">\\${money(cut.amount)}</span></div>`,
      ),
    )
    // The totals are rows of the same table.
    expect(html).toMatch(/<div class="ce-sum-row total" role="row"><span role="rowheader">Total<\/span>/)
    // No buttons that swallow a whole row.
    expect(html).not.toContain('<button class="ce-ln-main"')
    expect(html).not.toContain('<button class="ce-gh" aria-expanded="true"')
  })

  it('gives an owner-builder Materials and Labour columns, with a group’s total across both', () => {
    setCosts({ data: { ...useCosts.getState().data, who: 'owner' } })
    const ob = renderToStaticMarkup(<EstimateTab />)
    setCosts({ data: { ...useCosts.getState().data, who: 'builder' } })
    expect(ob).toContain('<span role="columnheader">Materials and fees</span><span role="columnheader">Labour</span>')
    expect(ob).toMatch(/<span role="cell" class="ce-fill"><\/span><span role="cell" class="ce-amt tnum" aria-colspan="2">/)
  })
})

describe('rates within reach', () => {
  // REVIEW-16: the margin and the contingency are typed over on the total's own rows; Rates and About the estimate are folds at the foot, folded.
  it('has the margin and contingency to type in on their rows, and Rates and About the estimate folded at the foot', () => {
    const html = renderToStaticMarkup(<EstimateTab />)
    expect(html).toContain('aria-label="Builder’s margin, percent"')
    expect(html).toContain('aria-label="Contingency, percent"')
    expect(html).toMatch(/id="costs-cost-rates"[^>]*><button class="ce-gh" aria-expanded="false"/)
    expect(html).toMatch(/id="costs-cost-about"[^>]*><button class="ce-gh" aria-expanded="false"/)
  })

  it('has Change rates on the estimate itself, and each line’s rate opens that rate', () => {
    setCosts({ open: ['site', 'openings'] })
    const html = renderToStaticMarkup(<EstimateTab />)
    expect(text(html)).toContain('Change rates')
    // Every priced line in an open group has its rate as a button, an allowance's as "rate"; a line
    // built up from what it is made of (windows and doors) opens its prices instead.
    const rows = html.split('<div role="row" class="ce-ln-main">').slice(1)
    expect(rows.length).toBeGreaterThan(4)
    for (const r of rows) expect(r).toMatch(/<span role="cell" class="ce-rate tnum( item)?"><button class="ce-rate-link" title="(Change this rate|Change the prices it’s made of)"/)
    expect(html).toMatch(/<span role="cell" class="ce-rate tnum item"><button[^>]*>rate<\/button>/)
  })
})

describe('Review › Costs › Quotes', () => {
  it('can add a quote, and lists a whole group’s quote once, with its own lines’ quotes, each with Change and Remove', () => {
    const before = useCosts.getState().data
    setCosts({ data: { ...before, quotes: { 'group:openings': { amount: 30000, from: 'Window Co', date: '2026-11-28' }, cut: { amount: 9000, from: 'Digger', date: '2026-11-29' } } } })
    const html = renderToStaticMarkup(<QuotesTab />)
    const est = renderToStaticMarkup(<EstimateTab />)
    setCosts({ data: before })
    const t = text(html)
    expect(t).toContain('Add a quote')
    expect(t).toContain('Windows and doors, the whole group')
    expect(t).toContain('Dig out (cut)')
    expect(t.split('Remove').length - 1).toBe(2)
    expect(t).not.toContain('Not in the estimate now')
    // The estimate shows which lines are quoted: the group's chip, and each line's words.
    expect(est).toContain('<span class="ce-qchip">Group quoted</span>')
    expect(text(est)).toContain('Part of the group’s quote · Window Co')
  })

  it('offers the way to add one when there are none', () => {
    const html = renderToStaticMarkup(<QuotesTab />)
    expect(text(html)).toContain('No quotes yet.')
    expect(text(html)).toContain('Add a quote')
  })
})

describe('the Costs strip', () => {
  const strip = (shown = {}) => renderToStaticMarkup(<CostsStrip d={d} route={tabRoute(areaRoute('review'), 'review', 'estimate')} shown={shown} onOverview={() => {}} overviewOpen={false} />)

  it('rounds the total as every strip and the Overview do, with the dollars on a hover (LD-27, AX-35)', () => {
    const t = text(strip())
    // REVIEW-10: the phrase every surface uses (the ± stays in the estimate and the hover).
    expect(t).toContain(`Estimate ${estimatePhrase(e.total, e.against === 'under').text}`)
    expect(t).not.toContain('± 20%')
    expect(t).not.toContain(money(e.total))
    expect(strip()).toContain(`title="${money(e.total)}, likely ${money(e.low)} to ${money(e.high)}"`)
    // On the Estimate tab, where the panel has it to the dollar, the echo is the same rounded figure.
    expect(text(strip({ cost: 'in the panel' }))).toContain(`Estimate ${estimatePhrase(e.total, e.against === 'under').text} Cross-check`)
  })

  it('quotes the cross-check beside the estimate, so one isn’t read without the other (HO-08)', () => {
    expect(text(strip())).toContain(`Cross-check ${shortMoney(e.guide!.low)} to ${shortMoney(e.guide!.high)}`)
  })

  it('hides the chips that don’t fit behind a "+2" that opens the Overview, as the main strip does (PH-21)', () => {
    expect(strip()).toMatch(/<div class="scroll-cue still chips-cue"><div class="chips">/)
  })
})
