// How costs read: quantities as the panel they come from shows them, and the estimate as a CSV
// file for a spreadsheet.
//
// Money is written one of two ways, by this rule (LD-27, AX-35):
// - In the estimate's own working (Costs: its headline, lines, totals, quotes and rates, and the
//   CSV) amounts are whole dollars with thousands commas, `money`, each rounded on its own, so a
//   total can be a dollar or two off the sum of its lines (only bridgeSteps evens its rows out).
// - Wherever a total is quoted at a glance (the strip in every area, Costs' own included, the
//   Overview, the phone's sheet, Check everything, and the cross-check's range) it is rounded to
//   three figures, `shortMoney`: "$561k", "$1.06M". A hover on the Costs strip gives the dollars.

import { CAVEAT_LINE } from '../legal/caveat'
import { areaById, TAB_PARTS } from '../nav/menu'
import type { Component } from './buildup'
import { andList } from '../shell/format'
import { CHOICE_LINES, quotedGroup, type ChoiceDelta, type CostLine, type Estimate } from './estimate'
import { priceUnitText } from './prices'
import { CHOICES, FINISH_GUIDE_SOURCE, finishGuide, GROUPS, NOT_COUNTED, STARTING_RATES, type ChoiceGroup, type Unit } from './rates'

const commas = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')

/** "$205,934"; a negative amount with a true minus sign. */
export function money(n: number): string {
  const r = Math.round(n)
  return `${r < 0 ? '−' : ''}$${commas(Math.abs(r))}`
}

/** A total in a few figures, to set two side by side: "$660k", "$1.07M", "$8,450" under $10,000. */
export function shortMoney(n: number): string {
  const a = Math.abs(n)
  const sign = n < 0 ? '−' : ''
  if (a >= 999_500) return `${sign}$${Number((a / 1e6).toPrecision(3))}M`
  if (a >= 10_000) return `${sign}$${Math.round(a / 1000)}k`
  return money(n)
}

/**
 * The estimate in a few words, the same on every surface that isn't the estimate itself (the strips,
 * the Overview, Check everything; REVIEW-10): "$698k or more" when it sits under the cross-check for
 * new houses (a floor, not a budget, as the estimate says), else "about $698k". The range and the
 * ± stay in the estimate and the tooltips.
 */
export function estimatePhrase(total: number, under: boolean): { before: string; figure: string; after: string; text: string } {
  const figure = shortMoney(total)
  return under ? { before: '', figure, after: 'or more', text: `${figure} or more` } : { before: 'about', figure, after: '', text: `about ${figure}` }
}

/** "+$2,218" or "−$3,812": what a choice adds or saves. */
export const delta = (n: number) => (Math.round(n) >= 0 ? `+${money(n)}` : money(n))

/**
 * A rate: "$750/m²", "$1,600 each", "$9,500". A line built up from what it is made of has no round
 * rate (it is the line's estimate over its quantity), so a small one shows its cents ("$55.65/m²")
 * and quantity × rate still comes to the amount beside it.
 */
export function rateText(rate: number, unit: Unit, builtUp = false): string {
  const m = builtUp && Math.abs(rate) < 1000 && Math.round(rate) !== rate ? `$${rate.toFixed(2)}` : money(rate)
  if (unit === 'item') return m
  if (unit === 'each' || unit === 'room') return `${m} ${unit === 'room' ? 'a room' : 'each'}`
  return `${m}/${unit === 'm² face' ? 'm²' : unit}`
}

/** A quantity: "11.20 m²", "226.0 m³", "3 each"; empty for a lump sum. */
export function qtyText(l: Pick<CostLine, 'qty' | 'unit' | 'dp'>): string {
  if (l.unit === 'item') return ''
  const n = l.qty.toFixed(l.dp)
  if (l.unit === 'each') return `${n} each`
  if (l.unit === 'room') return `${n} ${l.qty === 1 ? 'room' : 'rooms'}`
  return `${n} ${l.unit}`
}

/** A component's quantity: "12.34 thousand", "3 each", "$4,567 of materials" for a share. */
export function partQty(c: Pick<Component, 'qty' | 'unit'>): string {
  if (c.unit === 'share') return `${money(c.qty)} of materials`
  const n = c.unit === 'each' ? String(Math.round(c.qty * 100) / 100) : c.qty < 10 ? c.qty.toFixed(2) : c.qty.toFixed(1)
  return `${n} ${c.unit === 'thousand' ? 'thousand' : c.unit === 'bag' ? (c.qty === 1 ? 'bag' : 'bags') : c.unit}`
}

/** A component's price: "$1,725 a thousand", "$0.45 each", "$3.50/m²", "5%". */
export function partPrice(c: Pick<Component, 'price' | 'unit'>): string {
  if (c.unit === 'share') return `${Number((c.price * 100).toFixed(1))}%`
  const m = c.price < 100 && Math.round(c.price) !== c.price ? `$${c.price.toFixed(2)}` : money(c.price)
  const u = priceUnitText(c.unit)
  return u.startsWith('/') ? `${m}${u}` : `${m} ${u}`
}

/** A quote's date, as "8 Nov 2026". */
export function dateText(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return iso
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${Number(m[3])} ${months[Number(m[2]) - 1] ?? ''} ${m[1]}`
}

/** One CSV field: quoted when it has a comma, quote mark or line break. */
const field = (v: string | number) => {
  const s = String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

const dollars = (n: number) => String(Math.round(n))

/** What the total leaves out because it isn't drawn: "Incomplete: no roof, no windows". Empty when nothing is. */
export const incompleteText = (missing: string[]) => (missing.length ? `Incomplete: ${missing.map(m => `no ${m}`).join(', ')}` : '')

/** Before there are outside walls, in place of a total. */
export const NO_TOTAL = 'Draw the house’s outside walls to start the estimate.'

const pct = (x: number) => `${Number((x * 100).toFixed(1))}%`

/** The finish picked, as the choices name it: "Mid". */
export const finishName = (e: Pick<Estimate, 'finish'>) => CHOICES.finish.options.find(o => o.id === e.finish)?.label ?? 'Mid'

/** A line by the first words of its name, short enough to list in a sentence: "wall frames", "linings". */
const lineName = (l: CostLine) => {
  const n = l.label.split(/,|:| and /)[0]
  return n.charAt(0).toLowerCase() + n.slice(1)
}

/** The lines whose id isn't a rate's own: each rate has its name in STARTING_RATES. */
const LINE_NAMES: Record<string, string> = {
  frame: 'Wall frames and roof trusses',
  stairs: 'Stairs',
  roof: 'Roofing',
  cladding: 'External walls',
  'cladding-masonry': 'External walls drawn as masonry',
  'cladding-block': 'House walls on retaining walls, reinforced concrete block',
  windows: 'Windows',
  'land-cut': 'Dig out for paths, steps, garden beds and fence posts',
  'land-fill': 'Fill under paths and steps, placed and compacted',
  'retaining-implied': 'Retaining walls the cut and fill imply (not drawn)',
  'retaining-implied-sleeper': 'Retaining walls the cut and fill imply (not drawn), sleepers',
  'floor-slab-under': 'Slab on ground under an upper level',
  'da-fee': 'Development application fee',
  lsl: 'Long service levy',
  contribution: 'Council development contribution',
}

/** A line's name from its id, for a quote whose line has gone from the estimate. */
export function goneLineName(id: string): string {
  const rate = STARTING_RATES.find(x => x.id === id)
  if (rate) return rate.label
  const group = quotedGroup(id)
  if (group) return `${GROUPS.find(g => g.id === group)!.label}, the whole group`
  return LINE_NAMES[id] ?? id
}

/**
 * The end of the note under a material choice: the lines an option changes besides the ones the
 * choice prices ("Double brick also changes the wall frames and the linings."), and
 * whether what a change moves is quoted, from the lines choiceDeltas finds each option moves.
 */
export function choiceMovesText(g: ChoiceGroup, e: Estimate, deltas: Record<string, ChoiceDelta>): string {
  const own = CHOICE_LINES[g]
  const others = CHOICES[g].options.filter(o => deltas[o.id]?.lines.length)
  // Options that change the same other lines are named together.
  const also = new Map<string, { options: string[]; lines: CostLine[] }>()
  for (const o of others) {
    const lines = e.lines.filter(l => !own.includes(l.id) && deltas[o.id].lines.includes(l.id))
    if (!lines.length) continue
    const key = lines.map(l => l.id).join()
    const had = also.get(key)
    if (had) had.options.push(o.label)
    else also.set(key, { options: [o.label], lines })
  }
  const all = CHOICES[g].options.length - 1
  const words = [...also.values()].map(a => {
    const who = a.options.length === all && all > 1 ? 'The other options also change' : `${andList(a.options)} also ${a.options.length > 1 ? 'change' : 'changes'}`
    return `${who} ${andList(a.lines.map(l => `the ${lineName(l)}`))}.`
  })
  const moved = e.lines.filter(l => own.includes(l.id) || others.some(o => deltas[o.id].lines.includes(l.id)))
  const quoted = moved.filter(l => l.quote)
  if (quoted.length) words.push(`${quoted.length === moved.length ? 'It is' : 'Part is'} quoted, so a change here doesn’t move the quote.`)
  return words.join(' ')
}

/** The cross-check for a complete estimate, in a sentence: where it sits against the guide and what to make of it. */
export function crossCheckText(e: Estimate): string {
  if (e.against === null || e.housePerM2 === null) return ''
  const g = finishGuide(e.finish)
  const house = `${money(e.housePerM2)} per m² for the house itself`
  const band = `${money(g.low)} to ${money(g.high)}`
  const guide = `the 2026 NSW guide for a new house at a ${finishName(e).toLowerCase()} finish`
  const owner = e.who === 'owner' ? ' The guide has a builder’s margin in it.' : ''
  if (e.against === 'under')
    return `Treat the estimate as a floor, not a budget. It prices what’s drawn at rough trade rates: ${house}, against ${band} in ${guide}. Project-home builders often land nearer the estimate.${owner}`
  if (e.against === 'over') return `The estimate comes to ${house}, over ${guide} (${band}). Check the rates and quotes for anything unusual.${owner}`
  return `The estimate comes to ${house}, within ${guide} (${band}).${owner}`
}

export interface BridgeStep {
  label: string
  /** What the step stands for, in a line. */
  note: string
  /** Whole dollars. */
  amount: number
}

/**
 * The bridge from an estimate up to the low end of the guide over it, as rows that add up by
 * hand: the estimate, each thing between, and the guide's low end. Each is rounded to the dollar
 * as the screen writes it, and the biggest row between takes up the odd dollar the rounding
 * leaves, so the column adds exactly. Null where there is no bridge.
 */
export function bridgeSteps(e: Estimate): { steps: BridgeStep[]; to: BridgeStep } | null {
  const b = e.bridge
  if (!b) return null
  const steps: BridgeStep[] = [{ label: 'The estimate, from the quantities', note: '', amount: Math.round(e.total) }]
  for (const r of b.rows) {
    const amount = Math.round(r.amount)
    if (r.id === 'margin') steps.push({ label: 'The builder’s margin the guide has in it', note: 'You build it yourself, so the estimate leaves it out.', amount })
    else if (r.id === 'house')
      steps.push({
        label: 'Not counted in the house itself',
        note: `${money(b.perM2)} per m² × ${e.floorArea.toFixed(2)} m²: mostly a one-off builder’s prices over the rough trade rates here, and things with no line yet (${NOT_COUNTED.join(', ')}).`,
        amount,
      })
    else steps.push({ label: `Contingency ${pct(e.contingency.share)} on ${b.rows.length > 2 ? 'those' : 'that'}`, note: '', amount })
  }
  const to = Math.round(b.to)
  const biggest = steps.slice(1).reduce((a, x) => (x.amount > a.amount ? x : a))
  biggest.amount += to - steps.reduce((t, x) => t + x.amount, 0)
  return { steps, to: { label: `A new house at a ${finishName(e).toLowerCase()} finish, low end`, note: FINISH_GUIDE_SOURCE, amount: to } }
}

/** The estimate as a CSV file: every line, each group's total, then the totals. Amounts are whole dollars, GST included. */
export function estimateCsv(e: Estimate, name: string, asAt: string): string {
  const ob = e.who === 'owner'
  const head = ['Group', 'Item', 'Where the quantity comes from', 'Quantity', 'Unit', 'Rate ($)', 'Estimate ($)', 'Quote ($)', 'Quote from', 'Amount ($)', ...(ob ? ['Materials and fees ($)', 'Labour ($)'] : [])]
  const rows: (string | number)[][] = [head]
  for (const g of e.groups) {
    for (const l of g.lines) {
      rows.push([
        g.label,
        l.label,
        l.missing ?? l.from,
        l.unit === 'item' ? '' : l.qty.toFixed(l.dp),
        l.unit === 'item' ? '' : l.unit,
        // A built-up line's rate is its estimate over its quantity: to the cent when small, so the row multiplies out.
        l.rate === null ? '' : l.parts && l.rate < 1000 ? String(Number(l.rate.toFixed(2))) : dollars(l.rate),
        dollars(l.estimate),
        l.quote && !l.byGroup ? dollars(l.quote.amount) : '',
        l.byGroup ? `Its share of ${g.label.toLowerCase()}’s quote${l.quote!.from ? ` from ${l.quote!.from}` : ''}` : (l.quote?.from ?? ''),
        dollars(l.amount),
        ...(ob ? [dollars(l.materials), dollars(l.labour)] : []),
      ])
      // What a built-up line is made of, a row each under it: quantity, unit and price, its amount
      // in words, and the money columns left empty so they still add up to the lines and totals.
      for (const c of l.parts ?? [])
        rows.push([
          g.label,
          `– ${c.label}`,
          `Part of the line above, ${c.kind}: ${money(c.amount)}`,
          c.unit === 'share' ? dollars(c.qty) : String(Math.round(c.qty * 100) / 100),
          c.unit === 'share' ? '$ of materials' : c.unit,
          c.unit === 'share' ? partPrice(c) : String(Math.round(c.price * 100) / 100),
          '',
          '',
          '',
          '',
          ...(ob ? ['', ''] : []),
        ])
    }
    rows.push([g.label, `${g.label} total`, '', '', '', '', '', '', '', dollars(g.total), ...(ob ? ['', ''] : [])])
  }
  const blank = head.map(() => '')
  const total = (label: string, amount: number) => ['', label, '', '', '', '', '', '', '', dollars(amount), ...(ob ? ['', ''] : [])]
  // The summary under the groups: the subtotal, the margin and the contingency.
  rows.push(blank)
  rows.push(total('Subtotal', e.subtotal))
  for (const l of e.lines.filter(x => x.group === 'summary')) rows.push(['', l.label, l.from, '', '', '', '', '', '', dollars(l.amount), ...(ob ? [dollars(l.materials), dollars(l.labour)] : [])])
  rows.push(blank)
  // No total before there are outside walls; with one, what it leaves out is said beside it.
  if (!e.ready) rows.push(['', `No total yet. ${NO_TOTAL}`])
  else {
    rows.push(total('Estimate', e.total))
    if (e.missing.length) rows.push(['', `${incompleteText(e.missing)}.`])
    rows.push(total('Likely low (−20%)', e.low))
    rows.push(total('Likely high (+20%)', e.high))
  }
  if (e.perM2 !== null) rows.push(total(`Per m² of floor (${e.floorArea.toFixed(2)} m²)`, e.perM2))
  if (e.housePerM2 !== null) rows.push(total('House only, per m² of floor (no site works, outside works, fees or contingency)', e.housePerM2))
  // The cross-check and the bridge to it, as the screen has them.
  if (e.against !== null && e.guide) {
    rows.push(blank)
    rows.push(total(`Cross-check: a new house at a ${finishName(e).toLowerCase()} finish, low`, e.guide.low))
    rows.push(total(`Cross-check: a new house at a ${finishName(e).toLowerCase()} finish, high`, e.guide.high))
    rows.push(['', crossCheckText(e)])
    const bridge = bridgeSteps(e)
    if (bridge) {
      rows.push(['', 'What’s not in the quantities yet'])
      for (const x of [...bridge.steps, bridge.to]) rows.push(['', x.label, x === bridge.to ? '' : x.note, '', '', '', '', '', '', String(x.amount), ...(ob ? ['', ''] : [])])
    }
  }
  if (ob) {
    rows.push(total('Materials and fees', e.materials))
    rows.push(total('Labour, if you hire trades', e.labour))
  }
  rows.push(blank)
  rows.push(['', `${name}: ${ob ? 'built by the owner' : 'built by a builder'}. ${e.quoted} of ${e.quotable} lines quoted. Starting rates are rough NSW figures as at ${asAt}, GST included.`])
  rows.push(['', CAVEAT_LINE])
  return rows.map(r => r.map(field).join(',')).join('\r\n') + '\r\n'
}

/** "1,250", "$1,250.50", "1250" → 1250. Null when it isn't an amount. */
export function parseMoney(text: string): number | null {
  const t = text.replace(/[$,\s]/g, '')
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(t)) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

/** Where a line's quantity lives, in words: "Design › Roofs" for "design/roofs". */
export function atName(at: string): string {
  const [area, tab, item] = at.split('/')
  const a = areaById(area)
  // A More item is named for itself: "Design › Rooms & areas" for "design/more/rooms".
  const t = tab === 'more' ? a?.more.items.find(x => x.id === item) : a?.tabs.find(x => x.id === tab)
  // A part of a combined tab is named too: "Design › Ground › Cut and fill".
  const part = tab !== 'more' && item ? TAB_PARTS[`${area}/${tab}`]?.find(p => p.id === item) : undefined
  return a && t ? `${a.label} › ${t.label}${part ? ` › ${part.label}` : ''}` : at
}
