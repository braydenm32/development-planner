// DXF features' ids, from where each one is, and the changes saved under the ids they had before
// (every tree on a layer was 'dxf:<layer>:0', the rest numbered on their layer). Made-up DXFs
// only, on made-up coordinates.

import { afterEach, describe, expect, it } from 'vitest'
import { dxf, lwpolyline, point, text } from '../../lib/__tests__/fixtures'
import { parseDxf } from '../../lib/dxf'
import type { LayerRole } from '../../lib/survey'
import type { ProjectMeta } from '../../projects/types'
import { showReadOnly, stopReadOnly } from '../../share-links/readOnly'
import { moveOldDxfEdits, sharedTreesNote, surveyEditsWith } from '../dxfIds'
import { featuresFromDxf, type OldIds } from '../fromDxf'
import type { SiteFeature } from '../model'
import { allFeatures, emptySiteData, normalizeSiteData, useSiteStore, type FeatureEdit, type SiteData } from '../store'

const pairs = (...items: (string | number)[]) => items.map(String).join('\n')

function insert(layer: string, [x, y]: [number, number], attribs: Record<string, string>): string {
  const tags = Object.entries(attribs)
  return [
    pairs(0, 'INSERT', 8, layer, 2, 'TREE_SYM', 10, x, 20, y, 30, 0, 41, 1, 42, 1, ...(tags.length ? [66, 1] : [])),
    ...tags.map(([tag, value]) => pairs(0, 'ATTRIB', 8, layer, 10, x, 20, y, 30, 0, 40, 0.25, 1, value, 2, tag, 70, 0)),
    ...(tags.length ? [pairs(0, 'SEQEND', 8, layer)] : []),
  ].join('\n')
}
const circle = (layer: string, [x, y]: [number, number], r: number) => pairs(0, 'CIRCLE', 8, layer, 10, x, 20, y, 30, 0, 40, r)

const ROLES: Record<string, LayerRole> = { TREES: 'tree', STREET_TREES: 'tree', NOTES: 'ignore', FENCE: 'fence' }

/** The five ways of drawing trees the review tried, three trees each (two layers: two and two). */
const LAYOUTS: Record<string, string[]> = {
  'points, labelled on another layer': [
    point('TREES', [500, 500, 0]),
    point('TREES', [510, 500, 0]),
    point('TREES', [520, 500, 0]),
    text('NOTES', [500.5, 500.5, 0], 'T1 Ø0.5'),
    text('NOTES', [510.5, 500.5, 0], 'T2 Ø0.9'),
    text('NOTES', [520.5, 500.5, 0], 'T3'),
  ],
  'blocks with attributes': [
    insert('TREES', [500, 500], { TREE_NO: '1', TRUNK: '500' }),
    insert('TREES', [510, 500], { TREE_NO: '2', TRUNK: '900' }),
    insert('TREES', [520, 500], { TREE_NO: '3' }),
  ],
  'two tree layers': [point('TREES', [500, 500, 0]), point('TREES', [510, 500, 0]), point('STREET_TREES', [500, 520, 0]), point('STREET_TREES', [510, 520, 0])],
  'trunk and canopy circles': [
    circle('TREES', [500, 500], 0.2),
    circle('TREES', [500, 500], 3),
    circle('TREES', [510, 500], 0.25),
    circle('TREES', [510, 500], 4),
    circle('TREES', [520, 500], 0.2),
    circle('TREES', [520, 500], 3),
  ],
  // A circle first in the file: the point and the block are still made before it.
  'circles, points and blocks on one layer': [circle('TREES', [520, 500], 0.2), point('TREES', [500, 500, 0]), insert('TREES', [510, 500], { TREE_NO: '2' })],
}

const read = (entities: string[], roles = ROLES, prefix = 'dxf', old?: OldIds) => featuresFromDxf(parseDxf(dxf(entities)), roles, prefix, old)
const treesOf = (fs: SiteFeature[], layer = 'TREES') => fs.filter(f => f.type === 'tree' && f.layer === layer)
const unique = (ids: string[]) => new Set(ids).size === ids.length

const site = (edits: Record<string, FeatureEdit>, extra: Partial<SiteData> = {}): SiteData => ({ ...emptySiteData(), edits, ...extra })
const shown = (data: SiteData, entities: string[], roles = ROLES) => allFeatures({ data, main: { dxfText: dxf(entities), roles }, extraDxfText: null })
const main = (entities: string[], roles = ROLES) => ({ text: dxf(entities), roles })

describe('DXF feature ids', () => {
  it('give every tree on a layer its own id, however the trees are drawn', () => {
    for (const [name, entities] of Object.entries(LAYOUTS)) {
      const fs = read(entities)
      const trees = fs.filter(f => f.type === 'tree')
      expect(trees.length, name).toBe(name === 'two tree layers' ? 4 : 3)
      expect(unique(trees.map(t => t.id)), name).toBe(true)
      for (const t of trees) expect(t.id.startsWith(`dxf:${t.layer}:`), name).toBe(true)
    }
  })

  it('are where the feature is: the same for the same file, and for the same point written another way', () => {
    const fs = read(LAYOUTS['points, labelled on another layer'])
    expect(fs.map(f => f.id)).toEqual(['dxf:TREES:point@500.00,500.00', 'dxf:TREES:point@510.00,500.00', 'dxf:TREES:point@520.00,500.00'])
    expect(read(LAYOUTS['points, labelled on another layer']).map(f => f.id)).toEqual(fs.map(f => f.id))
    // Trailing digits that differ by less than a millimetre: the same tree.
    expect(read([point('TREES', [500.0000001, 499.9999999, 0])])[0].id).toBe(fs[0].id)
    expect(read([point('TREES', [500, 500, 0])], ROLES, 'dxf2')[0].id).toBe('dxf2:TREES:point@500.00,500.00')
    // A circle tree is where its trunk is.
    expect(
      treesOf(read(LAYOUTS['trunk and canopy circles']))
        .map(t => t.id)
        .sort(),
    ).toEqual(['dxf:TREES:point@500.00,500.00', 'dxf:TREES:point@510.00,500.00', 'dxf:TREES:point@520.00,500.00'])
  })

  it('stay with each feature when a revised survey adds one before it', () => {
    const south = lwpolyline('FENCE', [[500, 480], [530, 480]])
    const west = lwpolyline('FENCE', [[500, 480.5], [500, 510]])
    const east = lwpolyline('FENCE', [[530, 480.5], [530, 510]])
    const [s, w] = read([south, west])
    const revised = read([east, south, west])
    expect(revised.slice(1).map(f => f.id)).toEqual([s.id, w.id])
    expect(unique(revised.map(f => f.id))).toBe(true)
  })

  it('tell apart two lines from the same post, whichever comes first in the file', () => {
    const a = lwpolyline('FENCE', [[500, 480], [530, 480]])
    const b = lwpolyline('FENCE', [[500, 480], [500, 510]])
    const one = read([a, b])
    const other = read([b, a])
    expect(unique(one.map(f => f.id))).toBe(true)
    expect(one.map(f => f.id).sort()).toEqual(['dxf:FENCE:line@500.00,480.00', 'dxf:FENCE:line@500.00,480.00#2'])
    const idOf = (fs: SiteFeature[], end: number) => fs.find(f => f.geom.kind === 'line' && f.geom.pts[1][0] === end)!.id
    expect(idOf(other, 530)).toBe(idOf(one, 530))
    expect(idOf(other, 500)).toBe(idOf(one, 500))
  })

  it('know the ids the features had before: trees all `:0`, the rest by their number on the layer', () => {
    const old: OldIds = new Map()
    const fs = read([...LAYOUTS['two tree layers'], lwpolyline('FENCE', [[500, 480], [530, 480]]), lwpolyline('FENCE', [[500, 470], [530, 470]])], ROLES, 'dxf', old)
    expect([...old.keys()].sort()).toEqual(['dxf:FENCE:0', 'dxf:FENCE:1', 'dxf:STREET_TREES:0', 'dxf:TREES:0'])
    expect(old.get('dxf:TREES:0')).toEqual({ layer: 'TREES', tree: true, ids: treesOf(fs).map(t => t.id) })
    expect(old.get('dxf:FENCE:1')!.ids).toEqual([fs.filter(f => f.type === 'fence')[1].id])
  })
})

describe('changes saved under the old ids', () => {
  const points = LAYOUTS['points, labelled on another layer']

  it('move to every tree on the layer: an old project’s trunk 0.4 and removal mark show on all three trees', () => {
    const old = site({ 'dxf:TREES:0': { trunk: 0.4, remove: true } })
    // What the fixed ids alone would show: the record names no tree.
    expect(treesOf(shown(old, points)).filter(t => t.remove)).toHaveLength(0)
    const moved = moveOldDxfEdits(old, main(points), null)!
    const trees = treesOf(shown(moved.data, points))
    expect(trees.map(t => [t.label, t.trunk, t.remove])).toEqual([
      ['T1', 0.4, true],
      ['T2', 0.4, true],
      ['T3', 0.4, true],
    ])
    expect(moved.data.dxfIds).toBe(2)
    expect(moved.trees).toEqual([{ layer: 'TREES', trees: 3 }])
    expect(sharedTreesNote(moved.trees)).toBe(
      'Changes to trees on layer TREES were applied to all 3 trees because of an error, now fixed. Check each tree’s trunk size and removal mark.',
    )
    // Done once: a second time does nothing.
    expect(moveOldDxfEdits(moved.data, main(points), null)).toBeNull()
    expect(moveOldDxfEdits(normalizeSiteData(JSON.parse(JSON.stringify(moved.data))), main(points), null)).toBeNull()
  })

  it('keep a move and a name on the first tree only (the one the panel showed), in each way of drawing trees', () => {
    for (const [name, entities] of Object.entries(LAYOUTS)) {
      const layers = name === 'two tree layers' ? ['TREES', 'STREET_TREES'] : ['TREES']
      const edits = Object.fromEntries(layers.map(l => [`dxf:${l}:0`, { remove: true, canopy: 9, hidden: false, label: 'Gum', geom: { kind: 'point', at: [1, 2] } } as FeatureEdit]))
      const before = read(entities)
      const moved = moveOldDxfEdits(site(edits), main(entities), null)!
      const after = shown(moved.data, entities)
      for (const layer of layers) {
        const trees = treesOf(after, layer)
        const first = treesOf(before, layer)[0]
        expect(trees.every(t => t.remove && t.canopy === 9), name).toBe(true)
        expect(trees.filter(t => t.label === 'Gum').map(t => t.id), name).toEqual([first.id])
        expect(trees.filter(t => t.geom.kind === 'point' && t.geom.at[0] === 1).map(t => t.id), name).toEqual([first.id])
        // The rest keep what the drawing says: where they are, and their sizes.
        for (const t of trees.slice(1)) expect(t.geom, name).toEqual(treesOf(before, layer).find(b => b.id === t.id)!.geom)
      }
      expect(moved.trees.map(t => t.layer), name).toEqual(layers)
    }
  })

  it('keep the drawing’s trunk sizes for what the old record didn’t change', () => {
    const blocks = LAYOUTS['blocks with attributes']
    const moved = moveOldDxfEdits(site({ 'dxf:TREES:0': { remove: true } }), main(blocks), null)!
    expect(treesOf(shown(moved.data, blocks)).map(t => [t.label, t.trunk, t.remove])).toEqual([
      ['T1', 0.5, true],
      ['T2', 0.9, true],
      ['T3', 0.3, true],
    ])
  })

  it('go across as they are for a layer with one tree, and to the feature of the same number for the rest', () => {
    const entities = [point('TREES', [500, 500, 0]), lwpolyline('FENCE', [[500, 480], [530, 480]]), lwpolyline('FENCE', [[500, 470], [530, 470]])]
    const fs = read(entities)
    const fences = fs.filter(f => f.type === 'fence')
    const moved = moveOldDxfEdits(site({ 'dxf:TREES:0': { trunk: 0.6, label: 'Fig' }, 'dxf:FENCE:1': { hidden: true } }), main(entities), null)!
    expect(moved.data.edits).toEqual({ [fs[0].id]: { trunk: 0.6, label: 'Fig' }, [fences[1].id]: { hidden: true } })
    // Only a layer with two or more trees is named in the note.
    expect(moved.trees).toEqual([])
    expect(sharedTreesNote(moved.trees)).toBeNull()
    expect(shown(moved.data, entities).map(f => f.id)).toEqual([fs[0].id, fences[0].id])
  })

  it('stay as they are when they match nothing, and give way to a change made under the new id', () => {
    const tree = read(points)[1]
    const moved = moveOldDxfEdits(
      site({ 'dxf:TREES:0': { remove: true, trunk: 0.4 }, 'dxf:TREES:1': { trunk: 2 }, 'dxf:GONE:0': { hidden: true }, [tree.id]: { trunk: 0.7 }, sf_x: { label: 'odd' } }),
      main(points),
      null,
    )!
    expect(moved.data.edits['dxf:TREES:1']).toEqual({ trunk: 2 })
    expect(moved.data.edits['dxf:GONE:0']).toEqual({ hidden: true })
    expect(moved.data.edits.sf_x).toEqual({ label: 'odd' })
    expect(moved.data.edits['dxf:TREES:0']).toBeUndefined()
    expect(moved.data.edits[tree.id]).toEqual({ remove: true, trunk: 0.7 })
  })

  it('move on the second DXF too, and the note names its file', () => {
    const moved = moveOldDxfEdits(site({ 'dxf2:TREES:0': { remove: true } }, { extraDxf: { fileName: 'arborist.dxf', roles: ROLES } }), null, { ...main(points), name: 'arborist.dxf' })!
    const ids = read(points, ROLES, 'dxf2').map(f => f.id)
    expect(Object.keys(moved.data.edits).sort()).toEqual([...ids].sort())
    expect(sharedTreesNote(moved.trees)).toBe(
      'Changes to trees on layer TREES in arborist.dxf were applied to all 3 trees because of an error, now fixed. Check each tree’s trunk size and removal mark.',
    )
    expect(sharedTreesNote([{ layer: 'TREES', trees: 6 }, { layer: 'STREET_TREES', trees: 2 }])).toBe(
      'Changes to trees on layers TREES (6 trees) and STREET_TREES (2 trees) were applied to every tree on the layer because of an error, now fixed. Check each tree’s trunk size and removal mark.',
    )
  })

  it('leave data with none of them as it is', () => {
    const data = site({ [read(points)[0].id]: { remove: true } })
    expect(moveOldDxfEdits(data, main(points), null)).toBeNull()
    expect(moveOldDxfEdits(emptySiteData(), main(points), null)).toBeNull()
  })
})

describe('an old share link', () => {
  afterEach(() => stopReadOnly())

  it('shows the same trees marked as the owner’s project does', () => {
    const roles = ROLES
    const survey = { fileName: 'made-up.dxf', dxfText: dxf(LAYOUTS['points, labelled on another layer']), roles }
    const data = site({ 'dxf:TREES:0': { trunk: 0.4, remove: true } })
    showReadOnly({ sharedBy: 'Sam', revision: 3, meta: { id: 'p1', name: 'Hill house' } as ProjectMeta, survey, plan: null, prefs: {}, site: { version: 1, data } })
    const trees = treesOf(allFeatures({ data: useSiteStore.getState().data, main: { dxfText: survey.dxfText, roles }, extraDxfText: null }))
    expect(trees.map(t => [t.trunk, t.remove])).toEqual([
      [0.4, true],
      [0.4, true],
      [0.4, true],
    ])
    expect(useSiteStore.getState().data).toEqual(moveOldDxfEdits(data, main(LAYOUTS['points, labelled on another layer']), null)!.data)
  })
})

describe('changes to the survey’s features with a revised survey', () => {
  const south = lwpolyline('FENCE', [[500, 480], [530, 480]])
  const west = lwpolyline('FENCE', [[500, 480.5], [500, 510]])
  const east = lwpolyline('FENCE', [[530, 480.5], [530, 510]])
  const fenceIds = (entities: string[]) => read(entities).map(f => f.id)

  it('keep the hidden mark on the same fence when the new file lists another one first', () => {
    // As an old project saved it: the south fence (first on the layer) hidden.
    const old = moveOldDxfEdits(site({ 'dxf:FENCE:0': { hidden: true } }), main([south, west]), null)!.data
    expect(shown(old, [south, west]).map(f => f.id)).toEqual([fenceIds([west])[0]])
    const after = shown(old, [east, south, west]).map(f => f.id)
    expect(after).toEqual([fenceIds([east])[0], fenceIds([west])[0]])
    expect(surveyEditsWith(old.edits, main([south, west]), main([east, south, west]))).toEqual({ kept: 1, lost: 0 })
  })

  it('count a change whose feature the new file no longer has, and keep it in the data', () => {
    const [s, w] = fenceIds([south, west])
    const edits = { [s]: { hidden: true }, [w]: { label: 'Paling' }, 'dxf:FENCE:7': { label: 'never matched' }, 'dxf2:X:0': {} }
    // The west fence surveyed again, 30 mm along.
    const moved = lwpolyline('FENCE', [[500.03, 480.5], [500.03, 510]])
    expect(surveyEditsWith(edits, main([south, west]), main([south, moved]))).toEqual({ kept: 1, lost: 1 })
    expect(surveyEditsWith(edits, main([south, west]), null)).toEqual({ kept: 0, lost: 2 })
    expect(surveyEditsWith({}, main([south, west]), main([south]))).toEqual({ kept: 0, lost: 0 })
  })
})
