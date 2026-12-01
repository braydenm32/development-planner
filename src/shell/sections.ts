// What each tab's panel and each More item shows, by the menu's ids. The route test checks
// that every tab (bar the canvas-only ones) and every More item has something here.

import type { ComponentType } from 'react'
import type { Tool } from '../plan/store'
import { lazily } from './lazily'
import type { GroundPart, InteriorPart } from './parts'

// Each panel's code arrives when it is first opened (src/shell/lazily.tsx), a file per group.
const costs = () => import('../costs/CostsTabs')
const design = () => import('./tabs/DesignTabs')
const ground = () => import('./tabs/GroundTab')
const more = () => import('./tabs/MoreSections')
const share = () => import('./tabs/ShareTabs')
const site = () => import('./tabs/SiteTabs')

/** Each tab's panel, by `area/tab`. */
export const TAB_PANELS: Record<string, ComponentType> = {
  'site/block': lazily(() => site().then(m => m.SiteBlockTab)),
  'site/features': lazily(() => import('./tabs/SiteFeaturesTab').then(m => m.SiteFeaturesTab)),
  'site/map': lazily(() => import('../map/MapTab').then(m => m.MapTab)),
  'site/3d': lazily(() => site().then(m => m.Site3dTab)),
  'site/sun': lazily(() => import('../sun/SunTab').then(m => m.SiteSunTab)),
  'design/floors': lazily(() => design().then(m => m.FloorsTab)),
  'design/ground': lazily(() => ground().then(m => m.GroundTab)),
  'design/driveway': lazily(() => import('./tabs/EarthworksTabs').then(m => m.DrivewayTab)),
  'design/roofs': lazily(() => design().then(m => m.RoofsTab)),
  'design/interior': lazily(() => ground().then(m => m.InteriorTab)),
  'design/sections': lazily(() => import('../sections/SectionsTab').then(m => m.SectionsTab)),
  'design/options': lazily(() => import('../options/OptionsTab').then(m => m.OptionsTab)),
  'review/checks': lazily(() => import('./tabs/ChecksTab').then(m => m.ChecksTab)),
  'review/estimate': lazily(() => costs().then(m => m.EstimateTab)),
  'review/materials': lazily(() => costs().then(m => m.MaterialsTab)),
  'review/quotes': lazily(() => costs().then(m => m.QuotesTab)),
  'review/basix': lazily(() => import('../basix/BasixTab').then(m => m.BasixTab)),
  'review/stormwater': lazily(() => import('../drainage/StormwaterTab').then(m => m.StormwaterTab)),
  'share/plans': lazily(() => share().then(m => m.PlansTab)),
  'share/da-pack': lazily(() => share().then(m => m.DaPackTab)),
  'share/export': lazily(() => import('../export/ExportTab').then(m => m.ExportTab)),
  'share/send': lazily(() => share().then(m => m.SendTab)),
  'share/3d-print': lazily(() => share().then(m => m.PrintTab)),
}

/** Each More item's section, by its id. */
export const MORE_SECTIONS: Record<string, ComponentType> = {
  'survey-layers': lazily(() => more().then(m => m.SurveyLayersSection)),
  exaggeration: lazily(() => more().then(m => m.ExaggerationSection)),
  bearing: lazily(() => more().then(m => m.BearingSection)),
  'survey-warnings': lazily(() => more().then(m => m.SurveyWarningsSection)),
  'site-replace': lazily(() => more().then(m => m.ReplaceSurveySection)),
  'trace-plan': lazily(() => more().then(m => m.TracePlanSection)),
  'plan-file': lazily(() => more().then(m => m.PlanFileSection)),
  'wall-preset': lazily(() => more().then(m => m.WallPresetSection)),
  'keyboard-shortcuts': lazily(() => more().then(m => m.KeyboardSection)),
  speed: lazily(() => import('../speed/SpeedSection').then(m => m.SpeedSection)),
  'stair-defaults': lazily(() => more().then(m => m.StairDefaultsSection)),
  'flip-plan': lazily(() => import('../components/TransformTools').then(m => m.FlipPlanSection)),
  'starter-houses': lazily(() => import('../starters/StarterCards').then(m => m.StarterHousesSection)),
  'fit-plan': lazily(() => import('../fitplan/FitPlanSection').then(m => m.FitPlanSection)),
  rooms: lazily(() => design().then(m => m.RoomsTab)),
  walls: lazily(() => design().then(m => m.WallsTab)),
  origin: lazily(() => more().then(m => m.OriginSection)),
  'cost-rates': lazily(() => costs().then(m => m.RatesSection)),
  'cost-about': lazily(() => costs().then(m => m.AboutCostsSection)),
  'fine-tuning': lazily(() => more().then(m => m.FineTuningSection)),
  'print-instructions': lazily(() => more().then(m => m.PrintInstructionsSection)),
}

/** Tabs whose panel already holds a tool's options, so the tool's own options card stays away. */
export const TAB_TOOL: Record<string, Tool> = {
  'design/roofs': 'roof',
}

/** TAB_TOOL, by the part of a tab shown: Ground's Retaining walls and Place (Move the house), Interior's Furniture. */
export function tabTool(tabKey: string, parts: { ground: GroundPart; interior: InteriorPart }): Tool | undefined {
  if (tabKey === 'design/ground') return parts.ground === 'retaining' ? 'retaining' : parts.ground === 'place' ? 'move' : undefined
  if (tabKey === 'design/interior') return parts.interior === 'furniture' ? 'furniture' : undefined
  return TAB_TOOL[tabKey]
}

/** What floats beside the plan on a desktop, on the right, for a tab that has more to show there. */
export const TAB_ASIDES: Record<string, ComponentType> = {
  'review/estimate': lazily(() => costs().then(m => m.EstimateAside), null),
}
