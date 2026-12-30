// Landscaping on the plan, kept out of PlanEditor itself (as the sketch layer is): drawing paths,
// outdoor steps, garden beds and fences with their tools, drawing what's there, and picking and
// dragging a piece or one of its points with Select. PlanEditor hands this the pointer, clicks and
// keys and renders what it returns. The pieces are kept in survey coordinates; the plan's frame
// (the house's) is only how they're drawn, so they stay put when the house moves.

import { useMemo, useRef, useState, type ReactNode } from 'react'
import { closestOnSegment, pathLength, pointInPolygon, type Vec2 } from '../lib/geom'
import type { Survey } from '../lib/survey'
import { fromSite, toSite, type Plan } from '../plan/model'
import type { SnapResult } from '../plan/snap'
import { livePlanNow, usePlan, type Tool } from '../plan/store'
import type { Mark } from '../plancanvas/picture'
import { PlanLayer } from '../plancanvas/PlanLayer'
import { typedKey, typedLabel, typedPoint } from '../pointer/typedEntry'
import { gradeWords, landFacts, LANDING, stepsOutline, type Ground, type LandFacts } from './calc'
import { addLand, isLandTool, landId, landOf, moveLand, type LandPiece, type LandTool } from './model'
import { useLandDefaults } from './store'
import { mm } from '../shell/format'
import { Following } from '../pointer/Following'
import type { LiveValue } from '../pointer/liveValue'

export type SnapAt = (raw: Vec2, o: { anchor?: Vec2 | null; points?: Vec2[]; free: boolean }) => SnapResult

export interface LandArgs {
  plan: Plan
  survey: Pick<Survey, 'origin' | 'boundary'>
  /** The finished ground, read at survey coordinates. */
  ground: Ground
  tool: Tool
  S: (p: Vec2) => Vec2
  /** The same for what lies under the walls: where that is written (planedit/paper.ts). */
  paper: (p: Vec2) => Vec2
  k: number
  snapAt: SnapAt
  cursor: LiveValue<SnapResult | null>
  viewOnly: boolean
  tag: (at: Vec2, lines: string[]) => ReactNode
}

const HINTS: Record<LandTool, string> = {
  path: 'Click the start of the path, then each bend. Type a length in mm and press Enter. Double-click, Enter or Esc to finish. Its width, paving and fall are in its card.',
  steps: 'Click the foot or the head of the steps, then the other end. The risers and goings are worked out from the ground at each end.',
  bed: 'Click each corner of the garden bed; click the first again, double-click or press Enter to close it. Raised or sunk, its height and edge are in its card.',
  fence: 'Click the start of the fence, then each corner. It snaps to the boundary’s corners and sides. Double-click, Enter or Esc to finish.',
}

/** A click this close to the last point (m) is the second click of a double-click. */
const SAME_POINT = 0.005
const dist = (a: Vec2, b: Vec2) => Math.hypot(b[0] - a[0], b[1] - a[1])

const lineDist = (p: Vec2, pts: Vec2[]) => pts.slice(1).reduce((m, q, i) => Math.min(m, closestOnSegment(p, pts[i], q).dist), Infinity)

/** What a piece says on the plan beside it, in a few words. */
function landTag(f: LandFacts): string {
  switch (f.kind) {
    case 'path':
      return f.facts.verdict === 'ok' ? `Path ${gradeWords(f.facts.steepest)}` : `Path ${gradeWords(f.facts.steepest)}: ${f.facts.verdict === 'steps' ? 'make it steps' : 'steep'}`
    case 'steps':
      return f.facts.risers ? `${f.facts.risers}R up${f.facts.short ? ', too short' : ''}` : 'Steps: level'
    case 'bed':
      return `${f.piece.sunk ? 'Sunk' : 'Raised'} bed ${mm(f.piece.height)}`
    case 'fence':
      return `Fence ${(f.piece.height).toFixed(1)} m`
  }
}

type Drag = { id: string; index: number } | { id: string; from: LandPiece; start: Vec2 }

/** The same answer for the same thing asked about, worked out the first time. */
function keptFor<T extends object, R>(work: (of: T) => R): (of: T) => R {
  const kept = new WeakMap<T, R>()
  return of => {
    if (!kept.has(of)) kept.set(of, work(of))
    return kept.get(of)!
  }
}

export function useLandscapeLayer(a: LandArgs) {
  const { plan, survey, ground, tool, S, paper, k, snapAt, cursor, viewOnly, tag } = a
  const pl = plan.placement
  const o = survey.origin
  // Survey coordinates to the plan's frame and back.
  const toPlan = (p: Vec2): Vec2 => fromSite([p[0] - o[0], p[1] - o[1]], pl, o)
  const toAbs = (p: Vec2): Vec2 => {
    const s = toSite(p, pl, o)
    return [s[0] + o[0], s[1] + o[1]]
  }
  const pieces = landOf(plan)
  /** What a piece says of itself on the ground: worked out once for each, and again only for one that changes. */
  const factOf = useMemo(() => {
    const boundary = survey.boundary.map(b => [b[0] + o[0], b[1] + o[1]] as Vec2)
    return keptFor((p: LandPiece): LandFacts => landFacts(p, ground, boundary))
  }, [ground, survey.boundary, o])
  const facts = useMemo(() => pieces.map(factOf), [pieces, factOf])
  const selection = usePlan(s => s.selection)
  const extra = usePlan(s => s.extra)
  const defaults = useLandDefaults()
  const active = !viewOnly && isLandTool(tool)
  const key = `${tool}`
  const [draftState, setDraft] = useState<{ key: string; pts: Vec2[]; typed: string }>({ key, pts: [], typed: '' })
  const draft = draftState.key === key ? draftState : { key, pts: [], typed: '' }
  // Leaving the tool drops what was being drawn for good: coming back starts afresh (journey-02).
  if (draftState.key !== key) setDraft(draft)
  const dragRef = useRef<Drag | null>(null)

  const finish = () => setDraft({ key, pts: [], typed: '' })

  /** Keep what's drawn as a new piece (in the plan's frame here), pick it so its card opens, and start again. */
  const keep = (pts: Vec2[]) => {
    const t = tool as LandTool
    const abs = pts.map(toAbs)
    let piece: LandPiece | null = null
    if (t === 'path' && pts.length >= 2) piece = { id: landId('path'), kind: 'path', pts: abs, ...defaults.path }
    if (t === 'fence' && pts.length >= 2) piece = { id: landId('fence'), kind: 'fence', pts: abs, height: defaults.fence.height, type: defaults.fence.type, ...(defaults.fence.raked ? { raked: true as const } : {}) }
    if (t === 'steps' && pts.length === 2) piece = { id: landId('steps'), kind: 'steps', pts: [abs[0], abs[1]], ...defaults.steps }
    if (t === 'bed' && pts.length >= 3) piece = { id: landId('bed'), kind: 'bed', pts: abs, height: defaults.bed.height, edge: defaults.bed.edge, ...(defaults.bed.sunk ? { sunk: true as const } : {}) }
    finish()
    if (!piece) return
    const st = usePlan.getState()
    st.commit(p => addLand(p, piece))
    st.select({ type: 'land', id: piece.id })
  }

  const place = (p: Vec2) => {
    const pts = draft.pts
    const last = pts[pts.length - 1]
    if (last && dist(last, p) < SAME_POINT) return
    if (tool === 'bed' && pts.length >= 3 && dist(pts[0], p) < 6 / k) return keep(pts)
    const next = [...pts, p]
    if (tool === 'steps' && next.length === 2) return keep(next)
    setDraft({ key, pts: next, typed: '' })
  }

  /** Snapped as every tool is; a fence snaps to the boundary's corners and sides too. */
  const move = (world: Vec2, free: boolean): SnapResult => {
    const s = snapAt(world, { anchor: draft.pts[draft.pts.length - 1] ?? null, points: draft.pts.slice(0, 1), free })
    if (tool !== 'fence' || free || s.kind === 'end') return s
    const ring = survey.boundary.map(b => fromSite(b, pl, o))
    const tol = 8 / k
    const corner = ring.find(c => dist(c, world) < tol)
    if (corner) return { p: [corner[0], corner[1]], kind: 'end', guides: [] }
    let best: Vec2 | null = null
    let bestD = tol
    ring.forEach((c, i) => {
      const r = closestOnSegment(world, c, ring[(i + 1) % ring.length])
      if (r.dist < bestD) {
        bestD = r.dist
        best = r.point
      }
    })
    return best ? { p: best, kind: 'wall', guides: [] } : s
  }

  const click = (world: Vec2, free: boolean): boolean => {
    if (!active) return false
    place(move(world, free).p)
    return true
  }

  const dblclick = (): boolean => {
    if (!active) return false
    if (draft.pts.length) keep(draft.pts)
    return true
  }

  const key_ = (e: KeyboardEvent): boolean => {
    if (!active) return false
    const from = draft.pts[draft.pts.length - 1]
    const next = from ? typedKey(draft.typed, e.key, true) : null
    if (next !== null) {
      setDraft({ ...draft, typed: next })
      return true
    }
    if (e.key === 'Backspace' && draft.typed) {
      setDraft({ ...draft, typed: draft.typed.slice(0, -1) })
      return true
    }
    if (e.key === 'Backspace' && draft.pts.length) {
      setDraft({ ...draft, pts: draft.pts.slice(0, -1) })
      return true
    }
    if (draft.typed && e.key.length === 1 && !e.ctrlKey && !e.metaKey) return true
    if (e.key === 'Enter') {
      if (from && draft.typed) {
        const p = typedPoint(from, cursor.now?.p ?? from, draft.typed)
        if (p) place(p)
        return true
      }
      if (draft.pts.length) {
        keep(draft.pts)
        return true
      }
      return false
    }
    if (e.key === 'Escape' && draft.pts.length) {
      // A path or fence with two points or more is kept; anything shorter goes.
      keep(draft.pts)
      return true
    }
    return false
  }

  // ---- Picking and dragging ----

  /** The piece under a point of the plan, if any: on a path or fence's line, in steps or a bed. */
  const hit = (world: Vec2): LandPiece | null => {
    const tol = 6 / k
    // Fences and steps over paths over beds, as they're drawn.
    const order = [...pieces].sort((x, y) => rank(y) - rank(x))
    for (const p of order) {
      const pts = p.pts.map(toPlan)
      if (p.kind === 'fence' && lineDist(world, pts) < tol) return p
      if (p.kind === 'steps' && pointInPolygon(world[0], world[1], stepsOutline(pts[0], pts[1], p.width))) return p
      if (p.kind === 'path' && lineDist(world, pts) < p.width / 2 + tol) return p
      if (p.kind === 'bed' && (pointInPolygon(world[0], world[1], pts) || lineDist(world, [...pts, pts[0]]) < tol)) return p
    }
    return null
  }

  /** A press with Select on a piece picks it and starts moving it. True when it took the press. */
  const pick = (world: Vec2): boolean => {
    const p = hit(world)
    if (!p) return false
    usePlan.getState().select({ type: 'land', id: p.id })
    if (viewOnly) return true
    usePlan.getState().beginGesture()
    dragRef.current = { id: p.id, from: p, start: toAbs(world) }
    return true
  }

  const single = !extra.length && selection?.type === 'land' ? pieces.find(p => p.id === selection.id) : undefined
  const handlesShow = !!single && !viewOnly && tool === 'select'
  const handleAt = (sx: number, sy: number) => (single && handlesShow ? single.pts.findIndex(p => Math.hypot(S(toPlan(p))[0] - sx, S(toPlan(p))[1] - sy) < 9) : -1)

  const grabHandle = (sx: number, sy: number): boolean => {
    const i = handleAt(sx, sy)
    if (!single || i < 0) return false
    usePlan.getState().beginGesture()
    dragRef.current = { id: single.id, index: i }
    return true
  }

  const drag = (world: Vec2, free: boolean): SnapResult | null => {
    const d = dragRef.current
    if (!d) return null
    const st = usePlan.getState()
    const set = (fn: (p: LandPiece) => LandPiece) => st.carry(pl => ({ ...pl, landscape: landOf(pl).map(x => (x.id === d.id ? fn(x) : x)) }))
    if ('index' in d) {
      const piece = landOf(livePlanNow() ?? plan).find(x => x.id === d.id)
      if (!piece) return null
      const s = snapAt(world, { points: piece.pts.filter((_, i) => i !== d.index).map(toPlan), free })
      const at = toAbs(s.p)
      set(x => ({ ...x, pts: x.pts.map((q, i) => (i === d.index ? at : q)) }) as LandPiece)
      return s
    }
    const now = toAbs(world)
    const raw: Vec2 = [now[0] - d.start[0], now[1] - d.start[1]]
    const delta: Vec2 = free ? raw : [Math.round(raw[0] * 100) / 100, Math.round(raw[1] * 100) / 100]
    set(() => moveLand(d.from, delta))
    return null
  }

  /** True when a drag of a piece was under way (PlanEditor ends the gesture). */
  const release = () => {
    const had = !!dragRef.current
    dragRef.current = null
    return had
  }

  // ---- Drawing ----

  const isSel = (id: string) => (selection?.type === 'land' && selection.id === id) || extra.some(x => x.type === 'land' && x.id === id)
  const pathOn = (to: LandArgs['S'], pts: Vec2[], close = false) => (pts.length ? `M${pts.map(p => to(p).map(n => n.toFixed(1)).join(' ')).join('L')}${close ? 'Z' : ''}` : '')

  const path = (pts: Vec2[], close = false) => pathOn(S, pts, close)

  /** A bed or a path, which lie under the walls. */
  const flat = (f: LandFacts): Mark | null => {
    const p = f.piece
    const d = pathOn(paper, p.pts.map(toPlan), f.kind === 'bed')
    const sel = isSel(p.id) ? ' selected' : ''
    if (f.kind === 'bed') return { t: 'path', key: p.id, felt: true, cls: `land-bed${f.piece.sunk ? ' sunk' : ''} edge-${f.piece.edge}${sel}`, d }
    if (f.kind !== 'path') return null
    return {
      t: 'group',
      key: p.id,
      cls: `land-path paving-${f.piece.paving} ${f.facts.verdict}${sel}`,
      marks: [
        { t: 'path', felt: true, cls: 'land-path-edge', d, style: { strokeWidth: Math.max(2, f.piece.width * k + 2) } },
        { t: 'path', cls: 'land-path-fill', d, style: { strokeWidth: Math.max(1, f.piece.width * k) } },
        !!f.piece.fall && { t: 'path', cls: 'land-path-fall', d },
      ],
    }
  }

  /** Steps or a fence, which stand over them. */
  const mark = (f: LandFacts): ReactNode => {
    const p = f.piece
    const pts = p.pts.map(toPlan)
    const sel = isSel(p.id) ? ' selected' : ''
    if (f.kind === 'steps') {
      const piece = f.piece
      const [a, b] = pts
      const from = f.facts.bottom === 'a' ? a : b
      const to = f.facts.bottom === 'a' ? b : a
      const len = dist(a, b) || 1
      const u: Vec2 = [(to[0] - from[0]) / len, (to[1] - from[1]) / len]
      const n: Vec2 = [(-u[1] * piece.width) / 2, (u[0] * piece.width) / 2]
      const lines = f.facts.nosings.slice(1).map(s => {
        const c: Vec2 = [from[0] + u[0] * s, from[1] + u[1] * s]
        return path([
          [c[0] + n[0], c[1] + n[1]],
          [c[0] - n[0], c[1] - n[1]],
        ])
      })
      // The arrow points up the steps, from the foot.
      const tip = S(to)
      const base = S(from)
      return (
        <g key={p.id} className={`land-steps${f.facts.short ? ' short' : ''}${sel}`}>
          <path className="land-steps-outline" d={path(stepsOutline(a, b, piece.width), true)} />
          <path className="land-steps-treads" d={lines.join('')} />
          <path className="land-steps-arrow" d={`M${base[0].toFixed(1)} ${base[1].toFixed(1)}L${tip[0].toFixed(1)} ${tip[1].toFixed(1)}`} />
          <circle className="land-steps-tip" cx={tip[0]} cy={tip[1]} r={2.5} />
        </g>
      )
    }
    if (f.kind !== 'fence') return null
    const piece = f.piece
    const posts = f.facts.panels.flatMap((q, i) => (i === 0 ? [q.a, q.b] : [q.b])).map(toPlan)
    return (
      <g key={p.id} className={`land-fence type-${piece.type}${sel}`}>
        <path className="land-fence-line" d={path(pts)} />
        {posts.map((q, i) => {
          const [x, y] = S(q)
          return <rect key={i} className="land-fence-post" x={x - 2} y={y - 2} width={4} height={4} />
        })}
      </g>
    )
  }

  const label = (f: LandFacts) => {
    const pts = f.piece.pts.map(toPlan)
    const mid = f.kind === 'bed' ? centre(pts) : midway(pts)
    const [x, y] = S(mid)
    return (
      <text key={`${f.piece.id}-t`} className={`land-tag${f.kind === 'path' && f.facts.verdict !== 'ok' ? ` ${f.facts.verdict}` : ''}${f.kind === 'steps' && f.facts.short ? ' steps' : ''}`} x={x} y={y - 6}>
        {landTag(f)}
      </text>
    )
  }

  const preview = (at: SnapResult | null) => {
    if (!active) return null
    // A finger has no pointer for the line to follow: the points tapped show on their own (journey-27).
    if (!at)
      return draft.pts.length ? (
        <g className="land-draft">
          {draft.pts.length > 1 && <path className="land-draft-line" d={path(draft.pts)} />}
          {draft.pts.map((p, i) => (
            <circle key={i} className="land-start" cx={S(p)[0]} cy={S(p)[1]} r={i === 0 ? 4 : 2.5} />
          ))}
        </g>
      ) : null
    const last = draft.pts[draft.pts.length - 1]
    const c = at.p
    if (!last) return <circle className="land-start" cx={S(c)[0]} cy={S(c)[1]} r={3} />
    const to = draft.typed ? typedPoint(last, c, draft.typed) : c
    if (!to) return null
    const run = [...draft.pts, to]
    const total = pathLength(run)
    const words =
      tool === 'steps'
        ? (() => {
            const dz = ground(toAbs(to)) - ground(toAbs(draft.pts[0]))
            return [`${mm(dist(last, to))} mm long`, `${dz >= 0 ? 'Up' : 'Down'} ${mm(Math.abs(dz))} mm`]
          })()
        : [draft.typed ? typedLabel(draft.typed) : `${mm(dist(last, to))} mm`, ...(draft.pts.length > 1 && tool !== 'bed' ? [`${total.toFixed(2)} m in all`] : [])]
    return (
      <g className={`land-draft tool-${tool}`}>
        <path className="land-draft-line" d={path(tool === 'bed' && run.length > 2 ? [...run, run[0]] : run)} />
        {draft.pts.map((p, i) => (
          <circle key={i} className="land-start" cx={S(p)[0]} cy={S(p)[1]} r={i === 0 ? 4 : 2.5} />
        ))}
        {tag(to, words)}
      </g>
    )
  }

  /** These pieces as they are drawn, under the walls and over them: the plan's own, or as a drag has them so far. */
  const draw = (pieces: LandPiece[]): { under: ReactNode; over: ReactNode } => {
    const facts = pieces.map(factOf)
    const picked = handlesShow ? pieces.find(p => p.id === single?.id) : undefined
    return {
      under: facts.length ? <PlanLayer sheet="house" marks={[{ t: 'group', cls: 'land-layer', marks: facts.map(flat) }]} /> : null,
      over: (
        <g className="land-over">
          {facts.filter(f => f.kind === 'steps' || f.kind === 'fence').map(mark)}
          {k > 6 && facts.map(label)}
          {picked?.pts.map((p, i) => <circle key={i} className="handle land-handle" cx={S(toPlan(p))[0]} cy={S(toPlan(p))[1]} r={5} />)}
        </g>
      ),
    }
  }
  const { under, over } = draw(pieces)
  // What's being drawn follows the pointer: it goes on the plan's top sheet, not in the plan.
  const live: ReactNode = (
    <Following value={cursor}>
      {at => {
        const drawing = preview(at)
        return drawing && <g className="land-over">{drawing}</g>
      }}
    </Following>
  )

  return {
    active,
    move,
    click,
    dblclick,
    key: key_,
    hit,
    pick,
    grabHandle,
    onHandle: (sx: number, sy: number) => handleAt(sx, sy) >= 0,
    drag,
    release,
    draw,
    under,
    over,
    live,
    hint: active ? HINTS[tool as LandTool] : null,
    drawing: draft.pts.length > 0,
    /** How many points are down. */
    points: draft.pts.length,
    /** Take the last point off, as Undo does part way through. */
    back: () => setDraft({ key, pts: draft.pts.slice(0, -1), typed: '' }),
    facts,
    /** Steps need room for a landing this long (m), for the card. */
    landing: LANDING,
  }
}

const rank = (p: LandPiece) => ({ fence: 3, steps: 2, path: 1, bed: 0 })[p.kind]

function midway(pts: Vec2[]): Vec2 {
  const half = pathLength(pts) / 2
  let left = half
  for (let i = 1; i < pts.length; i++) {
    const len = dist(pts[i - 1], pts[i])
    if (left <= len) {
      const t = len ? left / len : 0
      return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]
    }
    left -= len
  }
  return pts[0]
}

const centre = (pts: Vec2[]): Vec2 => [pts.reduce((t, p) => t + p[0], 0) / pts.length, pts.reduce((t, p) => t + p[1], 0) / pts.length]
