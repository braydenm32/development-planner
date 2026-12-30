import { memo, useMemo, type ReactNode } from 'react'
import { CUT_RGB, FILL_RGB, rgbCss } from '../lib/colors'
import type { Vec2 } from '../lib/geom'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { onNaturalGround, roomFloorType } from '../plan/floorTypes'
import { GLIDE_MARGIN } from '../plan/glide'
import { planarFaces, roomShape } from '../plan/geometry'
import { floorVsGround, formatOffset, groundRange, groundUnder, NEAR_FADE, type GroundOverlay as Overlay, type WorksOverlay as Works } from '../plan/groundOverlay'
import { floorRL, type Plan, type Room } from '../plan/model'

const FILL = rgbCss(FILL_RGB)
const CUT = rgbCss(CUT_RGB)
/**
 * Ground vs this floor (Design's tabs other than Ground and Driveway) is about where the floor sits,
 * not earth moved, so it has a pair of its own (NU-21): violet where the floor is above the
 * ground, ochre where it's below. Orange and blue stay for real cut and fill.
 */
export const FLOOR_ABOVE = '#7a5fb0'
export const FLOOR_BELOW = '#a3861f'

/**
 * How strongly each layer of the tint is painted, so that once they stack the ground is
 * 8% tinted within 0.5 m of the floor and 5% more for each 0.5 m past that. Upper levels
 * get half as much, as their floors are well clear of the ground almost everywhere.
 */
function layerOpacity(k: number, subtle: boolean): number {
  const total = (n: number) => (n < 0 ? 0 : (0.08 + 0.05 * n) * (subtle ? 0.5 : 1))
  return 1 - (1 - total(k)) / (1 - total(k - 1))
}

/** The hatch: how far apart its lines are, and how wide each is, in screen pixels. */
const HATCH_GAP = 12
const HATCH_LINE = 0.6

/** The drawing's box in the tint's own units, with room for the margin it is panned by (src/plan/glide.ts). */
function viewIn([a, b, c, d]: number[], at: Vec2, size: { w: number; h: number }): Vec2[] {
  const det = a * d - b * c || 1
  const [mx, my] = [size.w * HATCH_MARGIN, size.h * HATCH_MARGIN]
  return ([[-mx, -my], [size.w + mx, -my], [size.w + mx, size.h + my], [-mx, size.h + my]] as Vec2[]).map(([x, y]) => {
    const [p, q] = [x - at[0], y - at[1]]
    return [(d * p - c * q) / det, (a * q - b * p) / det]
  })
}
const HATCH_MARGIN = GLIDE_MARGIN + 0.05

/**
 * Hatch lines across a box, as one path: `gap` apart, leaning `deg` from the y axis. They are
 * counted from the units' own zero, so they stay on the same ground while the plan is moved.
 */
export function hatchLines(box: Vec2[], gap: number, deg: number, width: number): string {
  const [s, c] = [Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180)]
  // Along the hatch's own two axes: across the lines, and down them.
  const across = box.map(([x, y]) => x * c + y * s)
  const down = box.map(([x, y]) => y * c - x * s)
  const [from, to] = [Math.min(...down), Math.max(...down)]
  const n = (v: number) => v.toFixed(3)
  let d = ''
  for (let i = Math.floor(Math.min(...across) / gap); i * gap <= Math.max(...across); i++) {
    const u = i * gap + width / 2
    d += `M${n(u * c - from * s)} ${n(u * s + from * c)}L${n(u * c - to * s)} ${n(u * s + to * c)}`
  }
  return d
}

interface OverlayProps {
  overlay: Overlay
  /** Site frame to screen pixels. */
  toScreen: (p: Vec2) => Vec2
  size: { w: number; h: number }
  /** Upper levels get a lighter tint. */
  subtle: boolean
  /** Inside the house or an outdoor area, in the site frame; the label keeps out of them where it can. */
  avoid: (p: Vec2) => boolean
  /**
   * Keep the tint near the house: for each step of NEAR_FADE, everywhere within that step's
   * distance of the house, as screen-space path data to fill even-odd. Null tints the whole block.
   */
  near: string[] | null
  /** Whether a site point is within the tinted area, so the line's label stays on it. */
  within: (p: Vec2) => boolean
  /** Added to the names of the shapes it is cut to, where the page has the tint twice. */
  ids?: string
}

/**
 * The natural ground against the floor being drawn: tinted where the floor is above or below it, with the line where they meet.
 * Drawn again only when what it is handed changes: the plan round it is drawn on every pointer move (lag-06).
 */
export const GroundOverlay = memo(function GroundOverlay({ overlay: o, toScreen, size, subtle, avoid, near, within, ids = '' }: OverlayProps) {
  // Grid units to screen, as one transform, so the paths stay the same while the view moves.
  const at = toScreen([o.x0, o.y0])
  const ex = toScreen([o.x0 + o.cell, o.y0])
  const ey = toScreen([o.x0, o.y0 + o.cell])
  const matrix = [ex[0] - at[0], ex[1] - at[1], ey[0] - at[0], ey[1] - at[1], at[0], at[1]].map(n => n.toFixed(4)).join(' ')
  const label = meetsLabel(o.meets, toScreen, size, avoid, within)
  // Hatched as well as shaded, so this tint (the floor against the ground, over the whole block)
  // never reads as the cut and fill itself, which Design › Ground › Cut and fill shows solid.
  const unit = Math.hypot(ex[0] - at[0], ex[1] - at[1]) || 1
  // The two lean opposite ways, so above and below are told apart without their colours (greyscale, a print, forced colours).
  // Plain lines cut to shape, not an SVG pattern: Safari's engine, which the Mac app runs on, takes
  // about 125 ms to fill the tint with patterns every time anything at all in the plan changes.
  const view = viewIn([ex[0] - at[0], ex[1] - at[1], ey[0] - at[0], ey[1] - at[1]], at, size)
  const hatches = [
    { side: 'above', where: o.above[0], ink: FLOOR_ABOVE, lines: o.above[0] && hatchLines(view, HATCH_GAP / unit, 45, HATCH_LINE / unit) },
    { side: 'below', where: o.below[0], ink: FLOOR_BELOW, lines: o.below[0] && hatchLines(view, HATCH_GAP / unit, -45, HATCH_LINE / unit) },
  ].filter(h => h.where)
  // The tint fades out round the house in a few steps, each the band between two distances and
  // painted a little fainter (NEAR_FADE): plain clipped shapes, which are cheap to draw again.
  // (A blurred mask did this once, and had the whole plan blurred again on every pointer move.)
  const steps = near ? NEAR_FADE.map((f, i) => ({ weight: f.weight, band: (i ? near[i - 1] : '') + near[i] })) : [{ weight: 1, band: null }]
  return (
    <g className="ground-overlay">
      <defs>
        <clipPath id={`ground-clip${ids}`}>
          <path d={o.clip} />
        </clipPath>
        {hatches.map(h => (
          <clipPath key={h.side} id={`ground-is-${h.side}${ids}`}>
            <path d={h.where} clipRule="evenodd" />
          </clipPath>
        ))}
        {steps.map(
          (s, i) =>
            s.band !== null && (
              <clipPath key={i} id={`ground-near-${i}${ids}`}>
                <path d={s.band} clipRule="evenodd" />
              </clipPath>
            ),
        )}
      </defs>
      {steps.map((s, i) => (
        <g key={i} clipPath={s.band !== null ? `url(#ground-near-${i}${ids})` : undefined}>
          <g transform={`matrix(${matrix})`} clipPath={`url(#ground-clip${ids})`}>
            {o.above.map((d, k) => d && <path key={`above-${k}`} d={d} fill={FLOOR_ABOVE} fillOpacity={layerOpacity(k, subtle) * s.weight} fillRule="evenodd" />)}
            {o.below.map((d, k) => d && <path key={`below-${k}`} d={d} fill={FLOOR_BELOW} fillOpacity={layerOpacity(k, subtle) * s.weight} fillRule="evenodd" />)}
            {hatches.map(h => (
              <g key={h.side} clipPath={`url(#ground-is-${h.side}${ids})`}>
                <path className="ground-hatch" d={h.lines} fill="none" stroke={h.ink} strokeWidth={HATCH_LINE / unit} strokeOpacity={(subtle ? 0.18 : 0.32) * s.weight} />
              </g>
            ))}
            <path className="ground-meets-halo" d={o.meetsPath} strokeOpacity={s.weight} />
            <path className="ground-meets" d={o.meetsPath} strokeOpacity={s.weight} />
          </g>
        </g>
      ))}
      {label && (
        <text className="ground-meets-label" x={label.x} y={label.y} transform={`rotate(${label.angle} ${label.x} ${label.y})`} textAnchor="middle">
          Ground meets floor (RL {o.rl.toFixed(2)})
        </text>
      )}
    </g>
  )
})

/** How strongly each layer of the works tint is painted: clearly there from the first 20 mm, a shade more every half metre. */
const worksOpacity = (k: number) => (k === 0 ? 0.22 : 0.12)

/** Darker inks of the two tints, for the small marks drawn on them. */
const CUT_MARK = '#8a4410'
const FILL_MARK = '#2c5a94'

/**
 * The cut and fill itself, on Design › Ground › Cut and fill: the finished ground against the natural
 * ground, solid and only where the earth is moved, with a line round the edge of the works.
 * Cut carries small − marks and fill small + marks (earth taken away, earth added), because the
 * orange and the blue are about as light as each other and merge in greyscale or a print.
 */
export function WorksTint({ overlay: o, toScreen, ids = '' }: { overlay: Works; toScreen: (p: Vec2) => Vec2; ids?: string }) {
  const at = toScreen([o.x0, o.y0])
  const ex = toScreen([o.x0 + o.cell, o.y0])
  const ey = toScreen([o.x0, o.y0 + o.cell])
  const m = [ex[0] - at[0], ex[1] - at[1], ey[0] - at[0], ey[1] - at[1]]
  const matrix = [...m, at[0], at[1]].map(n => n.toFixed(4)).join(' ')
  // The marks are sized in screen pixels and kept upright however the plan is turned.
  const unit = Math.hypot(m[0], m[1]) || 1
  const turn = (Math.atan2(m[1], m[0]) * 180) / Math.PI
  const upright = `rotate(${(m[0] * m[3] - m[1] * m[2] < 0 ? turn : -turn).toFixed(2)})`
  const gap = 16 / unit
  const arm = 2.5 / unit
  const mark = { strokeWidth: 1.2 / unit, strokeOpacity: 0.6, strokeLinecap: 'round' as const }
  return (
    <g className="ground-overlay works-tint">
      <g transform={`matrix(${matrix})`} clipPath={`url(#works-clip${ids})`}>
        <clipPath id={`works-clip${ids}`}>
          <path d={o.clip} />
        </clipPath>
        <defs>
          <pattern id={`works-marks-cut${ids}`} patternUnits="userSpaceOnUse" width={gap} height={gap} patternTransform={upright}>
            <line x1={gap / 2 - arm} y1={gap / 2} x2={gap / 2 + arm} y2={gap / 2} stroke={CUT_MARK} {...mark} />
          </pattern>
          <pattern id={`works-marks-fill${ids}`} patternUnits="userSpaceOnUse" width={gap} height={gap} patternTransform={upright}>
            <line x1={gap / 2 - arm} y1={gap / 2} x2={gap / 2 + arm} y2={gap / 2} stroke={FILL_MARK} {...mark} />
            <line x1={gap / 2} y1={gap / 2 - arm} x2={gap / 2} y2={gap / 2 + arm} stroke={FILL_MARK} {...mark} />
          </pattern>
        </defs>
        {o.fill.map((d, k) => d && <path key={`fill-${k}`} d={d} fill={FILL} fillOpacity={worksOpacity(k)} fillRule="evenodd" />)}
        {o.cut.map((d, k) => d && <path key={`cut-${k}`} d={d} fill={CUT} fillOpacity={worksOpacity(k)} fillRule="evenodd" />)}
        {o.fill[0] && <path className="works-marks" d={o.fill[0]} fill={`url(#works-marks-fill${ids})`} fillRule="evenodd" />}
        {o.cut[0] && <path className="works-marks" d={o.cut[0]} fill={`url(#works-marks-cut${ids})`} fillRule="evenodd" />}
        <path className="works-edge" d={o.edge} />
      </g>
    </g>
  )
}

/** Half the length of the line's label, in pixels. */
const LABEL_HALF = 88

/**
 * Where to write the label on the line: the point nearest the middle of the view with room
 * for the label along the line, clear of the panels round the edge of the plan, and outside
 * the house if it can be.
 */
function meetsLabel(
  meets: Vec2[][],
  toScreen: (p: Vec2) => Vec2,
  size: { w: number; h: number },
  avoid: (p: Vec2) => boolean,
  within: (p: Vec2) => boolean,
) {
  type Spot = { x: number; y: number; angle: number; d: number }
  // Keep off the level chip, the ground key and the status bar.
  const clear = ([x, y]: Vec2) => x > 16 && x < size.w - 16 && y > 100 && y < size.h - 140 && !(x > size.w - 330 && y < 400)
  let best: Spot | null = null
  let fallback: Spot | null = null
  for (const line of meets) {
    const s = line.map(toScreen)
    for (let i = 1; i + 1 < s.length; i++) {
      const [x, y] = s[i]
      const d = Math.hypot(x - size.w / 2, y - size.h / 2)
      if ((best && d >= best.d) || !clear(s[i])) continue
      // The ends of the label, along the line.
      let a = i
      let b = i
      while (a > 0 && Math.hypot(s[a][0] - x, s[a][1] - y) < LABEL_HALF) a--
      while (b < s.length - 1 && Math.hypot(s[b][0] - x, s[b][1] - y) < LABEL_HALF) b++
      if (Math.hypot(s[a][0] - x, s[a][1] - y) < LABEL_HALF || Math.hypot(s[b][0] - x, s[b][1] - y) < LABEL_HALF || !clear(s[a]) || !clear(s[b])) continue
      // Only where the line is showing.
      if (!within(line[i])) continue
      let angle = (Math.atan2(s[b][1] - s[a][1], s[b][0] - s[a][0]) * 180) / Math.PI
      if (angle > 90) angle -= 180
      if (angle < -90) angle += 180
      // Just above the line, square to it.
      const t = ((angle - 90) * Math.PI) / 180
      const spot = { x: x + Math.cos(t) * 8, y: y + Math.sin(t) * 8, angle, d }
      if (!avoid(line[a]) && !avoid(line[i]) && !avoid(line[b])) best = spot
      else if (!fallback || d < fallback.d) fallback = spot
    }
  }
  return best ?? fallback
}

/** Where to put a corner's label: out from the corner, away from the lines meeting there, or past the end of an open line. */
function spot(s: Vec2[], i: number, closed: boolean, atPointer: boolean, dist: number): Vec2 {
  const n = s.length
  const unit = (q: Vec2): Vec2 | null => {
    const dx = q[0] - s[i][0]
    const dy = q[1] - s[i][1]
    const l = Math.hypot(dx, dy)
    return l > 1 ? [dx / l, dy / l] : null
  }
  const prev = i > 0 || closed ? unit(s[(i - 1 + n) % n]) : null
  const next = i < n - 1 || closed ? unit(s[(i + 1) % n]) : null
  let dir: Vec2 = [0, 1]
  let reach = dist
  if (prev && next) {
    const b: Vec2 = [-(prev[0] + next[0]), -(prev[1] + next[1])]
    const l = Math.hypot(b[0], b[1])
    // Square to a straight run, on the lower side.
    dir = l > 0.3 ? [b[0] / l, b[1] / l] : next[0] >= 0 ? [-next[1], next[0]] : [next[1], -next[0]]
  } else if (prev && atPointer) {
    // The end being drawn: below and to the left of the pointer, clear of the length tag above and to the right.
    dir = prev[0] < -0.5 && prev[1] > 0.5 ? [Math.SQRT1_2, Math.SQRT1_2] : [-Math.SQRT1_2, Math.SQRT1_2]
    reach = dist * 1.2
  } else if (prev || next) {
    const u = (prev ?? next)!
    dir = [-u[0], -u[1]]
    reach = dist * 1.6
  }
  return [s[i][0] + dir[0] * reach, s[i][1] + dir[1] * reach]
}

interface CornerProps {
  pts: Vec2[]
  /** How far the floor is above the natural ground at each point; null off the block. */
  offsets: (number | null)[]
  closed: boolean
  /** The last point follows the pointer. */
  atPointer: boolean
  /** Plan to screen pixels. */
  toScreen: (p: Vec2) => Vec2
}

/** How far the floor is above (+) or below (−) the natural ground at each corner being drawn or dragged, in metres. */
export function CornerOffsets({ pts, offsets, closed, atPointer, toScreen }: CornerProps) {
  const s = pts.map(toScreen)
  return (
    <g className="corner-offsets">
      {pts.map((p, i) => {
        const d = offsets[i]
        // Once for each corner, even where a closing side comes back to the start.
        if (d === null || pts.findIndex(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-3) < i) return null
        const [x, y] = spot(s, i, closed, atPointer && i === pts.length - 1, 15)
        return (
          <text key={i} className={`corner-offset ${d >= 0 ? 'above' : 'below'}`} x={x} y={y} textAnchor="middle" dominantBaseline="middle">
            {formatOffset(d)}
          </text>
        )
      })}
    </g>
  )
}

/**
 * Turns the ground tint on and off, with a key to its colours. `works`: the tint is the cut and
 * fill itself (every Earthworks tab), not the floor against the ground. With no `floor` (Site,
 * where there's no floor to draw on) only the other keys show.
 */
export function GroundKey({
  on,
  onChange,
  lowest,
  works = false,
  children,
  floor = true,
}: {
  on: boolean
  onChange: (on: boolean) => void
  lowest: boolean
  works?: boolean
  children?: ReactNode
  floor?: boolean
}) {
  return (
    <div className="ground-key">
      {floor && (
        <label className="check">
          <input type="checkbox" checked={on} onChange={e => onChange(e.target.checked)} />
          {/* Which ground the tint is of: the two swap by tab, so each says so (GROUND-14). */}
          {works ? 'Cut and fill, after the works' : 'Ground vs this floor, before the works'}
        </label>
      )}
      {on && floor && works && (
        <ul>
          <li>
            <i className="solid marks cut" style={{ backgroundColor: CUT }} /> Ground cut down (− marks)
          </li>
          <li>
            <i className="solid marks fill" style={{ backgroundColor: FILL }} /> Ground filled up (+ marks)
          </li>
          <li>
            <i className="works" /> Edge of the works
          </li>
          <li className="small">A shade darker every 0.5 m</li>
        </ul>
      )}
      {on && floor && !works && (
        <ul>
          <li>
            <i className="hatch" style={{ backgroundColor: FLOOR_ABOVE }} /> Floor above ground{lowest ? ' (fill or piers)' : ''}
          </li>
          <li>
            <i className="hatch back" style={{ backgroundColor: FLOOR_BELOW }} /> Floor below ground (would be cut)
          </li>
          <li>
            <i className="meets" /> Ground meets floor
          </li>
          <li className="small">A shade darker every 0.5 m</li>
        </ul>
      )}
      {children}
    </div>
  )
}

/** The natural ground under the pointer against this floor, for the plan's status bar; the ground alone with no floor (Site). */
export function GroundReadout({ ground, floor, lowest }: { ground: number; floor: number | null; lowest: boolean }) {
  return (
    <span className="ground-readout">
      <b>Ground RL {ground.toFixed(2)}</b>
      {floor !== null && (
        <>
          {' '}
          · FFL RL {floor.toFixed(2)} · {floorVsGround(ground, floor, lowest)}
        </>
      )}
    </span>
  )
}

/** One quiet line for the selected room: the natural ground under it, and the cut and fill to its floor. */
export function RoomGround({ plan, room, survey, terrain }: { plan: Plan; room: Room; survey: Survey; terrain: Terrain }) {
  const range = useMemo(() => {
    const shape = roomShape(room, planarFaces(plan.walls.filter(w => w.level === room.level)))
    return shape ? groundRange(shape.inner, plan.placement, survey.origin, terrain.grid) : null
  }, [plan.walls, plan.placement, room, survey, terrain])
  if (!range) return null
  const kind = roomFloorType(plan, room) === 'framed' ? 'upper' : onNaturalGround(plan, room) ? 'piers' : 'slab'
  return <p className="muted small">{groundUnder(range, floorRL(plan, room.level), kind)}</p>
}
