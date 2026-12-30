// The marks of a layer (picture.ts) on a canvas, to look as the browser draws the same marks as SVG.
// Where a canvas's own habits differ from SVG's (where a line's corners are cut off, where the middle
// of a word is, what a see-through group with overlapping parts looks like), SVG's are kept.

import type { Vec2 } from '../lib/geom'
import type { Ink, Inks, Kind } from './ink'
import { hatchKind, kindOf } from './ink'
import { joined, matrixOf, STILL, undo, whole, type Box, type Clip, type Faded, type Hatch, type Mark, type Marks, type Matrix, type Seen, type Shape, type Words } from './picture'

export interface Easel {
  ctx: CanvasRenderingContext2D
  /** Screen pixels to the canvas's own: how sharp it is, and where the sheet's zero sits on it. */
  base: Matrix
  /** What the canvas shows, in the sheet's screen pixels. */
  view: { x: number; y: number; w: number; h: number }
  inks: Inks
  /** A picture by its address, once it's in; null until then. */
  photo: (href: string) => CanvasImageSource | null
  /** A clear canvas the size of `like`, for what is drawn aside and laid on once. `n`: how many are in use already. */
  aside: (n: number, like: { width: number; height: number }) => CanvasRenderingContext2D
  /** Nothing is on the canvas yet, where it shows. */
  clean?: boolean
  /** What faded marks are drawn whole on, and what was drawn there last. `fresh`: a clear canvas, never the one kept. */
  keep: { kept?: Kept; fresh: (w: number, h: number) => CanvasRenderingContext2D }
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
  /** Nothing is drawn on `ctx` yet. */
  bare: { now: boolean }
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

/** Draw a layer. `group`: what its marks are in, where that is more than the layer (its looks are met already). */
export function paintPicture(easel: Easel, marks: Marks, group: Kind | null = null): void {
  if (!group) easel.inks.meet(marks)
  const { ctx, base, inks } = easel
  const defs = new Map<string, Clip | Hatch>(easel.hatches?.map(h => [h.id, h]))
  /** The colours of hatches that take theirs from the stylesheets. */
  const inkOf = new Map<Hatch, string | null>()
  const find = (list: Marks, group: Kind | null) => {
    for (const m of list) {
      if (!m) continue
      if (m.t === 'group') find(m.marks, kindOf(m, group))
      if (m.t === 'faded') find(m.marks, group)
      if (m.t !== 'defs') continue
      for (const d of m.items) {
        defs.set(d.id, d)
        if (d.t === 'hatch' && d.cls) inkOf.set(d, inks.of(hatchKind(d, group)).stroke)
      }
    }
  }
  find(marks, group)

  /** Put the canvas in a mark's own units. */
  const place = (c: CanvasRenderingContext2D, m: Matrix) => c.setTransform(...(joined(base, m) as [number, number, number, number, number, number]))

  const list = (items: Marks, at: At) => {
    for (const m of items) {
      if (!m || m.t === 'defs') continue
      if (m.t === 'faded') faded(m, at)
      else one(m, at)
      at.bare.now = false
    }
  }

  /**
   * All of it, from where it is drawn whole, and then what is in each band thinned to its share: one
   * picture and a plain shape for each band. (A picture for each band, cut to it, is five as big, and
   * was most of what painting the plan's ground took.) Thinning takes from whatever is there, so it is
   * done on a canvas with nothing else on it. (Faded marks are the sheet's own: in no group that moves or turns them.)
   */
  const faded = (m: Faded, at: At) => {
    const { x, y, w, h } = easel.view
    const [l, t, r, b] = m.reach
    if (l >= x + w || r <= x || t >= y + h || b <= y) return
    const all = whole(m)
    const laid = [...clips(marks), all]
    const k = keptFor(easel, m, JSON.stringify(inksOf([all], at.group, inks)), (ctx, base, view) => paintPicture({ ...easel, ctx, base, view }, laid, at.group))
    const alone = at.bare.now && at.alpha === 1
    const c = alone ? at.ctx : easel.aside(at.asides, at.ctx.canvas)
    c.save()
    if (k) {
      c.setTransform(1, 0, 0, 1, 0, 0)
      c.globalAlpha = 1
      c.drawImage(k.ctx.canvas, ...k.at)
    } else paintPicture({ ...easel, ctx: c }, laid, at.group)
    place(c, STILL)
    c.globalCompositeOperation = 'destination-out'
    c.fillStyle = '#000'
    for (const b of m.bands) {
      const share = b.laid ?? b.weight
      if (share >= 1) continue
      c.globalAlpha = 1 - share
      c.fill(pathOf(b), b.rule)
    }
    // Past the last of them there is none of it.
    c.globalAlpha = 1
    const past = new Path2D(m.edge)
    past.rect(x - 1, y - 1, w + 2, h + 2)
    c.fill(past, 'evenodd')
    c.restore()
    if (!alone) layOn(at, c, at.alpha)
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
      const c = easel.aside(at.asides, at.ctx.canvas)
      draw(m, { ...at, ctx: c, alpha: 1, asides: at.asides + 1, bare: { now: true } }, kind, ink)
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
        if (hatch) hatched(m, p, ink, hatch, at)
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

  /** Fill a shape with a hatch: its lines as far as the shape goes and shows, cut to it. */
  const hatched = (s: Shape, p: Path2D, ink: Ink, h: Hatch, at: At) => {
    const c = at.ctx
    const m = joined(at.m, matrixOf(h.transform))
    const box = seen(m, within(boundsOf(s), at.m, easel.view))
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
    for (const lines of hatchPaths(s, h, box, ink.rule)) c.stroke(lines)
    c.restore()
  }

  ctx.save()
  list(marks, { ctx, m: STILL, group, alpha: 1, asides: 0, bare: { now: !!easel.clean } })
  ctx.restore()
}

const BIG = 200

/** Faded marks drawn whole, kept from one painting of a sheet to the next. */
export interface Kept {
  ctx: CanvasRenderingContext2D
  /** What was drawn, to tell whether it still is what's wanted. */
  from: readonly unknown[]
  looks: string
  scale: [number, number]
  /** Where its corner goes on the sheet, and where the marks' zero was then (canvas px). */
  at: [number, number]
  zero: [number, number]
}

/**
 * The faded marks drawn whole, wherever they are now: as they were kept, if they are the same. Null
 * where all of them is more than a sheet's worth: then what shows is drawn on the sheet itself.
 */
function keptFor(easel: Easel, m: Faded, looks: string, draw: (ctx: CanvasRenderingContext2D, base: Matrix, view: Easel['view']) => void): Kept | null {
  const { base, view, keep } = easel
  const [sx, , , sy, ox, oy] = base
  const [l, t, r, b] = [m.reach[0] - m.slack, m.reach[1] - m.slack, m.reach[2] + m.slack, m.reach[3] + m.slack]
  if ((r - l) * (b - t) > view.w * view.h) return null
  const zero: [number, number] = [sx * m.matrix[4] + ox, sy * m.matrix[5] + oy]
  /** In whole pixels of the canvas, outwards. */
  const [x, y, x2, y2] = [Math.floor(sx * l + ox), Math.floor(sy * t + oy), Math.ceil(sx * r + ox), Math.ceil(sy * b + oy)]
  const was = keep.kept
  if (was && was.looks === looks && was.scale[0] === sx && was.scale[1] === sy && was.from.length === m.from.length && was.from.every((v, i) => v === m.from[i])) {
    // Moved by whole pixels, so it stays as sharp as it was drawn.
    const at: Kept['at'] = [was.at[0] + Math.round(zero[0] - was.zero[0]), was.at[1] + Math.round(zero[1] - was.zero[1])]
    // Enough of it, wherever the bands are now.
    const [from, to] = [[sx * m.reach[0] + ox, sy * m.reach[1] + oy], [sx * m.reach[2] + ox, sy * m.reach[3] + oy]]
    if (at[0] <= from[0] && at[1] <= from[1] && at[0] + was.ctx.canvas.width >= to[0] && at[1] + was.ctx.canvas.height >= to[1]) return { ...was, at }
  }
  const ctx = keep.fresh(x2 - x, y2 - y)
  draw(ctx, [sx, 0, 0, sy, ox - x, oy - y], { x: l, y: t, w: r - l, h: b - t })
  if (was) was.ctx.canvas.width = was.ctx.canvas.height = 1
  return (keep.kept = { ctx, from: m.from, looks, scale: [sx, sy], at: [x, y], zero })
}

/** How each of the marks looks, those in groups too. */
const inksOf = (marks: Marks, group: Kind | null, inks: Inks): Ink[] =>
  marks.flatMap(m => {
    if (!m || m.t === 'defs' || m.t === 'faded') return []
    const kind = kindOf(m, group)
    return [inks.of(kind), ...(m.t === 'group' ? inksOf(m.marks, kind, inks) : [])]
  })

/** The shapes and hatches a picture names, without anything drawn. */
const clips = (marks: Marks): Mark[] => marks.flatMap(m => (!m ? [] : m.t === 'defs' ? [m] : m.t === 'group' ? clips(m.marks) : []))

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
function seen(m: Matrix, v: Easel['view']): Box | null {
  if (v.w <= 0 || v.h <= 0) return null
  const back = undo(m)
  if (!back) return null
  const pts = [[v.x, v.y], [v.x + v.w, v.y], [v.x + v.w, v.y + v.h], [v.x, v.y + v.h]].map(([x, y]) => [back[0] * x + back[2] * y + back[4], back[1] * x + back[3] * y + back[5]])
  const xs = pts.map(p => p[0])
  const ys = pts.map(p => p[1])
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

const corners = new WeakMap<Shape, number[][] | null>()

/** A path's points, x and y in turn, a list for each part of it; null where it is written in ways that would have to be worked out. */
function cornersOf(s: Shape): number[][] | null {
  const known = corners.get(s)
  if (known !== undefined) return known
  // Points one after another, and nothing else: how all of the plan's own shapes with straight sides are written.
  const parts = s.t === 'path' && !/[^MLZz\d\s.,e+-]/.test(s.d) ? s.d.split('M').map(d => d.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g)?.map(Number) ?? []) : null
  corners.set(s, parts)
  return parts
}

/** The box a shape is in, in its own units; null where that would have to be worked out. */
export function boundsOf(s: Shape): Box | null {
  let box: Box | null = null
  if (s.t === 'rect') box = [s.x ?? 0, s.y ?? 0, (s.x ?? 0) + s.w, (s.y ?? 0) + s.h]
  else if (s.t === 'circle') box = [s.cx - s.r, s.cy - s.r, s.cx + s.r, s.cy + s.r]
  else {
    const parts = cornersOf(s)
    if (parts) box = [Infinity, Infinity, -Infinity, -Infinity]
    for (const n of parts ?? []) for (let i = 0; box && i + 1 < n.length; i += 2) box = [Math.min(box[0], n[i]), Math.min(box[1], n[i + 1]), Math.max(box[2], n[i]), Math.max(box[3], n[i + 1])]
  }
  return box
}

/**
 * Which squares of a hatch's grid have a mark that shows in a shape: its middle is inside, or a side of
 * the shape comes within `near` of that. Null where that would have to be worked out: then all may.
 * (Marks across the whole box of the ground's works, cut to them, were most of what painting them took.)
 */
export function squaresIn(s: Shape, h: Hatch, box: Box, near: number, rule: Ink['rule']): ((i: number, j: number) => boolean) | null {
  const parts = rule === 'evenodd' ? cornersOf(s) : null
  const back = undo(matrixOf(h.transform))
  if (!parts || !back) return null
  const g = h.gap
  const [i0, j0] = [Math.floor(box[0] / g), Math.floor(box[1] / g)]
  const [cols, rows] = [Math.floor(box[2] / g) - i0 + 1, Math.floor(box[3] / g) - j0 + 1]
  const shows = new Uint8Array(cols * rows)
  /** Where the shape's sides cross the middle of each row, in squares. */
  const cross: number[][] = Array.from({ length: rows }, () => [])
  /** The first and last middles of squares from `a` to `b`. */
  const span = (a: number, b: number, zero: number, n: number) => [Math.max(0, Math.ceil(a / g - 0.5) - zero), Math.min(n - 1, Math.floor(b / g - 0.5) - zero)]
  for (const n of parts) {
    const p: Vec2[] = []
    for (let i = 0; i + 1 < n.length; i += 2) p.push([back[0] * n[i] + back[2] * n[i + 1] + back[4], back[1] * n[i] + back[3] * n[i + 1] + back[5]])
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length]
      const [top, foot] = a[1] < b[1] ? [a, b] : [b, a]
      const [c, d] = span(Math.min(a[0], b[0]) - near, Math.max(a[0], b[0]) + near, i0, cols)
      const [e, f] = span(top[1] - near, foot[1] + near, j0, rows)
      for (let y = e; y <= f; y++) {
        for (let x = c; x <= d; x++) shows[y * cols + x] = 1
        const at = (y + j0 + 0.5) * g
        if (top[1] <= at && at < foot[1]) cross[y].push(top[0] + ((at - top[1]) * (foot[0] - top[0])) / (foot[1] - top[1]))
      }
    })
  }
  cross.forEach((xs, y) => {
    xs.sort((a, b) => a - b)
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const [c, d] = span(xs[k], xs[k + 1], i0, cols)
      for (let x = c; x <= d; x++) shows[y * cols + x] = 1
    }
  })
  return (i, j) => shows[(j - j0) * cols + i - i0] === 1
}

/** As much of a view as a box in the units of `m` can lie in. */
function within(box: Box | null, m: Matrix, v: Easel['view']): Easel['view'] {
  if (!box) return v
  const [l, t, r, b] = box
  const pts = [[l, t], [r, t], [r, b], [l, b]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]])
  const [xs, ys] = [pts.map(p => p[0]), pts.map(p => p[1])]
  const x = Math.max(v.x, Math.min(...xs) - 1)
  const y = Math.max(v.y, Math.min(...ys) - 1)
  return { x, y, w: Math.min(v.x + v.w, Math.max(...xs) + 1) - x, h: Math.min(v.y + v.h, Math.max(...ys) + 1) - y }
}

const hatches = new WeakMap<Shape, { h: Hatch; key: string; paths: Path2D[] }>()

/** A hatch's own lines over a box, counted from its zero so they stay on the same ground. Kept with the shape they fill. */
function hatchPaths(s: Shape, h: Hatch, box: Box, rule: Ink['rule']): Path2D[] {
  const key = box.join(' ')
  const kept = hatches.get(s)
  if (kept?.h === h && kept.key === key) return kept.paths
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
    const shows = squaresIn(s, h, box, arm + h.width, rule)
    for (let i = Math.floor(l / g); i * g <= r; i++)
      for (let j = Math.floor(t / g); j * g <= b; j++) {
        if (shows && !shows(i, j)) continue
        const [x, y] = [(i + 0.5) * g, (j + 0.5) * g]
        p.moveTo(x - arm, y)
        p.lineTo(x + arm, y)
        upright.moveTo(x, y - arm)
        upright.lineTo(x, y + arm)
      }
  }
  hatches.set(s, { h, key, paths: out })
  return out
}
