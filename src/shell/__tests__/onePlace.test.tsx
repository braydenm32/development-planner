// One home for each control and one name for each thing (LD-09, HO-20, LD-26, LF-22, PH-32).

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { NEED_COUNCIL } from '../../checks/settings'
import { areaSizeText } from '../../components/planNumbers'
import { DEFAULT_VIEW } from '../../lib/storage'
import { ShowMenu } from '../../phone/CanvasBits'
import { typeInfo } from '../../site/model'

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

describe('the 3D view’s Show menu', () => {
  const levels = [{ id: 'L1', name: 'Ground floor' }]
  const menu = (view = DEFAULT_VIEW) => text(renderToStaticMarkup(<ShowMenu view={view} set={() => {}} levels={levels} phone={false} startOpen />))
  it('is the one home for every 3D switch: the house first, then the block’s (Site › 3D went)', () => {
    const t = menu()
    for (const label of ['House', 'Roof', 'Furniture', 'Trees', 'Contours', 'Spot levels', 'Reference points', 'Show as a solid block', 'Cut and fill']) expect(t).toContain(label)
    expect(t.indexOf('House')).toBeLessThan(t.indexOf('Roof'))
    expect(t).toContain('Floor framing: Design › Levels')
  })
  it('says on each greyed row why it is greyed, and counts a hidden house', () => {
    const t = menu({ ...DEFAULT_VIEW, showHouse: false })
    expect(t).toMatch(/Roof · House is off/)
    expect(t).toMatch(/Furniture · House is off/)
    expect(t).toContain('1 off')
    expect(menu()).not.toContain('House is off')
  })
})

describe('an outdoor area', () => {
  it('shows its size at the top of its card, m² and the way round', () => {
    expect(areaSizeText([[0, 0], [6, 0], [6, 4], [0, 4]])).toBe('24.00 m² · 20.00 m around')
  })
  it('the Site feature says it is the existing driveway, where Design’s Driveway is the proposed one', () => {
    expect(typeInfo('paving').label).toBe('Existing driveway or paving')
  })
})

describe('a DA with no council picked', () => {
  it('says in one short line what to do, and why', () => {
    expect(NEED_COUNCIL).toBe('Pick your council first: a DA is checked against its rules.')
  })
})
