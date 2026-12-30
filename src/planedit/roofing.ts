// Roofs: from an outline drawn corner by corner, or a whole building's from one click inside its walls.

import { pointInPolygon, type Vec2 } from '../lib/geom'
import { undoToastFor } from '../plan/editActions'
import { levelById, type Plan } from '../plan/model'
import { addRoof } from '../plan/ops'
import { roofTheHouse } from '../plan/roofHouse'
import { roofAtPoint } from '../plan/roofPick'
import { moveRoofUp, roofCoveredBy, roofEavesRL, roofName, roofsOverLevel } from '../plan/roofline'
import { usePlan } from '../plan/store'
import type { PlanEnv } from './env'
import { showToast } from '../safety/store'

export function planRoofing(env: PlanEnv) {
  const { level, roofDefaults } = env.now
  const { setAreaPts } = env.draft
  const { commit, select, notify } = usePlan.getState()

  const closeRoof = (pts: Vec2[]) => {
    if (pts.length >= 3) {
      const before = usePlan.getState().plan!.roofs.length
      commit(pl => addRoof(pl, level, pts, roofDefaults))
      const after = usePlan.getState().plan!.roofs
      if (after.length > before) {
        const made = after.at(-1)!
        select({ type: 'roof', id: made.id })
        // An outline drawn wholly under the storey above: say so where it's made, with the way out.
        const over = roofCoveredBy(usePlan.getState().plan!, made)
        if (over)
          showToast({
            text: `${over.name} is built over all of this roof, so it would be inside that level.`,
            link: {
              label: `Move it up to ${over.name}`,
              go: () => {
                const st = usePlan.getState()
                // Already moved or deleted since (from its card, say): nothing to do.
                const still = st.plan?.roofs.find(r => r.id === made.id)
                if (!still || !roofCoveredBy(st.plan!, still)) return
                st.commit(pl => moveRoofUp(pl, made.id))
                st.setActiveLevel(over.id)
                st.select({ type: 'roof', id: made.id })
              },
            },
          })
      }
    }
    setAreaPts([])
  }

  /**
   * Roof one building: a click inside the walls roofs every level of the building clicked, each
   * over the part with no other level built over it (roofTheHouse), as one undo step. The roof
   * under the click is picked; when that's on a storey built over these walls, that storey shows
   * and a toast says so with Undo. Run again, it replaces the roofs it made before.
   */
  const roofThisBuilding = (at: Vec2) => {
    const st = usePlan.getState()
    const before = st.plan!
    const next = roofTheHouse(before, roofDefaults, { level, at })
    // The roof over the click: on this level, else the highest one over it.
    const over = (p: Plan) =>
      roofAtPoint(roofsOverLevel(p, level), at, 0) ??
      [...p.roofs].filter(r => r.pts.length >= 3 && pointInPolygon(at[0], at[1], r.pts)).sort((x, y) => roofEavesRL(p, y) - roofEavesRL(p, x))[0]
    if (next === before) {
      const there = over(before)
      if (!there) {
        notify('Click inside a building’s walls to roof it. To draw a roof of any shape, choose Draw a roof outline.')
        return
      }
      if (there.level !== level) st.setActiveLevel(there.level)
      st.select({ type: 'roof', id: there.id })
      notify(`This building is roofed already, so ${roofName(before, there)} is selected. Change it in its settings.`)
      return
    }
    commit(() => next)
    const made = next.roofs.filter(r => !before.roofs.some(b => b.id === r.id))
    const replaced = before.roofs.some(b => !next.roofs.some(r => r.id === b.id))
    const names = made.map(r => roofName(next, r))
    const said = `${names.length > 1 ? `Roofed: ${names.join('; ')}.` : ''}${replaced ? ' The roofs it made here before are replaced; roofs you drew are kept.' : ''}`.trim()
    // The roof under the click on this level, else one just made on it (a lower roof beside the
    // storey above), else the one over the click on the storey above.
    const here = roofsOverLevel(next, level)
    const under = over(next)
    const there = under && here.some(r => r.id === under.id) ? under : (made.find(r => here.some(h => h.id === r.id)) ?? under)
    if (!there) {
      notify(said || null)
      return
    }
    st.select({ type: 'roof', id: there.id })
    if (here.some(r => r.id === there.id)) {
      notify(said || null)
      return
    }
    const name = levelById(next, there.level)?.name ?? 'The level above'
    st.setActiveLevel(there.level)
    notify(said || null)
    undoToastFor(`${name} is built over these walls, so the roof is on ${name}, which is showing now.`, () => usePlan.getState().setActiveLevel(level))
  }

  return { closeRoof, roofThisBuilding }
}
