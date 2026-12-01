// The 3D view is loaded and built only when it's asked for (the audit: opening Site, or the first
// switch to 3D, was the slowest action of every build). Nothing of it comes with the plan.

import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { siteSolidOf, useBuiltSite } from '../../lib/builtSite'
import { analyzeLayers, guessRoles } from '../../lib/survey'
import { parseDxf } from '../../lib/dxf'
import { buildSiteSolid } from '../../lib/terrainMesh'
import type { SavedProject } from '../../lib/storage'
import { dxf, lwpolyline, point } from '../../lib/__tests__/fixtures'

/** A made-up 30 m × 40 m block falling to the north. */
function project(): SavedProject {
  const ents: string[] = []
  for (let E = 494; E <= 536; E += 2) for (let N = 994; N <= 1046; N += 2) ents.push(point('SPOT_LEVELS', [E, N, 30 - 0.1 * (N - 1000)]))
  ents.push(lwpolyline('LOT_BOUNDARY', [[500, 1000], [530, 1000], [530, 1040], [500, 1040], [500, 1000]]))
  const dxfText = dxf(ents)
  return { dxfText, roles: guessRoles(analyzeLayers(parseDxf(dxfText))) } as unknown as SavedProject
}

function built(p: SavedProject) {
  let out: ReturnType<typeof useBuiltSite>['site'] = null
  const Probe = () => {
    out = useBuiltSite(p).site
    return null
  }
  renderToStaticMarkup(createElement(Probe))
  return out as unknown as NonNullable<ReturnType<typeof useBuiltSite>['site']>
}

describe('the 3D view, only when asked for', () => {
  it('builds the site for the plan without the solid block the 3D view shows', () => {
    const site = built(project())
    expect(site.survey && site.terrain).toBeTruthy()
    expect('solid' in site).toBe(false)
  })

  it('makes the solid block once for a site, the same as it always was', () => {
    const site = built(project())
    const solid = siteSolidOf(site)!
    expect(siteSolidOf(site)).toBe(solid)
    const before = buildSiteSolid(site.terrain!.grid, site.survey!.boundary, Math.floor(site.terrain!.stats.minRL) - 1)
    expect([...solid.positions]).toEqual([...before.positions])
    expect([...solid.indices]).toEqual([...before.indices])
    expect(solid.surfaceIndexCount).toBe(before.surfaceIndexCount)
    expect(siteSolidOf({ survey: null, terrain: null })).toBeNull()
  })

  it('never fetches the 3D engine ahead: the app reaches the 3D view only through its lazy import', () => {
    const app = readFileSync('src/App.tsx', 'utf8')
    expect(app.match(/import\(['"]\.\/components\/SiteView['"]\)/g)).toHaveLength(1)
    expect(app).toMatch(/const SiteView = lazy\(\(\) => import\('\.\/components\/SiteView'\)/)
    expect(app).not.toMatch(/from ['"]three['"]/)
    expect(readFileSync('src/lib/builtSite.ts', 'utf8')).not.toMatch(/from ['"]three['"]/)
  })
})
