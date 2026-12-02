// The builder's plan fitted on each project (its name and source, typed by the person), kept in
// this browser so the siting report can say where the plan came from later. Its own small module,
// with nothing from the projects, so the projects can forget a deleted project's entry without
// loading Fit a builder's plan.

import type { FitInfo } from './report'

const PREF = 'fit-builders-plan-v1'

/** Every project's entry kept in this browser. */
export function readFitInfos(): Record<string, FitInfo> {
  try {
    const v = JSON.parse(localStorage.getItem(PREF) ?? '{}')
    return v && typeof v === 'object' ? v : {}
  } catch {
    return {}
  }
}

export function keepFitInfo(project: string, info: FitInfo) {
  try {
    localStorage.setItem(PREF, JSON.stringify({ ...readFitInfos(), [project]: info }))
  } catch {
    // Not kept; the card still shows it for this visit.
  }
}

/** A project deleted for good: its entry goes too. */
export function forgetFitInfo(project: string) {
  try {
    const all = readFitInfos()
    if (!(project in all)) return
    delete all[project]
    localStorage.setItem(PREF, JSON.stringify(all))
  } catch {
    // Storage blocked: nothing was kept.
  }
}
