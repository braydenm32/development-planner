// A built-up line as drawn, on the example project (a made-up house on the made-up sample block):
// its fold in Review › Estimate, collapsed to start and opening to its components as rows of the
// table; its prices in More › Rates in place of its flat rate; a project's own rate said with a way
// to clear it; and the CSV with a row for each component that leaves the money columns adding up.

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { exampleProjectText } from '../../example/exampleProject'
import { earthFrom, earthInputs } from '../../plan/useEarthworks'
import { readSite } from '../../safety/files'
import { parseProjectFile } from '../../share/project'
import type { Loaded } from '../../shell/useSite'
import { P } from '../buildup/cladding'
import type { Estimate } from '../estimate'
import { estimateCsv, money, partPrice, partQty, rateText } from '../format'
import { emptyCosts, type CostsData } from '../model'
import { useCosts } from '../store'

const opened = parseProjectFile(exampleProjectText())
const site = readSite(opened.survey)
const earth = earthFrom(site.terrain.grid, site.survey.boundary, earthInputs(opened.plan, site.survey))
const d = { plan: opened.plan, survey: site.survey, terrain: site.terrain, earth } as unknown as Loaded

vi.mock('../../shell/useSite', () => ({ useLoaded: () => d }))

const { EstimateTab, RatesSection } = await import('../CostsTabs')
const { useEstimate } = await import('../useEstimate')

function setCosts(patch: Partial<ReturnType<typeof useCosts.getState>>) {
  useCosts.setState(patch)
  Object.assign(useCosts.getInitialState(), useCosts.getState())
}

function estimateNow(): Estimate {
  let out: Estimate | null = null
  const Probe = () => {
    out = useEstimate(d)
    return null
  }
  renderToStaticMarkup(<Probe />)
  return out!
}

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** A CSV's rows, each split into its fields (quotes taken off). */
function rowsOf(csv: string): string[][] {
  return csv
    .trim()
    .split('\r\n')
    .map(r => {
      const out: string[] = []
      let f = ''
      let q = false
      for (let i = 0; i < r.length; i++) {
        const c = r[i]
        if (q && c === '"' && r[i + 1] === '"') {
          f += '"'
          i++
        } else if (c === '"') q = !q
        else if (c === ',' && !q) {
          out.push(f)
          f = ''
        } else f += c
      }
      return [...out, f]
    })
}

describe('a built-up line in Review › Estimate', () => {
  it('folds what it’s made of, collapsed to start', () => {
    setCosts({ data: emptyCosts(), open: ['walls'], made: [] })
    const html = renderToStaticMarkup(<EstimateTab />)
    expect(html).toMatch(/<button class="link ce-made-fold" aria-expanded="false" aria-label="What external walls, brick veneer is made of: \d+ items">/)
    expect(html).not.toContain('ce-part')
  })

  it('opens to its components as rows of the table: what, how many, the price and the amount', () => {
    setCosts({ data: emptyCosts(), open: ['walls'], made: ['cladding'] })
    const l = estimateNow().lines.find(x => x.id === 'cladding')!
    const html = renderToStaticMarkup(<EstimateTab />)
    expect(html).toContain('aria-expanded="true"')
    expect(html.split('role="row" class="ce-ln-main ce-part"').length - 1).toBe(l.parts!.length)
    const t = text(html)
    for (const c of l.parts!) expect(t).toContain(`${c.label} ${c.kind === 'labour' ? 'Labour' : 'Materials'} ${partQty(c)} ${partPrice(c)} ${money(c.amount)}`)
    expect(partPrice({ price: 1725, unit: 'thousand' })).toBe('$1,725 a thousand')
    expect(partPrice({ price: 0.45, unit: 'each' })).toBe('$0.45 each')
    expect(partPrice({ price: 3.5, unit: 'm²' })).toBe('$3.50/m²')
    expect(partPrice({ price: 0.05, unit: 'share' })).toBe('5%')
    setCosts({ made: [] })
  })

  it('says when the project’s own rate is used, with a way to clear it', () => {
    setCosts({ data: { ...emptyCosts(), rates: { 'wall-brick': 260 } }, open: ['walls'] })
    const t = text(renderToStaticMarkup(<EstimateTab />))
    expect(t).toContain('Using your own rate. Clear it to price from materials. Clear it')
    expect(t).not.toContain('What it’s made of')
    setCosts({ data: emptyCosts(), open: [] })
  })
})

describe('prices in Review › More › Rates', () => {
  it('stand in for a built-up line’s flat rate, grouped by trade', () => {
    setCosts({ data: emptyCosts() })
    const t = text(renderToStaticMarkup(<RatesSection />))
    expect(t).toContain('Wall cladding: what it’s made of')
    expect(t).toMatch(/Wall cladding: what it’s made of \d+ prices/)
  })

  it('keep a flat rate the project changed, to clear, and count a changed price', () => {
    const data: CostsData = { ...emptyCosts(), rates: { 'wall-brick': 260 }, prices: { [P.laying.id]: 2000 } }
    setCosts({ data, rateAt: 'wall-brick' })
    const html = renderToStaticMarkup(<RatesSection />)
    setCosts({ data: emptyCosts(), rateAt: null })
    const t = text(html)
    expect(t).toContain('Show only what I changed (2)')
    expect(t).toContain('Your own rate, used in place of the prices of what it’s made of.')
  })
})

describe('the CSV', () => {
  it('lists the components under their line, the money columns left to add up to the lines and totals', () => {
    setCosts({ data: emptyCosts() })
    const e = estimateNow()
    const rows = rowsOf(estimateCsv(e, 'Example', 'December 2026'))
    const head = rows[0]
    expect(head.slice(0, 10)).toEqual(['﻿Group'.replace('﻿', ''), 'Item', 'Where the quantity comes from', 'Quantity', 'Unit', 'Rate ($)', 'Estimate ($)', 'Quote ($)', 'Quote from', 'Amount ($)'])
    const l = e.lines.find(x => x.id === 'cladding')!
    const at = rows.findIndex(r => r[1] === l.label)
    const parts = rows.slice(at + 1, at + 1 + l.parts!.length)
    expect(parts.every(r => r[1].startsWith('– ') && r[6] === '' && r[9] === '')).toBe(true)
    expect(parts[0][2]).toBe(`Part of the line above, ${l.parts![0].kind}: ${money(l.parts![0].amount)}`)
    // The group's total is still its lines' amounts added up.
    const g = rows.filter(r => r[0] === 'Walls and cladding' && r[9] !== '' && !r[1].endsWith('total'))
    const total = rows.find(r => r[1] === 'Walls and cladding total')!
    expect(g.reduce((t, r) => t + Number(r[9]), 0)).toBe(Number(total[9]))
  })

  it('gives a built-up line a rate that multiplies out: quantity × rate is its estimate, to a few dollars', () => {
    setCosts({ data: emptyCosts() })
    const e = estimateNow()
    const rows = rowsOf(estimateCsv(e, 'Example', 'December 2026'))
    const built = e.lines.filter(l => l.parts && l.rate !== null && l.unit !== 'item')
    expect(built.length).toBeGreaterThan(8)
    for (const l of built) {
      const r = rows.find(x => x[1] === l.label)!
      // The quantity is shown to a decimal place or two and the rate to the cent, so allow for both.
      const slack = Number(r[5]) * 0.5 * 10 ** -l.dp + Number(r[3]) * 0.005 + 1
      expect(Math.abs(Number(r[3]) * Number(r[5]) - Number(r[6])), l.label).toBeLessThanOrEqual(slack)
    }
    // On screen the same: cents on a small built-up rate, none on a flat rate or a large one.
    expect(rateText(55.654, 'm²', true)).toBe('$55.65/m²')
    expect(rateText(11714.33, 'room', true)).toBe('$11,714 a room')
    expect(rateText(86.25, 'm²')).toBe('$86/m²')
  })
})
