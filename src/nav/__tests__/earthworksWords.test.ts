// Earthworks' four tabs (FL-22): Place, Ground, Walls and Driveway, with More gone and its settings
// beside what they change; old links still land; and ⌘K finds earthworks by the words people use
// for it (NU-16, FL-10), landing where the thing is (FL-11, FL-12).

import { describe, expect, it, vi } from 'vitest'
import features from '../features.json'
import { areaById, MORE, TAB_FOLDS, tabIds } from '../menu'
import { navigate, useRouter } from '../router'
import { areaRoute, currentTab, parseHash, tabRoute, unknownHash } from '../route'
import { buildIndex, search } from '../search'
import { SECTIONS } from '../../guide/sections'
import { FEATURE_FOLDS, SHOWS_WHEN } from '../searchWords'
import { tintIsWorks } from '../../plan/groundOverlay'
import { findTerm, LABEL_TERMS, termById } from '../../guide/glossary'
import { sourceWords } from '../../checks/earthSources'

const earth = areaById('earthworks')!

describe('Earthworks’ tabs', () => {
  it('are Place, Ground, Walls and Driveway, with no More', () => {
    expect(earth.tabs.map(t => [t.id, t.label])).toEqual([
      ['place', 'Place'],
      ['ground', 'Ground'],
      ['walls', 'Walls'],
      ['driveway', 'Driveway'],
    ])
    expect(tabIds(earth)).not.toContain(MORE)
  })

  it('put the survey coordinates in Site › More, and the ground’s and walls’ settings on their tabs (NU-23, FL-21)', () => {
    expect(areaById('site')!.more.items.find(i => i.id === 'origin')?.features).toEqual(['placement-easting', 'placement-northing'])
    const ground = earth.tabs.find(t => t.id === 'ground')!
    for (const f of ['earthworks-margin', 'earthworks-slab-bed', 'earthworks-subfloor-gap']) expect(ground.features).toContain(f)
    expect(earth.tabs.find(t => t.id === 'walls')!.features).toContain('retaining-offer-settings')
    const where = (id: string) => features.find(f => f.id === id)!.where
    expect(where('placement-easting')).toBe('Site › More › Easting and northing of plan origin')
    expect(where('earthworks-slab-bed')).toBe('Earthworks › Ground (Under the floor)')
    expect(features.filter(f => /Earthworks › More/.test(f.where)).map(f => f.id)).toEqual([])
  })

  it('keep old links working: Cut & fill, Retaining walls and More', () => {
    expect(parseHash('#/earthworks/cut-fill?view=3d&level=L1')).toEqual({ kind: 'app', area: 'earthworks', tab: 'ground', view: '3d', level: 'L1' })
    expect(parseHash('#/earthworks/retaining-walls?view=plan&sel=w1')).toEqual({ kind: 'app', area: 'earthworks', tab: 'walls', view: 'plan', sel: 'w1' })
    expect(parseHash('#/earthworks/more?view=plan')).toMatchObject({ area: 'earthworks', tab: 'ground' })
    // More's items go where they are now.
    expect(parseHash('#/earthworks/more/origin?view=plan')).toMatchObject({ area: 'site', tab: MORE, item: 'origin' })
    expect(parseHash('#/earthworks/more/slab-bed?view=plan')).toMatchObject({ area: 'earthworks', tab: 'ground', item: 'under-floor' })
    expect(parseHash('#/earthworks/more/retaining-offer?view=plan')).toMatchObject({ area: 'earthworks', tab: 'walls' })
    for (const h of ['#/earthworks/cut-fill', '#/earthworks/retaining-walls', '#/earthworks/more', '#/earthworks/more/origin']) expect(unknownHash(h), h).toBe(false)
  })

  it('take code that still names an old tab to the new one', () => {
    expect(currentTab('earthworks', 'cut-fill')).toEqual(['earthworks', 'ground'])
    expect(currentTab('earthworks', 'retaining-walls')).toEqual(['earthworks', 'walls'])
    expect(currentTab('design', 'walls')).toEqual(['design', 'walls'])
    expect(areaRoute('earthworks', 'cut-fill')).toMatchObject({ tab: 'ground' })
    expect(tabRoute(areaRoute('site'), 'earthworks', 'retaining-walls')).toMatchObject({ tab: 'walls' })
    const pushed: string[] = []
    vi.stubGlobal('location', { hash: '' })
    vi.stubGlobal('history', { state: null, length: 1, pushState: (_s: unknown, _t: string, h: string) => pushed.push(h), replaceState: () => {} })
    navigate({ kind: 'app', area: 'earthworks', tab: 'cut-fill', view: 'plan' })
    expect(useRouter.getState().route).toMatchObject({ area: 'earthworks', tab: 'ground' })
    expect(pushed).toEqual(['#/earthworks/ground?view=plan'])
    vi.unstubAllGlobals()
  })

  it('open a fold in a tab’s panel from a link (FL-11)', () => {
    expect(TAB_FOLDS['earthworks/ground']).toContain('under-floor')
    expect(parseHash('#/earthworks/ground/under-floor?view=plan')).toMatchObject({ tab: 'ground', item: 'under-floor' })
    // A word that isn't one of the tab's folds is no item.
    expect(parseHash('#/earthworks/ground/nonsense?view=plan')).not.toHaveProperty('item')
  })
})

describe('⌘K for earthworks', () => {
  const index = buildIndex(features)
  const first = (q: string) => search(index, q)[0]

  it('takes the everyday words for the floor’s height to Place (NU-16, FL-10)', () => {
    for (const q of ['raise the floor', 'lower the floor', 'floor height', 'how high', 'raise the house', 'raise floor']) expect(first(q)?.key, q).toBe('tab:earthworks/place')
  })

  it('takes the words for its price to Costs › Estimate', () => {
    for (const q of ['earthworks cost', 'cost of earthworks', 'site costs', 'wall cost', 'retaining wall cost', 'tip fees']) expect(first(q)?.key, q).toBe('tab:costs/estimate')
  })

  it('takes digging, dirt and levelling words to Ground', () => {
    const words = ['soil', 'spoil', 'dirt', 'slope', 'truck', 'excavate', 'excavator', 'excavation', 'digging', 'earthmoving', 'embankment', 'flatten', 'platform', 'cubic metres', 'compaction', 'bulking', 'swell', 'mound', 'angle of slope', 'pad', 'house pad', 'import fill', 'build up', 'level the block', 'cut and fill']
    for (const q of words) expect(first(q)?.key, q).toBe('tab:earthworks/ground')
    // Where the ground's settings went, their words follow them.
    for (const q of ['slab bed', 'waffle pod', 'subfloor', 'working space']) expect(search(index, q).some(r => r.key === 'tab:earthworks/ground'), q).toBe(true)
  })

  it('takes retaining walls and the suggester’s settings to Walls', () => {
    expect(first('retaining walls')?.key).toBe('tab:earthworks/walls')
    expect(search(index, 'when to suggest').some(r => r.key === 'tab:earthworks/walls')).toBe(true)
  })

  it('says plainly what it doesn’t work out: rock, soil type and drainage behind walls', () => {
    for (const q of ['rock', 'geotech', 'geotechnical', 'drainage behind walls', 'ground water']) expect(search(index, q).some(r => r.key === 'absent:below-ground'), q).toBe(true)
    expect(search(index, 'rock').find(r => r.key === 'absent:below-ground')?.says).toMatch(/How accurate is this\?/)
  })

  it('finds a pool or tank by the words for one: Ground lists them with their dig, and Furniture has them too', () => {
    for (const q of ['pool', 'swimming pool', 'pool dig', 'water tank', 'tank dig']) expect(first(q)?.key, q).toBe('tab:earthworks/ground')
    expect(search(index, 'plunge pool').some(r => r.key === 'tab:design/furniture')).toBe(true)
  })
})

describe('the plan’s ground tint', () => {
  it('means the cut and fill itself on every Earthworks tab, and the floor against the ground in Design (FL-09)', () => {
    expect(tintIsWorks('earthworks')).toBe(true)
    for (const a of ['design', 'site', 'approvals', null]) expect(tintIsWorks(a), String(a)).toBe(false)
  })
})

describe('the earthworks’ words explained (NU-17, FL-17)', () => {
  it('has a plain line for every word the earthworks screens use', () => {
    for (const id of ['house-pad', 'bench', 'return', 'implied-wall', 'level-area', 'site-scrape', 'earth-side', 'open-side', 'natural-ground', 'finished-ground', 'levelled-ground'])
      expect(termById(id)?.says.length, id).toBeGreaterThan(40)
  })

  it('underlines them in the labels that use them', () => {
    const at = (label: string) => findTerm(label, LABEL_TERMS)?.term.id
    expect(at('House pad (under the slab)')).toBe('house-pad')
    expect(at('Level area past slab edges')).toBe('level-area')
    expect(at('Ground behind the wall (earth side)')).toBe('earth-side')
    expect(at('Ground in front (open side)')).toBe('open-side')
    expect(at('Levelled to the house pad, as a bench between them.')).toBe('house-pad')
    expect(findTerm('plus a 3.1 m return')?.term.id).toBe('return')
  })

  it('gives the level area past the slab one name, in the checks too', () => {
    expect(sourceWords({ id: 'pad', kind: 'pad', how: 'margin', name: 'the Ground floor’s slab pad' })).toBe('the level area past the slab of the Ground floor’s slab pad')
  })

  it('finds each by its name in ⌘K', () => {
    const index = buildIndex(features)
    for (const q of ['implied wall', 'bench', 'house pad', 'site scrape', 'earth side']) expect(search(index, q).some(r => r.kind === 'term'), q).toBe(true)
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
    expect(where('suggested retaining walls', 'command:suggested-walls')).toBe('Earthworks › Walls')
    expect(where('finished contours', 'command:finished-contours')).toBe('Earthworks › Ground')
  })
})

describe('the guide’s earthworks steps (FL-18)', () => {
  const steps = (id: string) => SECTIONS.find(s => s.id === id)!.steps.join(' ')

  it('give one home for how high the house sits', () => {
    expect(steps('levels')).toMatch(/one place: Earthworks › Place/)
    expect(steps('levels')).not.toMatch(/each with its floor level/)
  })

  it('finish a retaining wall the way the tool does, and name every Earthworks tab', () => {
    expect(steps('earthworks')).toMatch(/click each corner, double-click to finish, then click the side the earth is on/)
    expect(steps('earthworks')).not.toMatch(/two ends/)
    for (const tab of earth.tabs) expect(steps('earthworks'), tab.label).toContain(`Earthworks › ${tab.label}`)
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
    expect(byId('retaining-offer-settings').where).toBe('Earthworks › Walls (at the foot of the list)')
    expect(byId('finished-contours-toggle').name).toMatch(/under Cut and fill in Earthworks/)
    expect(byId('tool-move').name).toMatch(/Move on site in Design/)
    expect(features.filter(f => /Cut & fill|Retaining walls tab|Earthworks › Retaining walls/.test(`${f.name} ${f.where}`)).map(f => f.id)).toEqual([])
  })
})
