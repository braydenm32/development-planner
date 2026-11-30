// The one inspector's header (R3): whatever is picked on the plan (a wall, room, roof, opening,
// pad, driveway, retaining wall, outdoor area, stair, furniture, sketch line or a tree on the
// site) opens the same right-hand card, headed by what kind of thing it is and its name, as
// SketchUp's Entity Info is. Pure, so the tests read it without drawing.

import { catalogItem, furnitureName } from '../plan/furniture'
import { LAND_NAMES, landById, landName } from '../landscape/model'
import { areaKind, isRetaining, type AreaKind, type Plan, type RoofType } from '../plan/model'
import { openingName } from '../plan/openingStyles'
import { selectionCounts } from '../plan/editing'
import type { Selection } from '../plan/store'
import { ROOM_TYPES } from '../plan/roomTypes'

export interface InspectorHeadText {
  /** What kind of thing it is: "Wall", "Roof", "Driveway". */
  kind: string
  /** Its own name: a room's name, "External wall", "Hip roof". */
  name: string
}

/** A retaining wall's name in the inspector's header: a new run says how many pieces it has. */
export const retainingTitle = (isNew: boolean, pieces: number) => (isNew ? (pieces > 1 ? `New retaining wall · ${pieces} pieces` : 'New retaining wall') : 'Retaining wall')

const ROOF_NAMES: Record<RoofType, string> = { hip: 'Hip roof', gable: 'Gable roof', skillion: 'Skillion roof', flat: 'Flat roof', dutch: 'Dutch gable roof' }

/** An area by what it is: a slab is the levelled pad the ground is cut and filled to. */
const AREA_WORDS: Record<AreaKind, { kind: string; name: string }> = {
  slab: { kind: 'Pad', name: 'Concrete slab' },
  driveway: { kind: 'Driveway', name: 'Driveway' },
  deck: { kind: 'Outdoor area', name: 'Deck' },
  garden: { kind: 'Outdoor area', name: 'Garden' },
}

const SKETCH_WORDS: Record<string, string> = { line: 'Sketch line', arc: 'Sketch arc', circle: 'Sketch circle', curve: 'Sketch curve', measure: 'Measurement' }

/** The header for the plan's selection; null when it is no longer on the plan. `retainingTitle` is a new retaining wall's own words. */
export function inspectorHead(plan: Plan, sel: Selection, extra: Selection[] = [], retainingTitle?: string): InspectorHeadText | null {
  if (extra.length) return { kind: 'Group', name: `${extra.length + 1} items selected` }
  switch (sel.type) {
    case 'wall': {
      const w = plan.walls.find(x => x.id === sel.id)
      if (!w) return null
      if (isRetaining(w)) return { kind: 'Retaining wall', name: retainingTitle ?? 'Retaining wall' }
      return { kind: 'Wall', name: w.kind === 'internal' ? 'Internal wall' : 'External wall' }
    }
    case 'opening': {
      const o = plan.openings.find(x => x.id === sel.id)
      return o ? { kind: o.kind === 'window' ? 'Window' : o.kind === 'opening' ? 'Opening' : 'Door', name: openingName(o) } : null
    }
    case 'room': {
      const r = plan.rooms.find(x => x.id === sel.id)
      if (!r) return null
      const type = ROOM_TYPES.find(t => t.id === r.type)?.label
      return { kind: 'Room', name: r.name.trim() || type || 'Room' }
    }
    case 'area': {
      const a = plan.areas.find(x => x.id === sel.id)
      if (!a) return null
      const words = AREA_WORDS[areaKind(a)]
      return { kind: words.kind, name: a.name.trim() || words.name }
    }
    case 'roof': {
      const r = plan.roofs.find(x => x.id === sel.id)
      return r ? { kind: 'Roof', name: ROOF_NAMES[r.type] ?? 'Roof' } : null
    }
    case 'stair': {
      const s = plan.stairs.find(x => x.id === sel.id)
      return s ? { kind: 'Stair', name: s.shape === 'straight' ? 'Straight stair' : s.shape === 'l' ? 'L-shaped stair' : 'U-shaped stair' } : null
    }
    case 'furniture': {
      const f = plan.furniture.find(x => x.id === sel.id)
      // A tank, a hot water unit or an alfresco isn't furniture: its catalogue entry says what it is.
      return f ? { kind: catalogItem(f.kind)?.kindWord ?? 'Furniture', name: furnitureName(f) } : null
    }
    case 'sketch': {
      const k = (plan.sketch ?? []).find(x => x.id === sel.id)
      return k ? { kind: k.kind === 'measure' ? 'Measurement' : 'Sketch', name: SKETCH_WORDS[k.kind] ?? 'Sketch line' } : null
    }
    // Painted ground has no card: Levelling lists it.
    case 'grade':
      return null
    case 'land': {
      const p = landById(plan, sel.id)
      return p ? { kind: LAND_NAMES[p.kind], name: landName(p) } : null
    }
  }
}

/** A group's line under its header: "2 walls, 1 door". */
export const groupLine = (all: Selection[]) => selectionCounts(all)
