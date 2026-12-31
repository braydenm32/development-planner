// The house on the plan: stairs, furniture, walls, doors and windows, and the roofs over them, as one
// layer. When the plan is drawn on canvases (src/plancanvas) it is on a sheet of its own over the
// ground's, with the garden's paths and beds and the sketch lines that lie just under it: it changes with
// nearly every edit and with what is picked, and the ground's tint under it hardly ever does.

import { useMemo } from 'react'
import type { Furniture, Opening, Stair, Wall } from '../plan/model'
import type { Mark } from '../plancanvas/picture'
import { PlanLayer } from '../plancanvas/PlanLayer'
import type { PlanEnv } from './env'
import { openingGapDims } from '../pointer/openingGaps'

/** The same mark for the same thing in the same wall, made the first time: a drag of one leaves the rest alone. */
function madeOnce<T extends object, In = null>(make: (of: T, within: In) => Mark): (of: T, within: In) => Mark {
  const made = new WeakMap<T, { within: In; mark: Mark }>()
  return (of, within) => {
    let m = made.get(of)
    if (m?.within !== within || !m) made.set(of, (m = { within, mark: make(of, within) }))
    return m.mark
  }
}

export function HouseLayers({ env }: { env: PlanEnv }) {
  const { extra, group, isSel, plan, selection } = env.now
  const { furniture, polys, roofShapes, stairs, walls } = env.scene
  const { path, viewSig } = env.screen
  const { furnitureMark, liveDimMark, openingMark, stairMark } = env.symbols
  // Made again only when the thing changes, or the view or what is picked does.
  const { stairOf, pieceOf, openingOf } = useMemo(
    () => ({
      stairOf: madeOnce((st: Stair) => stairMark(st)),
      pieceOf: madeOnce((f: Furniture) => furnitureMark(f, isSel('furniture', f.id) ? ' selected' : '')),
      openingOf: madeOnce((o: Opening, w: Wall) => openingMark(o, w)),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [viewSig, selection, extra],
  )
  const inWalls = plan.openings.flatMap(o => {
    const w = walls.find(x => x.id === o.wall)
    return w ? [{ o, w }] : []
  })
  const marks = [
    ...stairs.map(st => stairOf(st, null)),
    ...furniture.map(f => pieceOf(f, null)),
    ...walls.map((w): Mark | null => {
      const p = polys.get(w.id)
      return p ? { t: 'path', key: w.id, felt: true, cls: `wall ${w.kind}${isSel('wall', w.id) ? ' selected' : ''}`, d: path(p) } : null
    }),
    ...inWalls.map(({ o, w }) => openingOf(o, w)),
    // The selected door or window: how far it is from each corner of its wall, as its card's two boxes say
    ...(!group && selection?.type === 'opening' ? inWalls.filter(({ o }) => o.id === selection.id) : []).map(
      ({ o, w }): Mark => ({ t: 'group', key: `gaps-${o.id}`, marks: openingGapDims(walls, w, o, liveDimMark, 'sel') }),
    ),
    // Roofs: under the plan's words, so a room's name or a wall's length breaks a roof line instead of being struck through by it (draw-06)
    ...roofShapes.map(
      ({ roof: r, g }): Mark => ({
        t: 'group',
        key: r.id,
        cls: `roof${isSel('roof', r.id) ? ' selected' : ''}${g.error ? ' broken' : ''}`,
        marks: [
          { t: 'path', felt: true, cls: 'roof-outline', d: path(g.outline) },
          { t: 'path', felt: true, cls: 'roof-lines', d: g.lines.map(l => path(l, false)).join('') },
        ],
      }),
    ),
  ]
  return <PlanLayer sheet="house" marks={marks} />
}
