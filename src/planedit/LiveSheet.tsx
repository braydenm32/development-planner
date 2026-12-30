// What follows the pointer, on a sheet of its own over the plan: the wall being drawn and its length, the
// piece or door a click would place, snap marks and guides. It takes no clicks: they go to the plan.

import { ChecksPointedLayer } from '../checks/ChecksPlanLayer'
import { CornerOffsets } from '../components/GroundOverlay'
import { RetainingHover } from '../components/RetainingMarks'
import { SetbackGuide } from '../components/SetbackGuide'
import { CostsPlanLayer } from '../costs/PlanHighlight'
import { pathLength, type Vec2 } from '../lib/geom'
import { furnitureName, normDeg } from '../plan/furniture'
import { cornerOffsets } from '../plan/groundOverlay'
import { areaKind, areaTopRL, type Opening, type Plan, type Stair, type Wall } from '../plan/model'
import { MIN_OPENING, wallClear } from '../plan/openingFit'
import { newStair } from '../plan/ops'
import { stairLayout } from '../plan/stairs'
import { isOpeningTool, usePlan } from '../plan/store'
import { faceWord, FLIP_KEY } from '../plan/wallFace'
import { Carried } from './Carried'
import { SnapMarker } from './SnapMarker'
import { near } from './corners'
import type { PlanEnv } from './env'
import { useCarriedEnv } from './useCarriedEnv'
import { PictureSvg } from '../plancanvas/PictureSvg'
import { AsSvg } from '../plancanvas/switch'
import { openingGapDims } from '../pointer/openingGaps'
import { typedLabel } from '../pointer/typedEntry'
import { mm } from '../shell/format'
import { useFollowed } from '../pointer/liveValue'
import { useStreetAsk } from '../start/streetQuestion'
import { useWallFocus } from '../plan/wallFocus'

export function LiveSheet({ env }: { env: PlanEnv }) {
  const moving = usePlan(s => s.moving)
  return (
    <svg className={`plan-over tool-${env.now.tool}`} aria-hidden="true" focusable="false">
      {moving ? <Dragging env={env} moving={moving} /> : <Following env={env} />}
    </svg>
  )
}

/** While something in the plan is dragged: what moves, and the marks that follow it. */
function Dragging({ env, moving }: { env: PlanEnv; moving: Plan }) {
  const live = useCarriedEnv(env, moving)
  return (
    // All of it here, on the one sheet, the ground it carries too: a canvas would be under what moves.
    <AsSvg.Provider value={true}>
      <Carried env={env} live={live} />
      <Following env={live} />
    </AsSvg.Provider>
  )
}

function Following({ env }: { env: PlanEnv }) {
  const {
    askingStreet, byFace, draftKey, earth, frame, group, level, openingDefaults, plan, retainingThickness, selection, stairDefaults, streetPicked, survey, terrain, tool,
    touch, viewOnly, wallFace, wallStyle,
  } = env.now
  const { dragKind } = env.hand
  // What moves with the pointer: this sheet hears of it, and nothing else of the plan is drawn again.
  const cursor = useFollowed(env.hand.cursor)
  const box = useFollowed(env.hand.box)
  const hovered = useFollowed(env.hand.hoverOpening)
  const hoverOpening = hovered?.key === draftKey ? hovered : null
  // The side of the block pointed at while the street question is up, and the wall a row of Retaining walls points at.
  const streetHover = useStreetAsk(s => s.hover)
  const wallHover = useWallFocus(s => s.hover)
  const { areaPts, chain, stairStart, typed } = env.draft
  const { groundOn, levelRL, selFurniture, selWall, walls } = env.scene
  const { S, k, path, v } = env.screen
  const { furnitureShape, gapMarks, liveDim, openingSymbol, stairSymbol, streetLine, tag } = env.symbols
  const { faceSide, ghostAt, stairAngle, typedEnd } = env.aim
  const ghost = ghostAt(cursor)
  const { brush, flow, habits, ld, mn, rectRoom, sections, site, sk, strip } = env.tools

  /** Length and bearing of the side being drawn, the typed length, and the running total. */
  const drawingTag = (a: Vec2, b: Vec2, before: Vec2[]) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    const angle = ((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI + 360) % 360
    const lines = [typed ? typedLabel(typed) : `${mm(len)} mm  ${angle.toFixed(0)}°`]
    // Drawn by a face, the length is that face's: say so.
    if (byFace && before === chain) lines.push(`along the ${faceWord(wallFace)}`)
    if (before.length > 1) lines.push(`Total ${mm(pathLength(before) + len)} mm`)
    // Snapped to another level's faint wall: say whose, as the snap marker alone didn't.
    if (cursor?.on) lines.push(`to the ${cursor.on}`)
    return tag(b, lines)
  }

  /**
   * A first wall drawn by a face: an arrow off the face's middle to the side the wall goes, until
   * the run turns and its turn decides. H, or the Wall card's Flip side, flips it.
   */
  const faceMarker = (a: Vec2, b: Vec2, side: number) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (len * v.k < 40) return null
    const m: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    const out: Vec2 = [(-(b[1] - a[1]) / len) * side, ((b[0] - a[0]) / len) * side]
    const [mx, my] = S(m)
    const q = S([m[0] + out[0], m[1] + out[1]])
    const ux = (q[0] - mx) / v.k
    const uy = (q[1] - my) / v.k
    const r = wallStyle.thickness * v.k + 10
    const tip: Vec2 = [mx + ux * (r + 10), my + uy * (r + 10)]
    const base: Vec2 = [mx + ux * r, my + uy * r]
    const wing = (s: number): Vec2 => [base[0] - uy * 6 * s, base[1] + ux * 6 * s]
    return (
      <g className="face-side" aria-hidden="true">
        <path d={`M${wing(1)[0]} ${wing(1)[1]}L${tip[0]} ${tip[1]}L${wing(-1)[0]} ${wing(-1)[1]}z`} />
        <text x={tip[0] + ux * 8} y={tip[1] + uy * 8 + 4} textAnchor={Math.abs(ux) < 0.3 ? 'middle' : ux > 0 ? 'start' : 'end'}>
          {touch?.phone ? 'Wall this side' : `Wall this side · ${FLIP_KEY} flips`}
        </text>
      </g>
    )
  }

  /** The opening that a click would add, with how far it sits from each end of the wall. */
  const openingHover = (w: Wall, at: number, kind: Opening['kind']) => {
    // Kept clear of the walls that turn off its ends, and narrowed to fit, exactly as the click will place it (addOpening; draw-14).
    const run = wallClear(walls, w)
    const width = Math.min(openingDefaults[kind].width, run.to - run.from)
    if (width < MIN_OPENING) return null
    const offset = Math.min(Math.max(at, run.from + width / 2), run.to - width / 2)
    return (
      <g>
        {openingSymbol({ id: 'hover', wall: w.id, kind, offset, ...openingDefaults[kind], width, flipHinge: false, flipSwing: false }, w, true)}
        {openingGapDims(walls, w, { offset, width }, liveDim, 'hover')}
      </g>
    )
  }

  // Setbacks while drawing or dragging walls (U4). Each click puts its wall on the plan, so what's
  // still a draft is the wall to the pointer.
  const guideOn = !viewOnly && survey.boundary.length >= 3 && (tool === 'wall' || dragKind === 'wall' || dragKind === 'joint' || dragKind === 'move' || dragKind === 'group')
  const guideDrawing = (() => {
    if (!guideOn || tool !== 'wall' || !chain.length || !cursor) return []
    const a = chain[chain.length - 1]
    const b = typedEnd(a, cursor.p)
    return b ? [{ a, b, half: wallStyle.thickness / 2 }] : []
  })()

  const previewWall = (() => {
    if ((tool !== 'wall' && tool !== 'retaining') || !chain.length || !cursor) return null
    const a = chain[chain.length - 1]
    const b = typedEnd(a, cursor.p)
    if (!b) return null
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    const d: Vec2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len]
    const half = (tool === 'retaining' ? retainingThickness : wallStyle.thickness) / 2
    const n: Vec2 = [-d[1] * half, d[0] * half]
    // Drawn by a face, the line drawn is that face and the wall lies wholly to one side of it.
    const side = byFace ? faceSide([...chain, b]) : 0
    const [lo, hi] = byFace ? (side > 0 ? [0, 2] : [-2, 0]) : [-1, 1]
    const poly: Vec2[] = [
      [a[0] + n[0] * lo, a[1] + n[1] * lo],
      [b[0] + n[0] * lo, b[1] + n[1] * lo],
      [b[0] + n[0] * hi, b[1] + n[1] * hi],
      [a[0] + n[0] * hi, a[1] + n[1] * hi],
    ]
    return (
      <g>
        <path className={`wall preview${tool === 'retaining' ? ' retaining' : ''}`} d={path(poly)} />
        {byFace && <path className="chain" d={path([a, b], false)} />}
        {byFace && chain.length === 1 && faceMarker(a, b, side)}
        {drawingTag(a, b, chain)}
      </g>
    )
  })()

  // An area or roof outline being drawn: its sides so far, and the side to the pointer.
  const outlinePreview = (() => {
    if ((tool !== 'area' && tool !== 'roof') || !areaPts.length) return null
    const a = areaPts[areaPts.length - 1]
    const b = cursor ? typedEnd(a, cursor.p) : null
    return (
      <g>
        <path className={tool === 'roof' ? 'roof-draft' : 'area drawing'} d={path(b ? [...areaPts, b] : areaPts, false)} />
        {areaPts.slice(1).map((p, i) => liveDim(areaPts[i], p, 0, `draft-${i}`))}
        {b && drawingTag(a, b, areaPts)}
      </g>
    )
  })()

  const lone = chain.length === 1 ? chain[0] : areaPts.length === 1 ? areaPts[0] : null
  const firstCorner = lone && (!cursor || near(cursor.p, lone)) ? lone : null

  const stairPreview = (() => {
    if (tool !== 'stair' || !stairStart || !cursor) return null
    const angle = stairAngle(stairStart, cursor.p, cursor.kind === 'free')
    if (angle === null) return null
    const st: Stair = { ...newStair(plan, level, stairStart, angle, stairDefaults), id: 'preview' }
    // How far the stair runs, and how wide it is overall, measured square to its direction.
    const L = stairLayout(st)
    const t = (angle * Math.PI) / 180
    const along = L.outline.map(p => (p[0] - stairStart[0]) * Math.cos(t) + (p[1] - stairStart[1]) * Math.sin(t))
    const across = L.outline.map(p => -(p[0] - stairStart[0]) * Math.sin(t) + (p[1] - stairStart[1]) * Math.cos(t))
    const span = (v: number[]) => Math.max(...v) - Math.min(...v)
    return (
      <g>
        {stairSymbol(st, true)}
        {tag(cursor.p, [`${mm(span(along))} × ${mm(span(across))} mm  ${angle.toFixed(0)}°`, `${L.risers} risers`])}
      </g>
    )
  })()

  // How far the floor is above the ground at the corners being drawn or dragged: walls, and slabs and
  // decks being reshaped, from their own top. A new area's top comes from the ground once it's closed.
  const corners = ((): { pts: Vec2[]; closed: boolean; atPointer: boolean; rl: number } | null => {
    if (!groundOn) return null
    const built = (kind: string) => kind === 'slab' || kind === 'deck'
    const drawn = tool === 'wall' ? chain : []
    if (drawn.length) {
      const end = cursor && typedEnd(drawn[drawn.length - 1], cursor.p)
      return { pts: end ? [...drawn, end] : drawn, closed: false, atPointer: !!end, rl: levelRL }
    }
    if ((dragKind === 'wall' || dragKind === 'joint') && selWall) return { pts: [selWall.a, selWall.b], closed: false, atPointer: false, rl: levelRL }
    const a = dragKind === 'areaVertex' && !group && selection?.type === 'area' ? plan.areas.find(x => x.id === selection.id) : undefined
    return a && built(areaKind(a)) ? { pts: a.pts, closed: true, atPointer: false, rl: areaTopRL(plan, a) } : null
  })()

  return (
    <>
      {/* What a row of Costs or Checks under the pointer measures, the check's own pin lit (lag-11) */}
      <CostsPlanLayer plan={plan} level={level} survey={survey} terrain={terrain} earth={earth ?? null} S={S} k={k} />
      <ChecksPointedLayer plan={plan} level={level} survey={survey} terrain={terrain} earth={earth ?? null} S={S} k={k} />
      <RetainingHover walls={walls} id={wallHover} toScreen={S} />
      {/* While walls are drawn or dragged: each side's setback, and the walls that cross one (U4) */}
      {guideOn && <SetbackGuide plan={plan} level={level} survey={survey} drawing={guideDrawing} S={S} />}
      {ghost && cursor && tag(cursor.p, [`${furnitureName(ghost.item)}  ${mm(ghost.item.width)} × ${mm(ghost.item.depth)}`])}
      {ghost?.fit.touch && <SnapMarker p={S(ghost.fit.touch)} kind="wall" />}
      {box && <rect className="marquee" x={Math.min(box.a[0], box.b[0])} y={Math.min(box.a[1], box.b[1])} width={Math.abs(box.a[0] - box.b[0])} height={Math.abs(box.a[1] - box.b[1])} />}
      {dragKind === 'furnitureTurn' && selFurniture && cursor && tag(cursor.p, [`${normDeg(-selFurniture.rotation).toFixed(0)}°`])}
      {/* Drawing in progress */}
      {chain.length > 1 && <path className="chain" d={path(chain, false)} />}
      {previewWall}
      {/* The piece the Furniture tool would place, and how far it is from the walls round it */}
      {ghost && furnitureShape({ ...ghost.item, id: 'ghost' }, ' ghost')}
      {ghost && gapMarks(ghost.item)}
      {/* The door or window a click would add */}
      {hoverOpening && isOpeningTool(tool) && openingHover(hoverOpening.wall, hoverOpening.offset, tool)}
      {/* The side of the block under the pointer, while the street question is up */}
      {askingStreet && frame && (!viewOnly || touch?.phone) && streetHover !== null && streetHover !== undefined && streetHover !== streetPicked && <PictureSvg marks={[streetLine(streetHover, false)]} />}
      {site.live}
      {flow.live}
      {sections.live}
      {strip.live}
      {brush.live}
      {mn.live}
      {sk.live}
      {ld.live}
      {rectRoom.over}
      {outlinePreview}
      {stairPreview}
      {/* The first corner put down, until there's a line from it: a finger has no pointer for the line to follow (journey-27). */}
      {firstCorner && <circle className="stair-start" cx={S(firstCorner)[0]} cy={S(firstCorner)[1]} r={5} />}
      {/* The bottom step's middle, from the first click until the second. */}
      {tool === 'stair' && stairStart && <circle className="stair-start" cx={S(stairStart)[0]} cy={S(stairStart)[1]} r={5} />}
      {corners && (
        <CornerOffsets
          pts={corners.pts}
          offsets={cornerOffsets(corners.pts, corners.rl, plan.placement, survey, terrain.grid)}
          closed={corners.closed}
          atPointer={corners.atPointer}
          toScreen={S}
        />
      )}
      {cursor?.guides.map((g, i) => <path key={i} className="guide" d={path(g, false)} />)}
      {cursor &&
        cursor.kind !== 'free' &&
        (tool === 'wall' ||
          tool === 'retaining' ||
          tool === 'area' ||
          tool === 'roof' ||
          tool === 'sketch' ||
          dragKind === 'sketch' ||
          (tool === 'stair' && !stairStart) ||
          dragKind === 'joint' ||
          dragKind === 'areaVertex' ||
          dragKind === 'roofVertex' ||
          dragKind === 'furniture') && (
        <>
          <SnapMarker p={S(cursor.p)} kind={cursor.kind} faint={!!cursor.on} />
          {/* Another level's wall, before a line is being drawn (its tag says so then). */}
          {cursor.on && !previewWall && !outlinePreview && tag(cursor.p, [cursor.on])}
        </>
      )}
      {habits.live}
    </>
  )
}
