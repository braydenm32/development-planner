// Pools and tanks from Earthworks (TI-17, FL-14): every pool and tank set in or on the ground, each
// with its own dig and a button that picks it (its card opens, with Sits and Depth), and a way to
// add one. A pool or tank is still a piece of furniture (Design › Furniture); adding one here starts
// that tool on it, so it's placed the same way.

import { useMemo } from 'react'
import { volumesWithout } from '../lib/earthworks'
import { navigate } from '../nav/router'
import { catalogItem } from '../plan/furnitureCatalog'
import { groundApplies, isPiecesOwn, sitsInGround } from '../plan/groundPieces'
import type { Furniture, Plan } from '../plan/model'
import { usePlan } from '../plan/store'
import type { Earth } from '../plan/useEarthworks'

/** The pieces that can go in the ground, as the catalogue has them, in the order they're offered. */
export const GROUND_PIECES = ['pool', 'tank'] as const

/** What a piece in or on the ground digs and fills, its own share of the whole (m³), or null when it moves no earth. */
export function pieceVolumes(earth: Earth | null, f: Pick<Furniture, 'id'>): { cut: number; fill: number } | null {
  if (!earth || !earth.prep.platforms.some(p => isPiecesOwn(f.id, p.id))) return null
  const rest = volumesWithout(earth.prep, p => isPiecesOwn(f.id, p.id))
  return { cut: Math.max(0, earth.result.cut - rest.cut), fill: Math.max(0, earth.result.fill - rest.fill) }
}

/** How a piece sits, in a few words. */
export function sitsText(plan: Plan, f: Furniture): string {
  if (!groundApplies(plan, f)) return 'stands on its floor (inside the house or upstairs)'
  return f.ground?.sits === 'in' ? 'in the ground' : f.ground?.sits === 'above' ? 'on a level base' : 'at its floor, as drawn'
}

/** Start the Furniture tool on a pool or a tank, in Design › Furniture, to put one on the plan. */
export function startGroundPiece(kind: (typeof GROUND_PIECES)[number]) {
  const st = usePlan.getState()
  st.setFurnitureDefaults({ ...st.furnitureDefaults, kind })
  navigate({ kind: 'app', area: 'design', tab: 'furniture', view: 'plan' })
  st.setTool('furniture')
}

/** Earthworks' list of pools and tanks, with their digs, and Add. */
export function PoolsAndTanks({ plan, earth }: { plan: Plan; earth: Earth | null }) {
  const pieces = useMemo(() => plan.furniture.filter(f => sitsInGround(f.kind)), [plan.furniture])
  const rows = useMemo(() => pieces.map(f => ({ f, own: pieceVolumes(earth, f) })), [pieces, earth])
  return (
    <section className="cf-pieces" aria-label="Pools and tanks">
      <h3>Pools and tanks</h3>
      {rows.length ? (
        <ul className="cf-pieces-list">
          {rows.map(({ f, own }) => (
            <li key={f.id}>
              <button className="link" onClick={() => usePlan.getState().select({ type: 'furniture', id: f.id })}>
                {f.label ?? catalogItem(f.kind)?.name ?? f.kind}
              </button>
              <span className="muted small">
                {' '}
                {sitsText(plan, f)}
                {own ? `: ${own.cut.toFixed(1)} m³ dug, ${own.fill.toFixed(1)} m³ filled` : ''}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">None yet. A pool or tank set in the ground is the deepest dig on most blocks.</p>
      )}
      <div className="row">
        <button className="secondary" onClick={() => startGroundPiece('pool')}>
          Add a pool
        </button>
        <button className="secondary" onClick={() => startGroundPiece('tank')}>
          Add a water tank
        </button>
      </div>
      <p className="muted small">They’re placed with the Furniture tool. Pick one to set how deep it goes and where its top edge is.</p>
    </section>
  )
}
