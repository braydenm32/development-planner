import { useMemo, type ReactNode } from 'react'
import type { Vec2 } from '../lib/geom'
import type { Heightfield } from '../lib/terrain'
import { fromSite, isRetaining, wallDir, wallLength, type Plan, type Wall } from '../plan/model'
import { useHeldPlan } from '../plan/settled'
import { engineerNote, needsEngineer, retainingProfile } from '../plan/retaining'

interface Props {
  plan: Plan
  /** Walls on the level being drawn; only the retaining ones are marked. */
  walls: Wall[]
  origin: Vec2
  /** Finished ground, so the heights match the panel's. */
  ground: Heightfield
  /** The wall whose height is written beside it: the selected or new one. */
  show: string | null
  /** House frame to screen pixels, and pixels per metre. */
  toScreen: (p: Vec2) => Vec2
  k: number
  /** Tag every wall with the ground it holds ("H 1.3"): on Design › Ground › Retaining walls. */
  tags?: boolean
  /** Ground a wall's height changes, lit while its height box has focus (survey local frame). */
  changed?: { cells: Vec2[]; cell: number } | null
}

/** The warning's circle (px). */
const FLAG_R = 11

/** Text along a line on screen reads left to right. */
function readable(a: Vec2, b: Vec2): number {
  let ang = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI
  if (ang > 90) ang -= 180
  if (ang < -90) ang += 180
  return ang
}

/**
 * On the plan: "Holds back up to …" beside the selected or new retaining wall, on the side it holds,
 * with a marker at its tallest point; and a quiet amber flag against every wall that needs an engineer
 * (needsEngineer), on its low side.
 * On Design › Ground › Retaining walls every wall carries its height ("H 1.3").
 */
export function RetainingMarks({ plan, walls, origin, ground, show, toScreen: S, k, tags = false, changed = null }: Props) {
  // What each holds back is of the plan the ground belongs to; the marks stand where the walls are now. A wall
  // just drawn has none until the ground is worked out for it.
  const calm = useHeldPlan(plan)
  const profiles = useMemo(
    () =>
      walls
        .filter(w => isRetaining(w) && wallLength(w) > 0.05)
        .flatMap(w => {
          const was = calm === plan ? w : calm.walls.find(x => x.id === w.id)
          return was && wallLength(was) > 0.05 ? [{ wall: w, at: retainingProfile(was, calm, origin, ground) }] : []
        }),
    [walls, plan, calm, origin, ground],
  )
  const changedPath = useMemo(() => {
    if (!changed?.cells.length) return ''
    const c = changed.cell
    const pt = (x: number, y: number) => S(fromSite([x, y], plan.placement, origin)).map(v => v.toFixed(1)).join(' ')
    return changed.cells.map(([x, y]) => `M${pt(x, y)}L${pt(x + c, y)}L${pt(x + c, y + c)}L${pt(x, y + c)}Z`).join('')
  }, [changed, plan.placement, origin, S])
  return (
    <g className="rw-marks">
      {changedPath && <path className="rw-changed" d={changedPath} />}
      {profiles.map(({ wall: w, at: p }) => {
        const d = wallDir(w)
        const hs = p.high === 'right' ? -1 : 1
        const n: Vec2 = [-d[1] * hs, d[0] * hs]
        const at = (s: number, off: number): Vec2 => [w.a[0] + d[0] * s + n[0] * off, w.a[1] + d[1] * s + n[1] * off]
        const len = wallLength(w)
        const t2 = w.thickness / 2
        const ang = readable(S(w.a), S(w.b))
        const tall = needsEngineer(p.maxHeight)
        const labelled = w.id === show
        const tallest = p.samples.reduce((m, x) => (Math.abs(x.left - x.right) > Math.abs(m.left - m.right) ? x : m), p.samples[0])
        const out: ReactNode[] = []
        // The height label sits on the side the wall holds, clear of its length.
        // No longer than the wall on screen (C20): the short form, then nothing, on a short wall.
        const wallPx = len * k
        const fs = 12
        const width = (t: string) => t.length * fs * 0.56 + 22
        const long = `Holds back up to ${p.maxHeight.toFixed(2)} m`
        const short = `${p.maxHeight.toFixed(2)} m held`
        const text = width(long) <= wallPx ? long : width(short) <= Math.max(wallPx, 64) ? short : ''
        const pill = text ? width(text) : 0
        const [lx, ly] = S(at(len / 2, t2 + 34 / k))
        if (labelled) {
          if (text)
            out.push(
              <g key="label" className="rw-label" transform={`translate(${lx} ${ly}) rotate(${ang})`}>
                <rect x={-pill / 2} y={-11} width={pill} height={22} rx={11} />
                <text textAnchor="middle" dominantBaseline="central">
                  {text}
                </text>
              </g>,
            )
          if (p.maxHeight > 0.05) {
            const s = Math.min(Math.max(tallest.s, 0.3), len - 0.3)
            const [mx, my] = S(at(s, t2 + 12 / k))
            const [nx, ny] = S(at(s, t2 + 12 / k + 1))
            const turn = (Math.atan2(ny - my, nx - mx) * 180) / Math.PI + 90
            out.push(
              <g key="tallest" className="rw-tallest" transform={`translate(${mx} ${my}) rotate(${turn})`}>
                <title>Tallest point</title>
                <path d="M0 -8V8M-4 -4 0 -8 4 -4M-4 4 0 8 4 4" />
              </g>,
            )
          }
        }
        if (tags && !labelled) {
          // Short, to sit on every wall at once: the ground held, to 10 mm as its panel, the list and the strip give it.
          const t = `H ${p.maxHeight.toFixed(2)}`
          const tw = t.length * 6.6 + 12
          out.push(
            <g key="tag" className={`rw-htag${tall ? ' tall' : ''}`} transform={`translate(${lx} ${ly}) rotate(${ang})`}>
              <title>{`Holds back up to ${p.maxHeight.toFixed(2)} m`}</title>
              <rect x={-tw / 2} y={-9} width={tw} height={18} rx={9} />
              <text textAnchor="middle" dominantBaseline="central">
                {t}
              </text>
            </g>,
          )
        }
        if (tall) {
          // Against the middle of the wall it's about, on its low side: the height label is on the other. Zoomed
          // out it touches the wall, so it never stands metres off it.
          const gap = Math.min(5, k * 0.08)
          const [fx, fy] = S(at(len / 2, -t2 - (FLAG_R + gap) / k))
          out.push(
            <g key="flag" className="rw-flag" transform={`translate(${fx} ${fy})`}>
              <title>{engineerNote(p.maxHeight)}</title>
              <circle r={FLAG_R} />
              <path d="M0 -6.5 7 5.5H-7Z" />
              <path d="M0 -2V1.8M0 3.4V3.6" />
            </g>,
          )
        }
        return <g key={w.id}>{out}</g>
      })}
    </g>
  )
}

/** The wall whose row in the list is under the pointer, lit up. Drawn over the plan, so moving down the list never redraws the plan. */
export function RetainingHover({ walls, id, toScreen: S }: { walls: Wall[]; id: string | null; toScreen: (p: Vec2) => Vec2 }) {
  const w = id ? walls.find(x => x.id === id && isRetaining(x)) : undefined
  if (!w) return null
  const at = (p: Vec2) => S(p).map(v => v.toFixed(1)).join(' ')
  return (
    <g className="rw-marks">
      <path className="rw-hover" d={`M${at(w.a)}L${at(w.b)}`} />
    </g>
  )
}
