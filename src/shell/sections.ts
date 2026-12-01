// What each tab's panel and each More item shows, by the menu's ids. The route test checks
// that every tab (bar the canvas-only ones) and every More item has something here.

import type { ComponentType } from 'react'
import { BasixTab } from '../basix/BasixTab'
import { AboutCostsSection, EstimateAside, EstimateTab, MaterialsTab, QuotesTab, RatesSection } from '../costs/CostsTabs'
import { StormwaterTab } from '../drainage/StormwaterTab'
import type { Tool } from '../plan/store'
import type { GroundPart, InteriorPart } from './parts'
import { DrivewayTab } from './tabs/EarthworksTabs'
import { GroundTab, InteriorTab } from './tabs/GroundTab'
import { ChecksTab } from './tabs/ChecksTab'
import { OptionsTab } from '../options/OptionsTab'
import { FloorsTab, RoofsTab, RoomsTab, WallsTab } from './tabs/DesignTabs'
import { FlipPlanSection } from '../components/TransformTools'
import * as More from './tabs/MoreSections'
import { ExportTab } from '../export/ExportTab'
import { DaPackTab, PlansTab, PrintTab, SendTab } from './tabs/ShareTabs'
import { SiteFeaturesTab } from './tabs/SiteFeaturesTab'
import { Site3dTab, SiteBlockTab } from './tabs/SiteTabs'
import { SectionsTab } from '../sections/SectionsTab'
import { SiteSunTab } from '../sun/SunTab'
import { MapTab } from '../map/MapTab'
import { StarterHousesSection } from '../starters/StarterCards'
import { FitPlanSection } from '../fitplan/FitPlanSection'
import { SpeedSection } from '../speed/SpeedSection'

/** Each tab's panel, by `area/tab`. */
export const TAB_PANELS: Record<string, ComponentType> = {
  'site/block': SiteBlockTab,
  'site/features': SiteFeaturesTab,
  'site/map': MapTab,
  'site/3d': Site3dTab,
  'site/sun': SiteSunTab,
  'design/floors': FloorsTab,
  'design/ground': GroundTab,
  'design/driveway': DrivewayTab,
  'design/roofs': RoofsTab,
  'design/interior': InteriorTab,
  'design/sections': SectionsTab,
  'design/options': OptionsTab,
  'review/checks': ChecksTab,
  'review/estimate': EstimateTab,
  'review/materials': MaterialsTab,
  'review/quotes': QuotesTab,
  'review/basix': BasixTab,
  'review/stormwater': StormwaterTab,
  'share/plans': PlansTab,
  'share/da-pack': DaPackTab,
  'share/export': ExportTab,
  'share/send': SendTab,
  'share/3d-print': PrintTab,
}

/** Each More item's section, by its id. */
export const MORE_SECTIONS: Record<string, ComponentType> = {
  'survey-layers': More.SurveyLayersSection,
  exaggeration: More.ExaggerationSection,
  bearing: More.BearingSection,
  'survey-warnings': More.SurveyWarningsSection,
  'site-replace': More.ReplaceSurveySection,
  'trace-plan': More.TracePlanSection,
  'plan-file': More.PlanFileSection,
  'wall-preset': More.WallPresetSection,
  'keyboard-shortcuts': More.KeyboardSection,
  speed: SpeedSection,
  'stair-defaults': More.StairDefaultsSection,
  'flip-plan': FlipPlanSection,
  'starter-houses': StarterHousesSection,
  'fit-plan': FitPlanSection,
  rooms: RoomsTab,
  walls: WallsTab,
  origin: More.OriginSection,
  'cost-rates': RatesSection,
  'cost-about': AboutCostsSection,
  'fine-tuning': More.FineTuningSection,
  'print-instructions': More.PrintInstructionsSection,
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
  'review/estimate': EstimateAside,
}
