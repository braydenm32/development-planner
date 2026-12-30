// A feature's Type list offers only what its shape can become (site-25).
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { canBecome, FEATURE_TYPES, retype, type SiteFeature } from '../model'
import { SiteFeatureBody } from '../SiteFeaturesPanel'

const at = (geom: SiteFeature['geom'], type: SiteFeature['type']): SiteFeature => ({ id: 'f1', type, source: 'trace', geom })
const tree = at({ kind: 'point', at: [3, 4] }, 'tree')
const listed = (f: SiteFeature) => {
  const select = /Type<[\s\S]*?<select[^>]*>([\s\S]*?)<\/select>/.exec(renderToStaticMarkup(<SiteFeatureBody f={f} />))![1]
  return [...select.matchAll(/value="([^"]+)"/g)].map(m => m[1])
}

it('leaves fence, easement and paving off a tree', () => {
  const types = listed(tree)
  expect(types).toContain('tree')
  expect(types).toContain('building')
  for (const t of ['fence', 'easement', 'paving']) expect(types).not.toContain(t)
})

it('offers a drawn area every type, and nothing that would do nothing', () => {
  const area = at({ kind: 'area', pts: [[0, 0], [5, 0], [5, 5]] }, 'paving')
  expect(listed(area)).toHaveLength(FEATURE_TYPES.length)
  for (const f of [tree, area, at({ kind: 'line', pts: [[0, 0], [5, 0]] }, 'fence')])
    for (const t of listed(f)) expect(canBecome(f, t as SiteFeature['type']) && retype(f, t as SiteFeature['type']), t).toBeTruthy()
})
