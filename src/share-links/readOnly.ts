// A shared project in the plan and site stores, held as it is: the view shows no tools, and
// should anything still try to change the plan or the site features (a key, a stray tap), the
// change is put back at once. Nothing here saves anywhere: main.tsx holds the projects session on
// a share page (holdProjects), so no project is open, the session's autosave has nowhere to write,
// and this browser's projects are never opened, tidied or touched.

import { normalizePlan, type Plan } from '../plan/model'
import { usePlan } from '../plan/store'
import { moveOldDxfEdits } from '../site/dxfIds'
import { emptySiteData, emptySiteFiles, normalizeSiteData, openSite, useSiteStore } from '../site/store'
import type { SharedProject } from './load'

let release: (() => void) | null = null

/** The plan a shared project shows, under the project's name (as opening one does). */
export function sharedPlan(p: Pick<SharedProject, 'plan' | 'meta'>): Plan | null {
  const raw = p.plan as Plan | null
  return raw && raw.version === 1 && Array.isArray(raw.walls) ? { ...normalizePlan(raw), name: p.meta.name } : null
}

/** Show a shared project, read-only. Showing a newer revision keeps the floor being looked at. */
export function showReadOnly(p: SharedProject): void {
  release?.()
  const level = usePlan.getState().activeLevel
  const plan = sharedPlan(p)
  usePlan.getState().load(plan)
  if (plan?.levels.some(l => l.id === level)) usePlan.setState({ activeLevel: level })
  const site = p.site?.data ? normalizeSiteData(p.site.data) : emptySiteData()
  // Saved before the owner's app moved its changes to DXF features to their new ids: moved here
  // the same way, so they show on the same features (a second DXF's features don't show here).
  const survey = p.survey ? { text: p.survey.dxfText, roles: p.survey.roles } : null
  openSite(moveOldDxfEdits(site, survey, null)?.data ?? site, emptySiteFiles())
  const data = useSiteStore.getState().data
  const offPlan = usePlan.subscribe(s => {
    if (s.plan !== plan || s.past.length || s.future.length) usePlan.setState({ plan, past: [], future: [] })
  })
  const offSite = useSiteStore.subscribe(s => {
    if (s.data !== data || s.past.length || s.future.length || s.tool) useSiteStore.setState({ data, past: [], future: [], tool: null })
  })
  release = () => {
    offPlan()
    offSite()
  }
}

/** Let go (the view closed). */
export function stopReadOnly() {
  release?.()
  release = null
}
