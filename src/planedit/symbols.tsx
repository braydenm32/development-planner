// How each thing is drawn on the plan: lengths and their words, doors and windows, furniture, stairs.
// Plain functions of the view, used by the plan's own drawing and by the sheet that follows the pointer.

import { signedArea, type Vec2 } from '../lib/geom'
import { furnitureSymbol, furnitureToPlan, wallClearances } from '../plan/furniture'
import { garageDoorSymbol } from '../plan/garageDoor'
import { pointOnWall, wallDir, type Furniture, type Opening, type Stair, type Wall } from '../plan/model'
import { styleSymbol } from '../plan/openingStyles'
import { stairLayout } from '../plan/stairs'
import type { Mark, Shape, Words } from '../plancanvas/picture'
import { PictureSvg } from '../plancanvas/PictureSvg'
import type { PlanScene } from './usePlanScene'
import type { PlanState } from './usePlanState'
import type { PlanScreen } from './useViewport'
import { mm } from '../shell/format'

/** How far off the step you start on a stair's UP or DN sits (m). */
export const STAIR_MARK_OFF = 0.22

export type PlanSymbols = ReturnType<typeof planSymbols>

export function planSymbols(now: PlanState, scene: PlanScene, screen: PlanScreen) {
  const { isSel } = now
  const { underlay, wallOutlines } = scene
  const { S, k, path, size } = screen
  const dimMark = (a: Vec2, b: Vec2, offset: number, text: string, key: string, cls = 'dim', minPx = 36): Words | null => {
    const d: Vec2 = [b[0] - a[0], b[1] - a[1]]
    const len = Math.hypot(d[0], d[1])
    if (len * k < minPx) return null
    const n: Vec2 = [-d[1] / len, d[0] / len]
    const m: Vec2 = [(a[0] + b[0]) / 2 + n[0] * offset, (a[1] + b[1]) / 2 + n[1] * offset]
    const [x, y] = S(m)
    const sa = S(a)
    const sb = S(b)
    let ang = (Math.atan2(sb[1] - sa[1], sb[0] - sa[0]) * 180) / Math.PI
    if (ang > 90) ang -= 180
    if (ang < -90) ang += 180
    return { t: 'text', key, felt: true, cls, x, y, transform: `rotate(${ang} ${x} ${y})`, anchor: 'middle', baseline: 'middle', text }
  }
  const dimLabel = (...of: Parameters<typeof dimMark>) => {
    const m = dimMark(...of)
    return (
      m && (
        <text key={m.key} className={m.cls} x={m.x} y={m.y} transform={m.transform} textAnchor={m.anchor} dominantBaseline={m.baseline}>
          {m.text}
        </text>
      )
    )
  }

  const liveDimOf = (a: Vec2, b: Vec2, offset: number, key: string): Parameters<typeof dimMark> => [a, b, offset, mm(Math.hypot(b[0] - a[0], b[1] - a[1])), key, 'live-dim', 26]
  /** A length written along a line, on a halo so it reads over anything: as a mark, and drawn. */
  const liveDimMark = (...of: Parameters<typeof liveDimOf>) => dimMark(...liveDimOf(...of))
  const liveDim = (...of: Parameters<typeof liveDimOf>) => dimLabel(...liveDimOf(...of))

  /**
   * Side lengths of a closed outline, written just outside it; further out where one of `clear`
   * (a selected roof's end markers, `r` px round) sits there, so the length is never under it (overlap-12).
   */
  const outlineDims = (pts: Vec2[], key: string, clear: { at: Vec2; r: number }[] = []) => {
    const side = signedArea(pts) >= 0 ? -1 : 1
    return pts.map((p, i) => {
      const q = pts[(i + 1) % pts.length]
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1
      const along: Vec2 = [(q[0] - p[0]) / len, (q[1] - p[1]) / len]
      const outward: Vec2 = [-along[1] * side, along[0] * side]
      let out = 11 / k
      for (const c of clear) {
        const d: Vec2 = [c.at[0] - (p[0] + q[0]) / 2, c.at[1] - (p[1] + q[1]) / 2]
        const off = d[0] * outward[0] + d[1] * outward[1]
        // The length is some 40 px long and 12 high: a marker within its reach sends it past the marker.
        if (Math.abs(d[0] * along[0] + d[1] * along[1]) * k < c.r + 24 && Math.abs(off) * k < c.r + 26) out = Math.max(out, off + (c.r + 9) / k)
      }
      return liveDim(p, q, side * out, `${key}-${i}`)
    })
  }

  /** A dark label beside the pointer, one line per entry. */
  const tag = (at: Vec2, lines: string[]) => {
    const [x, y] = S(at)
    const w = Math.max(...lines.map(l => l.length)) * 6.3 + 12
    const h = 6 + lines.length * 14
    // Beside the pointer, flipped to the other side near the edge of the view.
    const tx = x + 14 + w > size.w ? x - 14 - w + 4 : x + 14
    const ty = y - 14 - 14 < 0 ? y + 28 : y - 14
    return (
      <g className="tag" transform={`translate(${tx} ${ty})`}>
        <rect x={-4} y={-14} width={w} height={h} rx={4} />
        {lines.map((l, i) => (
          <text key={i} x={2} y={i * 14}>
            {l}
          </text>
        ))}
      </g>
    )
  }

  const openingMark = (o: Opening, w: Wall, ghost = false): Mark => {
    const d = wallDir(w)
    const n: Vec2 = [-d[1], d[0]]
    const c = pointOnWall(w, o.offset)
    const hw = o.width / 2
    const ht = w.thickness / 2 + 0.005
    const p0: Vec2 = [c[0] - d[0] * hw, c[1] - d[1] * hw]
    const p1: Vec2 = [c[0] + d[0] * hw, c[1] + d[1] * hw]
    const at = (p: Vec2, s: number): Vec2 => [p[0] + n[0] * s, p[1] + n[1] * s]
    const gap = [at(p0, -ht), at(p1, -ht), at(p1, ht), at(p0, ht)]
    const selected = isSel('opening', o.id)
    const cls = `opening${selected ? ' selected' : ''}${ghost ? ' ghost' : ''}`
    const parts: Shape[] = [{ t: 'path', cls: 'opening-gap', d: path(gap) }]
    // A sliding, double or bifold door, or a window of a named kind, has its own symbol (src/plan/openingStyles.ts).
    const styled = styleSymbol(o, p0, p1, n, ht)
    if (styled) {
      parts.push(
        { t: 'path', cls: `${cls} kind-${o.kind}`, d: styled.lines.map(l => path(l, false)).join('') },
        { t: 'path', cls: `${cls} swing`, d: styled.light.map(l => path(l, false)).join('') },
      )
    } else if (o.kind === 'window') {
      parts.push(
        { t: 'path', cls, d: `${path([at(p0, -ht / 3), at(p1, -ht / 3)], false)}${path([at(p0, ht / 3), at(p1, ht / 3)], false)}` },
        { t: 'path', cls, d: `${path([at(p0, -ht), at(p0, ht)], false)}${path([at(p1, -ht), at(p1, ht)], false)}` },
      )
    } else if (o.kind === 'door') {
      const hinge = o.flipHinge ? p1 : p0
      const other = o.flipHinge ? p0 : p1
      const side = o.flipSwing ? -1 : 1
      const hingeFace = at(hinge, side * ht)
      const leafEnd: Vec2 = [hingeFace[0] + n[0] * side * o.width, hingeFace[1] + n[1] * side * o.width]
      const closed = at(other, side * ht)
      const arc: Vec2[] = []
      const a0 = Math.atan2(leafEnd[1] - hingeFace[1], leafEnd[0] - hingeFace[0])
      let a1 = Math.atan2(closed[1] - hingeFace[1], closed[0] - hingeFace[0])
      while (a1 - a0 > Math.PI) a1 -= 2 * Math.PI
      while (a0 - a1 > Math.PI) a1 += 2 * Math.PI
      for (let i = 0; i <= 16; i++) {
        const t = a0 + ((a1 - a0) * i) / 16
        arc.push([hingeFace[0] + Math.cos(t) * o.width, hingeFace[1] + Math.sin(t) * o.width])
      }
      parts.push(
        { t: 'path', cls, d: path([hingeFace, leafEnd], false) },
        { t: 'path', cls: `${cls} swing`, d: path(arc, false) },
      )
    } else if (o.kind === 'garage') {
      const g = garageDoorSymbol(p0, p1, n, ht)
      parts.push(
        { t: 'path', cls, d: g.jambs.map(l => path(l, false)).join('') },
        { t: 'path', cls: `${cls} garage-panel`, d: path(g.panel, false) },
      )
    } else {
      parts.push({ t: 'path', cls: `${cls} head`, d: `${path([at(p0, -ht), at(p1, -ht)], false)}${path([at(p0, ht), at(p1, ht)], false)}` })
    }
    // All of it is over what lies under it for the pointer as well, a door's swing out past its wall too.
    return { t: 'group', key: o.id, marks: parts.map(p => ({ ...p, felt: true })) }
  }
  /** Drawn where it is asked for, on the top sheet: one a click would add. */
  const openingSymbol = (o: Opening, w: Wall, ghost = false) => <PictureSvg marks={[openingMark(o, w, ghost)]} />

  /** A piece of furniture as an architectural symbol: white parts with thin outlines, and its note (REF, DW). */
  const furnitureMark = (f: Furniture, cls = ''): Mark => {
    const { parts, code } = furnitureSymbol(f)
    const [x, y] = S(f.at)
    const o = S(furnitureToPlan(f, [1, 0]))
    let ang = (Math.atan2(o[1] - y, o[0] - x) * 180) / Math.PI
    if (ang > 90) ang -= 180
    if (ang < -90) ang += 180
    return {
      t: 'group',
      key: f.id,
      cls: `furniture${cls}`,
      marks: [
        { t: 'path', felt: true, cls: 'furniture-fill', d: parts.filter(p => p.closed).map(p => path(p.pts)).join('') },
        { t: 'path', felt: true, cls: 'furniture-lines', d: parts.filter(p => !p.closed && !p.dashed).map(p => path(p.pts, false)).join('') },
        // What's overhead (wall cupboards, a roof over), dashed as a plan shows it.
        parts.some(p => p.dashed) && { t: 'path', felt: true, cls: 'furniture-lines over', d: parts.filter(p => p.dashed).map(p => path(p.pts, false)).join('') },
        code && Math.min(f.width, f.depth) * k > 24 && { t: 'text', cls: 'furniture-code', x, y, transform: `rotate(${ang} ${x} ${y})`, anchor: 'middle', baseline: 'middle', text: code },
      ],
    }
  }
  /** Drawn on the top sheet: the piece being placed. */
  const furnitureShape = (f: Furniture, cls = '') => <PictureSvg marks={[furnitureMark(f, cls)]} />

  // A side of the block, lit while the street question is up: the one picked, or the one under the pointer.
  const streetLine = (i: number, picked: boolean): Mark => {
    const a = S(underlay.boundary[i])
    const b = S(underlay.boundary[(i + 1) % underlay.boundary.length])
    return { t: 'line', cls: `street-edge${picked ? ' picked' : ''}`, x1: a[0], y1: a[1], x2: b[0], y2: b[1] }
  }
  /** How far a piece (the one being placed, or the selected one) is from the walls around it. */
  const gapMarks = (of: Furniture | undefined) =>
    (of ? wallClearances(of, wallOutlines).filter(c => c.dist > 0.005) : []).map(c => (
      <g key={`gap-${c.side}`} className="clearance">
        <path d={path([c.from, c.to], false)} />
        {dimLabel(c.from, c.to, 0, mm(c.dist), `gap-label-${c.side}`, 'clearance-label', 18)}
      </g>
    ))

  /**
   * A stair on the plan. On its own level it reads UP from its bottom step; on the floor it
   * arrives at (`arriving`) it's the hole it comes up into, reading DN from its top; `ghost` is
   * the level below's stair, faint, for lining up.
   */
  const stairMark = (st: Stair, ghost = false, isPreview = false, arriving = false): Mark => {
    const L = stairLayout(st)
    const sel = !arriving && isSel('stair', st.id)
    const cls = `stair${sel ? ' selected' : ''}${ghost ? ' ghost' : ''}${isPreview ? ' preview' : ''}${arriving ? ' arriving' : ''}`
    // The arrow points the way you walk: up to the top, or down from it to the bottom step.
    const walk = arriving ? [...L.walk].reverse() : L.walk
    const end = walk[walk.length - 1]
    const before = walk[walk.length - 2]
    const ux = (end[0] - before[0]) / (Math.hypot(end[0] - before[0], end[1] - before[1]) || 1)
    const uy = (end[1] - before[1]) / (Math.hypot(end[0] - before[0], end[1] - before[1]) || 1)
    const h = Math.min(0.3, st.width * 0.3)
    const a1: Vec2 = [end[0] - ux * h - uy * h * 0.6, end[1] - uy * h + ux * h * 0.6]
    const a2: Vec2 = [end[0] - ux * h + uy * h * 0.6, end[1] - uy * h - ux * h * 0.6]
    // The stair being placed reads UP just off its bottom step; one on the plan has its words
    // drawn over the walls (stairWords, below).
    const start = walk[0]
    const sx = walk[1][0] - start[0]
    const sy = walk[1][1] - start[1]
    const sl = Math.hypot(sx, sy) || 1
    const [lx, ly] = S([start[0] - (sx / sl) * STAIR_MARK_OFF, start[1] - (sy / sl) * STAIR_MARK_OFF])
    return {
      t: 'group',
      key: `${st.id}${ghost ? '-ghost' : ''}${arriving ? '-arriving' : ''}`,
      cls,
      marks: [
        // It covers what is under it from the pointer too, as a hole in the floor does.
        { t: 'path', felt: !ghost, cls: 'stair-body', d: path(L.outline) },
        !ghost && { t: 'path', cls: 'stair-treads', d: L.treadLines.map(l => path(l, false)).join('') },
        !ghost && { t: 'path', cls: 'stair-walk', d: path(walk, false) + path([a1, end, a2], false) },
        isPreview && st.width * k > 14 && { t: 'text', cls: 'stair-label', x: lx, y: ly, anchor: 'middle', baseline: 'middle', text: 'UP' },
      ],
    }
  }
  /** Drawn on the top sheet: the one being placed. */
  const stairPreview = (st: Stair) => <PictureSvg marks={[stairMark(st, false, true)]} />
  return { dimLabel, liveDim, liveDimMark, outlineDims, tag, openingMark, openingSymbol, furnitureMark, furnitureShape, streetLine, gapMarks, stairMark, stairPreview }
}
