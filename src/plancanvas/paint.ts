// The marks of a layer (picture.ts) on a canvas, to look as the browser draws the same marks as SVG.
// Where a canvas's own habits differ from SVG's (where a line's corners are cut off, where the middle
// of a word is, what a see-through group with overlapping parts looks like), SVG's are kept.

import type { Ink, Inks, Kind } from './ink'
import { hatchKind, kindOf } from './ink'
import { banded, joined, matrixOf, STILL, undo, type Clip, type Faded, type Hatch, type Mark, type Marks, type Matrix, type Seen, type Shape, type Words } from './picture'

export interface Easel {
  ctx: CanvasRenderingContext2D
  /** Screen pixels to the canvas's own: how sharp it is, and where the sheet's zero sits on it. */
  base: Matrix
  /** What the canvas shows, in the sheet's screen pixels. */
  view: { x: number; y: number; w: number; h: number }
  inks: Inks
  /** A picture by its address, once it's in; null until then. */
  photo: (href: string) => CanvasImageSource | null
  /** A clear canvas of the same size, for what is drawn aside and laid on once. `n`: how many are in use already. */
  aside: (n: number) => CanvasRenderingContext2D
  /** Hatches a stylesheet names that the layer doesn't have itself. */
  hatches?: readonly Hatch[]
  /** Marks left out: labels hidden for want of room. */
  without?: ReadonlySet<Mark>
}

interface At {
  ctx: CanvasRenderingContext2D
  /** From the mark's own units to screen pixels. */
  m: Matrix
  group: Kind | null
  /** How see-through what it is in is. */
  alpha: number
  asides: number
}

/** Paths a mark was made into, kept while the mark is: a layer that hasn't changed isn't read through again. */
const paths = new WeakMap<object, Path2D>()

function pathOf(s: Shape | Clip): Path2D {
  let p = paths.get(s)
  if (p) return p
  if (s.t === 'path' || s.t === 'clip') p = new Path2D(s.d)
  else {
    p = new Path2D()
    if (s.t === 'line') {
      p.moveTo(s.x1, s.y1)
      p.lineTo(s.x2, s.y2)
    } else if (s.t === 'circle') {
      p.arc(s.cx, s.cy, Math.max(0, s.r), 0, 2 * Math.PI)
      p.closePath()
    } else if (s.rx) p.roundRect(s.x ?? 0, s.y ?? 0, s.w, s.h, Math.min(s.rx, s.w / 2, s.h / 2))
    else p.rect(s.x ?? 0, s.y ?? 0, s.w, s.h)
  }
  paths.set(s, p)
  return p
}

/** Draw a layer. */
export function paintPicture(easel: Easel, marks: Marks): void {
  easel.inks.meet(marks)
  const { ctx, base, inks } = easel
  const defs = new Map<string, Clip | Hatch>(easel.hatches?.map(h => [h.id, h]))
  /** The colours of hatches that take theirs from the stylesheets. */
  const inkOf = new Map<Hatch, string | null>()
  const find = (list: Marks, group: Kind | null) => {
    for (const m of list) {
      if (!m) continue
      if (m.t === 'group') find(m.marks, kindOf(m, group))
      if (m.t === 'faded') find([...m.tint, ...m.lines], group)
      if (m.t !== 'defs') continue
      for (const d of m.items) {
        defs.set(d.id, d)
        if (d.t === 'hatch' && d.cls) inkOf.set(d, inks.of(hatchKind(d, group)).stroke)
      }
    }
  }
  find(marks, null)

  /** Put the canvas in a mark's own units. */
  const place = (c: CanvasRenderingContext2D, m: Matrix) => c.setTransform(...(joined(base, m) as [number, number, number, number, number, number]))

  const list = (items: Marks, at: At) => {
    for (const m of items) {
      if (!m || m.t === 'defs') continue
      if (m.t === 'faded') faded(m, at)
      else one(m, at)
    }
  }

  /** The tint whole, aside, then thinned in each band and laid on: next to nothing beside drawing it once for each. */
  const faded = (m: Faded, at: At) => {
    const c = easel.aside(at.asides)
    c.save()
    place(c, at.m)
    c.clip(pathOf(m.within), m.within.rule)
    list([{ t: 'group', transform: m.transform, clip: m.clip, marks: m.tint }], { ...at, ctx: c, alpha: 1, asides: at.asides + 1 })
    place(c, at.m)
    c.globalCompositeOperation = 'destination-out'
    c.fillStyle = '#000'
    for (const b of m.bands) {
      c.globalAlpha = 1 - (b.laid ?? b.weight)
      if (b.weight < 1) c.fill(pathOf(b), b.rule)
    }
    c.restore()
    layOn(at, c, at.alpha)
    list(linesOf(m), at)
  }

  /** Lay what was drawn aside on the sheet. */
  const layOn = (at: At, c: CanvasRenderingContext2D, alpha: number) => {
    at.ctx.save()
    at.ctx.setTransform(1, 0, 0, 1, 0, 0)
    at.ctx.globalAlpha = alpha
    at.ctx.drawImage(c.canvas, 0, 0)
    at.ctx.restore()
  }

  const one = (m: Seen, was: At) => {
    if (easel.without?.has(m)) return
    const kind = kindOf(m, was.group)
    const ink = inks.of(kind)
    if (ink.hidden || ink.opacity <= 0) return
    let at: At = m.transform ? { ...was, m: joined(was.m, matrixOf(m.transform)) } : was
    // Parts that lie over one another are drawn whole aside, then laid on once, see-through.
    const aside = ink.opacity < 1 && (m.t === 'group' ? !lone(m.marks) : m.t !== 'picture' && paints(ink) > 1)
    if (ink.opacity < 1 && !aside) at = { ...at, alpha: at.alpha * ink.opacity }
    if (aside) {
      const c = easel.aside(at.asides)
      draw(m, { ...at, ctx: c, alpha: 1, asides: at.asides + 1 }, kind, ink)
      layOn(at, c, at.alpha * ink.opacity)
    } else draw(m, at, kind, ink)
  }

  const draw = (m: Seen, at: At, kind: Kind, ink: Ink) => {
    const c = at.ctx
    if (m.t === 'group') {
      const clip = m.clip ? defs.get(m.clip) : undefined
      if (clip?.t !== 'clip') return list(m.marks, { ...at, group: kind })
      c.save()
      place(c, at.m)
      c.clip(pathOf(clip), clip.rule ?? 'nonzero')
      list(m.marks, { ...at, group: kind })
      c.restore()
      return
    }
    place(c, at.m)
    if (m.t === 'picture') {
      const img = easel.photo(m.href)
      if (!img) return
      c.globalAlpha = at.alpha
      c.imageSmoothingEnabled = true
      c.imageSmoothingQuality = 'high'
      c.drawImage(img, m.x ?? 0, m.y ?? 0, m.w, m.h)
      return
    }
    if (m.t === 'text') return words(m, at, ink)
    const p = pathOf(m)
    const fill = () => {
      if (!ink.fill || m.t === 'line') return
      const hatch = hatchOf(ink.fill)
      if (hatch !== undefined) {
        if (hatch) hatched(p, ink, hatch, at)
        return
      }
      c.globalAlpha = at.alpha * ink.fillOpacity
      c.fillStyle = ink.fill
      c.fill(p, ink.rule)
    }
    const stroke = () => {
      if (!setLine(c, ink, at)) return
      if (!ink.keepsWidth || at.m === STILL) return c.stroke(p)
      // The line is worked out on the screen, not in the group's units.
      const onScreen = new Path2D()
      onScreen.addPath(p, { a: at.m[0], b: at.m[1], c: at.m[2], d: at.m[3], e: at.m[4], f: at.m[5] })
      place(c, STILL)
      c.stroke(onScreen)
      place(c, at.m)
    }
    if (ink.strokeFirst) stroke()
    fill()
    if (!ink.strokeFirst) stroke()
  }

  /** A hatch a fill names; undefined for a plain colour, null for a name nothing here has (SVG draws none either). */
  const hatchOf = (fill: string): Hatch | null | undefined => {
    if (!fill.startsWith('url(')) return undefined
    const d = defs.get(fill.slice(5, -1))
    return d?.t === 'hatch' ? d : null
  }

  const setLine = (c: CanvasRenderingContext2D, ink: Ink, at: At): boolean => {
    if (!ink.stroke || ink.width <= 0 || ink.stroke.startsWith('url(')) return false
    c.globalAlpha = at.alpha * ink.strokeOpacity
    c.strokeStyle = ink.stroke
    c.lineWidth = ink.width
    c.lineCap = ink.cap
    c.lineJoin = ink.join
    c.miterLimit = ink.miter
    c.setLineDash(ink.dash)
    c.lineDashOffset = ink.dashFrom
    return true
  }

  const words = (m: Words, at: At, ink: Ink) => {
    const c = at.ctx
    c.font = ink.font
    if ('letterSpacing' in c) c.letterSpacing = ink.spacing
    c.textAlign = ink.anchor === 'middle' ? 'center' : ink.anchor === 'end' ? 'right' : 'left'
    c.textBaseline = 'alphabetic'
    // SVG's middle is half the height of an x above the line the words sit on, its central half way
    // between the top and the foot of the type: neither is the canvas's own middle.
    let drop = 0
    if (ink.baseline === 'middle') {
      // (Measured large: at its own size the browser gives it in whole pixels.)
      c.font = ink.font.replace(`${ink.fontSize}px`, `${BIG}px`)
      drop = (c.measureText('x').actualBoundingBoxAscent * ink.fontSize) / BIG / 2
      c.font = ink.font
    }
    if (ink.baseline === 'central') {
      const t = c.measureText('x')
      drop = (t.fontBoundingBoxAscent - t.fontBoundingBoxDescent) / 2
    }
    const dy = typeof m.dy === 'string' ? Number.parseFloat(m.dy) * (m.dy.endsWith('em') ? ink.fontSize : 1) : (m.dy ?? 0)
    const lines = asWritten(typeof m.text === 'string' ? [m.text] : m.text).map(LETTERS[ink.letters] ?? same)
    const put = (how: 'fillText' | 'strokeText') => lines.forEach((s, i) => c[how](s, m.x, m.y + dy + drop + i * (m.leading ?? 0)))
    const fill = () => {
      if (!ink.fill) return
      c.globalAlpha = at.alpha * ink.fillOpacity
      c.fillStyle = ink.fill
      put('fillText')
    }
    const stroke = () => void (setLine(c, ink, at) && put('strokeText'))
    if (ink.strokeFirst) stroke()
    fill()
    if (!ink.strokeFirst) stroke()
  }

  /** Fill a shape with a hatch: its lines across all that shows, cut to the shape. */
  const hatched = (p: Path2D, ink: Ink, h: Hatch, at: At) => {
    const c = at.ctx
    const m = joined(at.m, matrixOf(h.transform))
    const box = seen(m, easel.view)
    if (!box) return
    c.save()
    c.globalAlpha = at.alpha * ink.fillOpacity
    if (h.ground) {
      c.fillStyle = h.ground
      c.fill(p, ink.rule)
    }
    c.clip(p, ink.rule)
    place(c, m)
    c.globalAlpha *= h.opacity ?? 1
    c.strokeStyle = inkOf.get(h) ?? h.ink ?? 'transparent'
    const plain = !h.mark || h.mark === 'lines'
    c.lineWidth = plain ? h.width / 2 : h.width
    c.lineCap = plain || h.mark === 'squares' ? 'butt' : 'round'
    c.setLineDash([])
    // One way, then the other: a + is darker where its two lines cross, as SVG has it.
    for (const lines of hatchPaths(h, box, m)) c.stroke(lines)
    c.restore()
  }

  ctx.save()
  list(marks, { ctx, m: STILL, group: null, alpha: 1, asides: 0 })
  ctx.restore()
}

const BIG = 200

/** The lines of a faded mark as groups, kept while it is, so their paths are too. */
const banding = new WeakMap<Faded, Marks>()
function linesOf(f: Faded): Marks {
  let l = banding.get(f)
  if (!l) banding.set(f, (l = banded(f, f.lines)))
  return l
}

/** Words as SVG sets them: a run of spaces is one, and none at either end. */
const asWritten = (lines: string[]): string[] => lines.map((s, i) => {
  const one = s.replace(/\s+/g, ' ')
  return i === 0 && i === lines.length - 1 ? one.trim() : i === 0 ? one.trimStart() : i === lines.length - 1 ? one.trimEnd() : one
})

/** What the stylesheets may have done with the letters (text-transform). */
const LETTERS: Record<string, (s: string) => string> = { uppercase: s => s.toUpperCase(), lowercase: s => s.toLowerCase() }
const same = (s: string) => s

/** Fill and line: how many of them a mark has. */
const paints = (ink: Ink) => Number(!!ink.fill) + Number(!!ink.stroke && ink.width > 0)

/** Whether a group holds only one thing, with nothing for it to lie over. */
const lone = (marks: Marks): boolean => {
  const drawn = marks.filter(m => m && m.t !== 'defs')
  return drawn.length === 0 || (drawn.length === 1 && (drawn[0] as Mark).t === 'picture')
}

/** What shows of the sheet, in the units of `m`: [left, top, right, bottom]. */
function seen(m: Matrix, v: Easel['view']): [number, number, number, number] | null {
  const back = undo(m)
  if (!back) return null
  const pts = [[v.x, v.y], [v.x + v.w, v.y], [v.x + v.w, v.y + v.h], [v.x, v.y + v.h]].map(([x, y]) => [back[0] * x + back[2] * y + back[4], back[1] * x + back[3] * y + back[5]])
  const xs = pts.map(p => p[0])
  const ys = pts.map(p => p[1])
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

const hatches = new WeakMap<Hatch, { key: string; paths: Path2D[] }>()

/** A hatch's own lines over a box, counted from its zero so they stay on the same ground. The same for every shape drawn with it in one view. */
function hatchPaths(h: Hatch, box: [number, number, number, number], m: Matrix): Path2D[] {
  const key = `${box.join(' ')} ${m.join(' ')}`
  const kept = hatches.get(h)
  if (kept?.key === key) return kept.paths
  const [l, t, r, b] = box
  const g = h.gap
  const p = new Path2D()
  const out = [p]
  if (!h.mark || h.mark === 'lines') {
    // A pattern's line lies on the edge of its square, which cuts half of it off.
    for (let i = Math.floor(l / g); i * g <= r; i++) {
      p.moveTo(i * g + h.width / 4, t)
      p.lineTo(i * g + h.width / 4, b)
    }
  } else if (h.mark === 'squares') {
    for (let i = Math.floor(l / g); i * g <= r; i++) {
      p.moveTo(i * g, t)
      p.lineTo(i * g, b)
    }
    for (let j = Math.floor(t / g); j * g <= b; j++) {
      p.moveTo(l, j * g)
      p.lineTo(r, j * g)
    }
  } else {
    const arm = h.arm ?? 0
    const upright = new Path2D()
    if (h.mark === 'plus') out.push(upright)
    for (let i = Math.floor(l / g); i * g <= r; i++)
      for (let j = Math.floor(t / g); j * g <= b; j++) {
        const [x, y] = [(i + 0.5) * g, (j + 0.5) * g]
        p.moveTo(x - arm, y)
        p.lineTo(x + arm, y)
        upright.moveTo(x, y - arm)
        upright.lineTo(x, y + arm)
      }
  }
  hatches.set(h, { key, paths: out })
  return out
}
