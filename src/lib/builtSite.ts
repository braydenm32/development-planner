// A project's survey record, read and built: its DXF's layers, the survey on the roles chosen,
// and the terrain from it; and, only once the 3D view is asked for, the solid block it shows
// (siteSolidOf). The app and a shared view both build the site here, so they show the same block
// from the same record.

import { useMemo } from 'react'
import { parseDxfOnce } from './dxf'
import type { SavedProject } from './storage'
import { analyzeLayers, buildSurvey } from './survey'
import { buildTerrain } from './terrain'
import { withMadeContours } from './madeContours'
import { buildSiteSolid, type SiteSolid } from './terrainMesh'
import type { Survey } from './survey'
import type { Terrain } from './terrain'

export function useBuiltSite(project: SavedProject | null) {
  const dxfText = project?.dxfText
  const roles = project?.roles
  const doc = useMemo(() => {
    if (!dxfText) return null
    try {
      return parseDxfOnce(dxfText)
    } catch {
      return null
    }
  }, [dxfText])
  const layers = useMemo(() => (doc ? analyzeLayers(doc) : []), [doc])

  const site = useMemo(() => {
    if (!doc || !roles) return null
    try {
      const read = buildSurvey(doc, roles)
      const terrain = buildTerrain(read)
      // Spot levels alone (a CSV or LandXML file) get contours worked out from the ground they make.
      const survey = withMadeContours(read, terrain.grid)
      return { survey, terrain, error: null }
    } catch (e) {
      return { survey: null, terrain: null, error: (e as Error).message }
    }
  }, [doc, roles])

  return { layers, site }
}

/** The solid block made for each built site, kept while the site is (dropped with it). */
const solids = new WeakMap<object, SiteSolid | null>()

/**
 * The solid block the 3D view shows, on the natural ground: made the first time the 3D view
 * needs it (never for a visit that only drafts on the plan), and kept for the site after that.
 * Null when it can't be made, and the 3D view then shows nothing.
 */
export function siteSolidOf(site: { survey: Survey | null; terrain: Terrain | null }): SiteSolid | null {
  if (!site.survey || !site.terrain) return null
  if (solids.has(site)) return solids.get(site) ?? null
  let solid: SiteSolid | null = null
  try {
    solid = buildSiteSolid(site.terrain.grid, site.survey.boundary, Math.floor(site.terrain.stats.minRL) - 1)
  } catch {
    solid = null
  }
  solids.set(site, solid)
  return solid
}
