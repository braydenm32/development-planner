// Earthworks folded into Design (R1): Design › Ground is Place, Cut and fill and Retaining walls, a part
// at a time, beside Design › Driveway; old links still land; and ⌘K finds earthworks by the words people
// use for it (NU-16, FL-10), landing where the thing is (FL-11, FL-12).

import { describe, expect, it, vi } from 'vitest'
import features from '../features.json'
import { areaById, MORE, TAB_FOLDS, TAB_PARTS } from '../menu'
import { navigate, useRouter } from '../router'
import { areaRoute, currentTab, parseHash, tabRoute, unknownHash } from '../route'
import { buildIndex, search } from '../search'
import { SECTIONS } from '../../guide/sections'
import { groundRoute, useParts } from '../../shell/parts'
import { FEATURE_FOLDS, SHOWS_WHEN } from '../searchWords'
import { tintIsWorks } from '../../plan/groundOverlay'
import { findTerm, LABEL_TERMS, termById } from '../../guide/glossary'
import { sourceWords } from '../../checks/earthSources'

const design = areaById('design')!

describe('Design › Ground', () => {
  it('is Place, Cut and fill and Retaining walls, with Driveway its own tab beside it', () => {
    expect(areaById('earthworks' as never)).toBeUndefined()
    expect(TAB_PARTS['design/ground'].map(p => [p.id, p.label])).toEqual([
      ['place', 'Place'],
      ['levelling', 'Cut and fill'],
      ['retaining', 'Retaining walls'],
    ])
    const ids = design.tabs.map(t => t.id)
    expect(ids.indexOf('driveway')).toBe(ids.indexOf('ground') + 1)
  })

  it('put the survey coordinates in Site › More, and the ground’s and walls’ settings on their parts (NU-23, FL-21)', () => {
    expect(areaById('site')!.more.items.find(i => i.id === 'origin')?.features).toEqual(['placement-easting', 'placement-northing'])
    const part = (id: string) => TAB_PARTS['design/ground'].find(p => p.id === id)!
    // What is dug under each floor sits under its Floor type in Design › Levels (GROUND-2).
    const levels = design.tabs.find(t => t.id === 'floors')!
    for (const f of ['earthworks-margin', 'earthworks-slab-bed', 'earthworks-subfloor-gap', 'earthworks-under-floor']) {
      expect(levels.features).toContain(f)
      expect(part('levelling').features).not.toContain(f)
    }
    expect(part('retaining').features).toContain('retaining-offer-settings')
    // Every part's features are the tab's too, so each has its home in the menu.
    const tab = design.tabs.find(t => t.id === 'ground')!
    for (const p of TAB_PARTS['design/ground']) for (const f of p.features) expect(tab.features, f).toContain(f)
    const where = (id: string) => features.find(f => f.id === id)!.where
    expect(where('placement-easting')).toBe('Site › More › Easting and northing of plan origin')
    expect(where('earthworks-slab-bed')).toBe('Design › Levels (Under the floor, under each level’s Floor type)')
    expect(features.filter(f => /Earthworks › /.test(f.where)).map(f => f.id)).toEqual([])
  })

  it('keeps old links working: every Earthworks tab, Cut & fill, Retaining walls and More', () => {
    expect(parseHash('#/earthworks/cut-fill?view=3d&level=L1')).toEqual({ kind: 'app', area: 'design', tab: 'ground', item: 'levelling', view: '3d', level: 'L1' })
    expect(parseHash('#/earthworks/retaining-walls?view=plan&sel=w1')).toEqual({ kind: 'app', area: 'design', tab: 'ground', item: 'retaining', view: 'plan', sel: 'w1' })
    expect(parseHash('#/earthworks/place?view=plan')).toMatchObject({ area: 'design', tab: 'ground', item: 'place' })
    expect(parseHash('#/earthworks/walls?view=plan')).toMatchObject({ area: 'design', tab: 'ground', item: 'retaining' })
    expect(parseHash('#/earthworks/driveway?view=plan')).toMatchObject({ area: 'design', tab: 'driveway' })
    expect(parseHash('#/earthworks/more?view=plan')).toMatchObject({ area: 'design', tab: 'ground' })
    // More's items go where they are now.
    expect(parseHash('#/earthworks/more/origin?view=plan')).toMatchObject({ area: 'site', tab: MORE, item: 'origin' })
    expect(parseHash('#/earthworks/more/slab-bed?view=plan')).toMatchObject({ area: 'design', tab: 'floors', item: 'under-floor' })
    expect(parseHash('#/earthworks/more/retaining-offer?view=plan')).toMatchObject({ area: 'design', tab: 'ground', item: 'retaining' })
    for (const h of ['#/earthworks/cut-fill', '#/earthworks/retaining-walls', '#/earthworks/more', '#/earthworks/more/origin', '#/earthworks/place']) expect(unknownHash(h), h).toBe(false)
  })

  it('takes code that still names an old tab to the new one', () => {
    expect(currentTab('earthworks' as never, 'cut-fill')).toEqual(['design', 'ground'])
    expect(currentTab('earthworks' as never, 'walls')).toEqual(['design', 'ground'])
    expect(currentTab('design', 'rooms')).toEqual(['design', 'more'])
    expect(tabRoute(areaRoute('site'), 'earthworks' as never, 'retaining-walls')).toMatchObject({ area: 'design', tab: 'ground' })
    const pushed: string[] = []
    vi.stubGlobal('location', { hash: '' })
    vi.stubGlobal('history', { state: null, length: 1, pushState: (_s: unknown, _t: string, h: string) => pushed.push(h), replaceState: () => {} })
    navigate({ kind: 'app', area: 'design', tab: 'ground', item: 'levelling', view: 'plan' })
    expect(useRouter.getState().route).toMatchObject({ area: 'design', tab: 'ground', item: 'levelling' })
    expect(pushed).toEqual(['#/design/ground/levelling?view=plan'])
    vi.unstubAllGlobals()
  })

  it('opens a part or a fold in it from a link (FL-11)', () => {
    expect(TAB_FOLDS['design/floors']).toContain('under-floor')
    expect(parseHash('#/design/floors/under-floor?view=plan')).toMatchObject({ tab: 'floors', item: 'under-floor' })
    // Its old address, a fold of Cut and fill, lands on it in Design › Levels.
    expect(parseHash('#/design/ground/under-floor?view=plan')).toMatchObject({ tab: 'floors', item: 'under-floor' })
    expect(parseHash('#/design/ground/retaining?view=plan')).toMatchObject({ tab: 'ground', item: 'retaining' })
    // When to suggest a wall, at the foot of Retaining walls, for the room card's link (GROUND-15).
    expect(parseHash('#/design/ground/when-to-suggest?view=plan')).toMatchObject({ tab: 'ground', item: 'when-to-suggest' })
    expect(groundRoute(areaRoute('design'), 'retaining')).toMatchObject({ item: 'retaining' })
    useRouter.setState({ route: { kind: 'app', area: 'design', tab: 'ground', item: 'when-to-suggest', view: 'plan' }, focus: null })
    expect(useParts.getState().ground).toBe('retaining')
    // A word that isn't one of the tab's folds is no item.
    expect(parseHash('#/design/ground/nonsense?view=plan')).not.toHaveProperty('item')
  })
})

describe('⌘K for earthworks', () => {
  const index = buildIndex(features)
  const first = (q: string) => search(index, q)[0]

  it('takes the everyday words for the floor’s height to Place (NU-16, FL-10)', () => {
    for (const q of ['raise the floor', 'lower the floor', 'floor height', 'how high', 'raise the house', 'raise floor']) expect(first(q)?.key, q).toBe('tab:design/ground/place')
  })

  it('takes the words for its price to Review › Costs', () => {
    for (const q of ['earthworks cost', 'cost of earthworks', 'site costs', 'wall cost', 'retaining wall cost', 'tip fees']) expect(first(q)?.key, q).toBe('tab:review/costs/estimate')
  })

  it('takes digging, dirt and levelling words to Ground', () => {
    const words = ['soil', 'spoil', 'dirt', 'slope', 'truck', 'excavate', 'excavator', 'excavation', 'digging', 'earthmoving', 'embankment', 'flatten', 'platform', 'cubic metres', 'compaction', 'bulking', 'swell', 'mound', 'angle of slope', 'pad', 'house pad', 'import fill', 'build up', 'level the block', 'cut and fill']
    for (const q of words) expect(first(q)?.key, q).toBe('tab:design/ground/levelling')
    // Where the ground's settings went, their words follow them.
    for (const q of ['waffle pod']) expect(search(index, q).some(r => r.key === 'tab:design/ground/levelling'), q).toBe(true)
    // The depths dug under each floor went to Design › Levels, and their words went with them.
    for (const q of ['slab bed', 'subfloor', 'working space', 'under the floor']) expect(search(index, q).some(r => r.key === 'tab:design/floors'), q).toBe(true)
  })

  it('takes retaining walls and the suggester’s settings to Walls', () => {
    expect(first('retaining walls')?.key).toBe('tab:design/ground/retaining')
    expect(search(index, 'when to suggest').some(r => r.key === 'tab:design/ground/retaining')).toBe(true)
  })

  it('says plainly what it doesn’t work out: rock, soil type and drainage behind walls', () => {
    for (const q of ['rock', 'geotech', 'geotechnical', 'drainage behind walls', 'ground water']) expect(search(index, q).some(r => r.key === 'absent:below-ground'), q).toBe(true)
    expect(search(index, 'rock').find(r => r.key === 'absent:below-ground')?.says).toMatch(/How accurate is this\?/)
  })

  it('finds a pool or tank by the words for one: Ground lists them with their dig, and Furniture has them too', () => {
    for (const q of ['pool', 'swimming pool', 'pool dig', 'water tank', 'tank dig']) expect(first(q)?.key, q).toBe('tab:design/ground/levelling')
    expect(search(index, 'plunge pool').some(r => r.key === 'tab:design/interior/furniture')).toBe(true)
  })
})

describe('the plan’s ground tint', () => {
  it('means the cut and fill itself on Ground and Driveway, and the floor against the ground on Design’s other tabs (FL-09)', () => {
    expect(tintIsWorks('design', 'ground')).toBe(true)
    expect(tintIsWorks('design', 'driveway')).toBe(true)
    for (const t of ['plan', 'floors', 'roofs']) expect(tintIsWorks('design', t), t).toBe(false)
    for (const a of ['site', 'review', null]) expect(tintIsWorks(a, 'ground'), String(a)).toBe(false)
  })
})

describe('the earthworks’ words explained (NU-17, FL-17)', () => {
  it('has a plain line for every word the earthworks screens use', () => {
    for (const id of ['house-pad', 'bench', 'return', 'implied-wall', 'level-area', 'site-scrape', 'earth-side', 'low-side', 'natural-ground', 'finished-ground', 'levelled-ground'])
      expect(termById(id)?.says.length, id).toBeGreaterThan(40)
  })

  it('underlines them in the labels that use them', () => {
    const at = (label: string) => findTerm(label, LABEL_TERMS)?.term.id
    expect(at('House pad (under the slab)')).toBe('house-pad')
    expect(at('Level area past slab edges')).toBe('level-area')
    expect(at('Ground behind the wall (earth side)')).toBe('earth-side')
    expect(at('Ground in front (low side)')).toBe('low-side')
    // The wall's two sides are earth side and low side; “open” is kept for the open edges of level ground (GROUND-11).
    expect(findTerm('Ground in front (open side)', LABEL_TERMS)?.term.id).not.toBe('low-side')
    expect(at('Levelled to the house pad, as a flat strip (a bench) between them.')).toBe('house-pad')
    expect(findTerm('plus a 3.1 m return')?.term.id).toBe('return')
  })

  it('gives the level area past the slab one name, in the checks too', () => {
    expect(sourceWords({ id: 'pad', kind: 'pad', how: 'margin', name: 'the Ground floor’s slab pad' })).toBe('the level area past the slab of the Ground floor’s slab pad')
  })

  it('finds each by its name in ⌘K', () => {
    const index = buildIndex(features)
    for (const q of ['needed wall', 'bench', 'house pad', 'site scrape', 'earth side']) expect(search(index, q).some(r => r.kind === 'term'), q).toBe(true)
  })
})

describe('⌘K lands where the thing is (FL-11)', () => {
  const index = buildIndex(features)
  const ids = new Set(features.map(f => f.id))

  it('opens the fold a feature is in, one its tab lists', () => {
    for (const [id, fold] of Object.entries(FEATURE_FOLDS)) {
      expect(ids.has(id), id).toBe(true)
      const row = index.find(r => r.featureId === id)!
      expect(row.place.kind, id).toBe('tab')
      if (row.place.kind === 'tab') expect(TAB_FOLDS[`${row.place.area.id}/${row.place.tab.id}`], id).toContain(fold)
    }
  })

  it('says what to do first for a feature that shows only once something is so', () => {
    for (const id of Object.keys(SHOWS_WHEN)) expect(ids.has(id), id).toBe(true)
    expect(SHOWS_WHEN['implied-retaining-walls']).toMatch(/set to walls/)
  })

  it('names the tab a canvas command opens, not “On the canvas”', () => {
    const where = (q: string, key: string) => search(index, q).find(r => r.key === key)?.where
    expect(where('suggested retaining walls', 'command:suggested-walls')).toBe('Design › Ground › Retaining walls')
    expect(where('finished contours', 'command:finished-contours')).toBe('Design › Ground › Cut and fill')
  })
})

describe('the guide’s earthworks steps (FL-18)', () => {
  const steps = (id: string) => SECTIONS.find(s => s.id === id)!.steps.join(' ')

  it('give one home for how high the house sits', () => {
    expect(steps('levels')).toMatch(/Design › Ground › Place/)
    expect(steps('levels')).toMatch(/the same number/)
    expect(steps('levels')).not.toMatch(/one place/)
    expect(steps('levels')).not.toMatch(/each with its floor level/)
  })

  it('finish a retaining wall the way the tool does, and name every part of Ground', () => {
    expect(steps('earthworks')).toMatch(/click each corner, double-click to finish, then click the side the earth is on/)
    expect(steps('earthworks')).not.toMatch(/two ends/)
    for (const part of TAB_PARTS['design/ground']) expect(steps('earthworks'), part.label).toContain(`Design › Ground › ${part.label}`)
    expect(steps('earthworks')).toContain('Design › Driveway')
    expect(steps('earthworks')).toMatch(/grading brush/)
  })
})

describe('features.json on earthworks (FL-13)', () => {
  const byId = (id: string) => features.find(f => f.id === id)!

  it('makes no contrary claims about pools and tanks: their cut and fill counts in the volumes and costs', () => {
    const pools = features.filter(f => /\b(pool|tank)s?\b/i.test(f.name))
    expect(pools.length).toBeGreaterThan(1)
    // Only the earthworks *checks* leave them out (the owner's standing decision).
    const contrary = pools.filter(f => /not counted in[^.;)]*\b(volumes|costs?)\b|drawn only/i.test(f.name)).map(f => f.id)
    expect(contrary).toEqual([])
    expect(byId('furniture-outdoor-fixtures').name).toMatch(/counts in the volumes and costs, not in the earthworks checks/)
  })

  it('puts each setting where it is, under the names the app uses', () => {
    expect(byId('retaining-offer-settings').where).toBe('Design › Ground › Retaining walls (at the foot of the list)')
    expect(byId('finished-contours-toggle').name).toMatch(/under Cut and fill on Design › Ground/)
    expect(features.filter(f => /Earthworks (tab|tool rail)|every Earthworks tab|In Earthworks/.test(`${f.name} ${f.where}`)).map(f => f.id)).toEqual([])
    expect(byId('tool-move').name).toMatch(/Move on site in Design/)
    expect(features.filter(f => /Cut & fill|Retaining walls tab|Earthworks › Retaining walls/.test(`${f.name} ${f.where}`)).map(f => f.id)).toEqual([])
  })
})
