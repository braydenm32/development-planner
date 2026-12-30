// The house on the plan: stairs, furniture, walls, doors and windows, and the roofs over them.

import { memo } from 'react'
import type { Furniture, Opening, Stair, Wall } from '../plan/model'
import { sameLook, type PlanEnv } from './env'
import { openingGapDims } from '../pointer/openingGaps'

// Each of these is drawn again only when it changes, or the view or what is picked does: a drag of one leaves the rest alone.
const StairShape = memo(
  ({ env, st }: { env: PlanEnv; st: Stair }) => env.symbols.stairSymbol(st),
  (a, b) => a.st === b.st && sameLook(a.env, b.env),
)
const Piece = memo(
  ({ env, f }: { env: PlanEnv; f: Furniture }) => env.symbols.furnitureShape(f, env.now.isSel('furniture', f.id) ? ' selected' : ''),
  (a, b) => a.f === b.f && sameLook(a.env, b.env),
)
const Gap = memo(
  ({ env, o, w }: { env: PlanEnv; o: Opening; w: Wall }) => env.symbols.openingSymbol(o, w),
  (a, b) => a.o === b.o && a.w === b.w && sameLook(a.env, b.env),
)

export function HouseLayers({ env }: { env: PlanEnv }) {
  const { group, isSel, plan, selection } = env.now
  const { furniture, polys, roofShapes, stairs, walls } = env.scene
  const { path } = env.screen
  const { liveDim } = env.symbols
  return (
    <>
      {/* Stairs */}
      {stairs.map(st => (
        <StairShape key={st.id} env={env} st={st} />
      ))}
      {/* Furniture */}
      {furniture.map(f => (
        <Piece key={f.id} env={env} f={f} />
      ))}
      {/* Walls */}
      {walls.map(w => {
        const p = polys.get(w.id)
        if (!p) return null
        const sel = isSel('wall', w.id)
        return <path key={w.id} className={`wall ${w.kind}${sel ? ' selected' : ''}`} d={path(p)} />
      })}
      {/* Openings */}
      {plan.openings.map(o => {
        const w = walls.find(x => x.id === o.wall)
        return w ? <Gap key={o.id} env={env} o={o} w={w} /> : null
      })}
      {/* The selected door or window: how far it is from each corner of its wall, as its card's two boxes say */}
      {!group &&
        selection?.type === 'opening' &&
        plan.openings.filter(o => o.id === selection.id).map(o => {
          const w = walls.find(x => x.id === o.wall)
          return w ? <g key={`gaps-${o.id}`}>{openingGapDims(walls, w, o, liveDim, 'sel')}</g> : null
        })}
      {/* Roofs: under the plan's words, so a room's name or a wall's length breaks a roof line instead of being struck through by it (draw-06) */}
      {roofShapes.map(({ roof: r, g }) => (
        <g key={r.id} className={`roof${isSel('roof', r.id) ? ' selected' : ''}${g.error ? ' broken' : ''}`}>
          <path className="roof-outline" d={path(g.outline)} />
          <path className="roof-lines" d={g.lines.map(l => path(l, false)).join('')} />
        </g>
      ))}
    </>
  )
}
