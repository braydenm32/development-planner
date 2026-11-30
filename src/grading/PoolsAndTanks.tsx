// Pools and tanks from Earthworks (TI-17, FL-14): every pool and tank set in or on the ground, each
// with its own dig and a button that picks it (its card opens, with Sits and Depth), and a way to
// add one. A pool or tank is still a piece of furniture (Design › Interior › Furniture); adding one here starts
// that tool on it, so it's placed the same way.

import { useMemo } from 'react'
import { catalogItem } from '../plan/furnitureCatalog'
import { sitsInGround } from '../plan/groundPieces'
import type { Plan } from '../plan/model'
import { usePlan } from '../plan/store'
import type { Earth } from '../plan/useEarthworks'
import { pieceVolumes, sitsText, startGroundPiece } from './groundPieceList'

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
        <p className="muted small explain">None yet. A pool or tank set in the ground is the deepest dig on most blocks.</p>
      )}
      <div className="row">
        <button className="secondary" onClick={() => startGroundPiece('pool')}>
          Add a pool
        </button>
        <button className="secondary" onClick={() => startGroundPiece('tank')}>
          Add a water tank
        </button>
      </div>
      <p className="muted small explain">They’re placed with the Furniture tool. Pick one to set how deep it goes and where its top edge is.</p>
    </section>
  )
}
