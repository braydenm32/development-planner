// The plan's words, over the walls: which way a stair goes, how long each wall is, each room's name and
// size, and the side lengths of what is picked.

import { memo, useMemo } from 'react'
import { NAME_LINE_PX, placeName, wrapWords } from '../components/declutter'
import { placeStairLabels, type LabelBox } from '../components/stairLabels'
import { pointInPolygon, type Vec2 } from '../lib/geom'
import { roomFloorNote } from '../plan/floorTypes'
import { pointOnWall, wallDir, wallLength, type Stair, type Wall } from '../plan/model'
import { hasLowSide, hasRoofMarkers, roofSide } from '../plan/roof'
import { stairLayout, stairMeetsNoFloor, stairPlanTag } from '../plan/stairs'
import { sameLook, type PlanEnv } from './env'
import { AREA_NAME_CHARS, nameSpans } from './names'
import { STAIR_MARK_OFF } from './symbols'
import { mm } from '../shell/format'

/** How long a wall is, written beside it: on the outside of the building for an external wall, on its left for the others. */
const WallLength = memo(
  ({ env, w, inside }: { env: PlanEnv; w: Wall; inside: boolean }) => {
    const off = lengthOff(env, w)
    // Lengths are in mm (the scale bar says so); the selected wall's says it too.
    const text = env.now.isSel('wall', w.id) ? `${mm(wallLength(w))} mm` : mm(wallLength(w))
    return env.tools.habits.dimLabel(w, env.symbols.dimLabel(w.a, w.b, w.kind === 'external' && inside ? -off : off, text, `dim-${w.id}`))
  },
  (a, b) => a.w === b.w && a.inside === b.inside && a.env.tools.habits === b.env.tools.habits && sameLook(a.env, b.env),
)
const lengthOff = (env: PlanEnv, w: Wall) => w.thickness / 2 + 12 / env.screen.k

export function WordLayers({ env }: { env: PlanEnv }) {
  const { group, isSel, plan, selection, tool, viewOnly } = env.now
  const { arrivingStairs, faces, roofShapes, roomShapes, stairs, wallOutlines, walls } = env.scene
  const { S, W, k, viewSig } = env.screen
  const { roofMarkers } = env.handles
  const { outlineDims } = env.symbols

  // Where each room's name goes and the lines it is written in, by the room's width on the screen.
  // Worked out when the rooms or the view change, not on every pointer move (as lag-06).
  const roomNames = useMemo(
    () =>
      new Map(
        roomShapes.map(({ room, shape }) => {
          const [x, y] = S(room.at)
          const { lines, x: at } = placeName(room.name, shape ? shape.inner.map(S) : null, [x, y])
          return [room.id, { x: at, y, lines, whole: wrapWords(room.name, AREA_NAME_CHARS) }]
        }),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [roomShapes, viewSig],
  )

  // Where each stair's UP or DN and its note sit: just off the step you start on, and clear of
  // this level's walls where that would put them on one (src/components/stairLabels.ts). Worked
  // out again only when the stairs, the walls or the view change, never as the pointer moves.
  const stairMarks = useMemo(() => {
    const out = new Map<string, { mark: Vec2; note: Vec2 | null; tag: string | null }>()
    // A label lies on a wall when any point of it does (looked at every few pixels).
    const blocked = (b: LabelBox) => {
      const nx = Math.max(1, Math.ceil(b.w / 6))
      for (let i = 0; i <= nx; i++)
        for (let j = 0; j <= 2; j++) {
          const p = W(b.x - b.w / 2 + (b.w * i) / nx, b.y - b.h / 2 + (b.h * j) / 2)
          if (wallOutlines.some(poly => pointInPolygon(p[0], p[1], poly))) return true
        }
      return false
    }
    const place = (st: Stair, arriving: boolean) => {
      if (st.width * k <= 14) return
      const L = stairLayout(st)
      const walk = arriving ? [...L.walk].reverse() : L.walk
      const a = S(walk[0])
      const b = S(walk[1])
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      const tag = st.width * k > 34 ? stairPlanTag(plan, st, arriving) : null
      out.set(`${st.id}${arriving ? '-arriving' : ''}`, { ...placeStairLabels(a, [(a[0] - b[0]) / l, (a[1] - b[1]) / l], STAIR_MARK_OFF * k, tag, blocked), tag })
    }
    for (const st of arrivingStairs) place(st, true)
    for (const st of stairs) place(st, false)
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stairs, arrivingStairs, wallOutlines, plan, viewSig])

  /**
   * A stair's words: UP or DN whenever the stair is wide enough on screen to read it and, with
   * room, how many risers and the level it takes you to; and a flag on one that meets no floor.
   * They are drawn over the walls, so no wall cuts through them, and sit clear of the walls where
   * there is room (stairMarks, below; overlap-13).
   */
  const stairWords = (st: Stair, arriving = false) => {
    const key = `${st.id}${arriving ? '-arriving' : ''}`
    const m = stairMarks.get(key)
    const nowhere = !arriving && stairMeetsNoFloor(plan, st)
    if (!m && !nowhere) return null
    const walk = stairLayout(st).walk
    const [fx, fy] = S(walk[walk.length - 1])
    return (
      <g key={key} className="stair-words">
        {m && (
          <text className="stair-label" x={m.mark[0]} y={m.mark[1]} textAnchor="middle" dominantBaseline="middle">
            {arriving ? 'DN' : 'UP'}
          </text>
        )}
        {m?.note && (
          <text className="stair-dest" x={m.note[0]} y={m.note[1]} textAnchor="middle" dominantBaseline="middle">
            {m.tag}
          </text>
        )}
        {nowhere && (
          <text className="stair-flag" x={fx} y={fy - 10} textAnchor="middle">
            Meets no floor
          </text>
        )}
      </g>
    )
  }

  return (
    <>
      {/* Stairs' UP and DN, their notes and flags: over the walls, so no wall cuts through them */}
      {arrivingStairs.map(st => stairWords(st, true))}
      {stairs.map(st => stairWords(st))}
      {/* Wall lengths */}
      {walls.map(w => {
        const off = lengthOff(env, w)
        const d = wallDir(w)
        const mid = pointOnWall(w, wallLength(w) / 2)
        const probe: Vec2 = [mid[0] - d[1] * off, mid[1] + d[0] * off]
        const inside = faces.some(f => f.area > 0 && pointInPolygon(probe[0], probe[1], f.pts))
        return <WallLength key={w.id} env={env} w={w} inside={inside} />
      })}
      {/* Room labels */}
      {roomShapes.map(({ room, shape, sameAs }) => {
        const sel = isSel('room', room.id)
        // A name is never wider than its room; the selected one is written whole, over the rest (PH-16, overlap-15).
        const { x, y, lines, whole } = roomNames.get(room.id)!
        const written = sel ? whole : lines
        return (
          <g key={`label-${room.id}`} className={`room-label${sel ? ' selected' : ''}`}>
            <text className="room-name" x={x} y={y - 7 - (written.length - 1) * NAME_LINE_PX} textAnchor="middle">
              {written.join(' ') !== room.name && <title>{room.name}</title>}
              {nameSpans(written, x)}
            </text>
            <text className={`room-area${shape && sameAs === undefined ? '' : ' open'}`} x={x} y={y + 9} textAnchor="middle">
              {sameAs !== undefined ? `same space as ${sameAs}` : shape ? `${shape.area.toFixed(2)} m²` : 'not enclosed'}
            </text>
            {roomFloorNote(plan, room) && (
              <text className="room-area" x={x} y={y + 23} textAnchor="middle">
                {roomFloorNote(plan, room)}
              </text>
            )}
          </g>
        )
      })}
      {/* Side lengths of outdoor areas, while drawing them or when one is selected */}
      {plan.areas
        .filter(a => tool === 'area' || (!group && selection?.type === 'area' && selection.id === a.id))
        .map(a => (
          <g key={`${a.id}-dims`}>{outlineDims(a.pts, `${a.id}-dim`)}</g>
        ))}
      {/* The selected roof's side lengths, past its end markers where those show (below) */}
      {roofShapes.map(({ roof: r, g }) => {
        if (!isSel('roof', r.id) || g.outline.length <= 2) return null
        const marked = !viewOnly && tool === 'select' && !group && hasRoofMarkers(r)
        const markers = marked ? roofMarkers(r).flatMap((at, i) => (roofSide(r, i) === 'eaves' ? [{ at, r: hasLowSide(r) && r.lowEdge === i ? 13 : 9 }] : [])) : []
        return <g key={`${r.id}-dims`}>{outlineDims(g.outline, `${r.id}-dim`, markers)}</g>
      })}
    </>
  )
}
