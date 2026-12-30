// The marks of a layer (picture.ts) on a canvas, to look as the browser draws the same marks as SVG.
// Where a canvas's own habits differ from SVG's (where a line's corners are cut off, where the middle
// of a word is, what a see-through group with overlapping parts looks like), SVG's are kept.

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
  /** Of a sheet painted a strip at a time, all of what it shows (`view` is the strip). */
  all?: { x: number; y: number; w: number; h: number }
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
    const all = whole(m)
    const looks = JSON.stringify(inksOf([all], at.group, inks))
    const k = keptFor(easel, m, looks, (ctx, base, view) => paintPicture({ ...easel, ctx, base, view }, [...clips(marks), all], at.group))
    if (!k) return
    const alone = at.bare.now && at.alpha === 1
    const c = alone ? at.ctx : easel.aside(at.asides, at.ctx.canvas)
    c.save()
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.globalAlpha = 1
    c.drawImage(k.ctx.canvas, ...k.at)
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
    const [x, y] = [(k.at[0] - base[4]) / base[0] - 1, (k.at[1] - base[5]) / base[3] - 1]
    const past = new Path2D(m.edge)
    past.rect(x, y, k.ctx.canvas.width / base[0] + 2, k.ctx.canvas.height / base[3] + 2)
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

/** The faded marks drawn whole, wherever they are now: as they were kept if they are the same and enough of them was drawn. */
function keptFor(easel: Easel, m: Faded, looks: string, draw: (ctx: CanvasRenderingContext2D, base: Matrix, view: Easel['view']) => void): Kept | null {
  const { base, keep } = easel
  const view = easel.all ?? easel.view
  const [sx, , , sy, ox, oy] = base
  const zero: [number, number] = [sx * m.matrix[4] + ox, sy * m.matrix[5] + oy]
  const [l, t, r, b] = m.reach
  const shows: Box = [Math.max(l, view.x), Math.max(t, view.y), Math.min(r, view.x + view.w), Math.min(b, view.y + view.h)]
  if (shows[0] >= shows[2] || shows[1] >= shows[3]) return null
  /** In whole pixels of the canvas, outwards. */
  const pixels = ([l, t, r, b]: Box): Box => [Math.floor(sx * l + ox), Math.floor(sy * t + oy), Math.ceil(sx * r + ox), Math.ceil(sy * b + oy)]
  const want = pixels(shows)
  const was = keep.kept
  /** What is kept, where it is now. */
  let have: Kept | null = null
  if (was && was.looks === looks && was.scale[0] === sx && was.scale[1] === sy && was.from.length === m.from.length && was.from.every((x, i) => x === m.from[i])) {
    // Moved by whole pixels, so it stays as sharp as it was drawn.
    have = { ...was, at: [was.at[0] + Math.round(zero[0] - was.zero[0]), was.at[1] + Math.round(zero[1] - was.zero[1])] }
    if (!strips(want, boxOf(have)).length) return have
  }
  // All of it if that is no more than a sheet's worth, so a pan finds the rest already there; else what shows.
  const all: Box = [l - m.slack, t - m.slack, r + m.slack, b + m.slack]
  const box = (all[2] - all[0]) * (all[3] - all[1]) <= view.w * view.h ? pixels(all) : want
  const ctx = keep.fresh(box[2] - box[0], box[3] - box[1])
  // Its zero where it was drawn from, to the part of a pixel: strips of it added later meet what is there.
  const part = have ? [zero[0] - (have.zero[0] + have.at[0] - was!.at[0]), zero[1] - (have.zero[1] + have.at[1] - was!.at[1])] : [0, 0]
  const now: Kept = { ctx, from: m.from, looks, scale: [sx, sy], at: [box[0], box[1]], zero: [zero[0] - part[0], zero[1] - part[1]] }
  if (have) ctx.drawImage(have.ctx.canvas, have.at[0] - box[0], have.at[1] - box[1])
  for (const [l, t, r, b] of have ? strips(box, boxOf(have)) : [box]) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(l - box[0], t - box[1], r - l, b - t)
    ctx.clip()
    draw(ctx, [sx, 0, 0, sy, ox - part[0] - box[0], oy - part[1] - box[1]], { x: (l - ox) / sx, y: (t - oy) / sy, w: (r - l) / sx, h: (b - t) / sy })
    ctx.restore()
  }
  if (was) was.ctx.canvas.width = was.ctx.canvas.height = 1
  keep.kept = now
  return now
}

const boxOf = (k: Kept): Box => [k.at[0], k.at[1], k.at[0] + k.ctx.canvas.width, k.at[1] + k.ctx.canvas.height]

/** What of a box another doesn't cover, as boxes that don't lie over one another: at the sides first, then above and below. */
export function strips([l, t, r, b]: Box, [hl, ht, hr, hb]: Box): Box[] {
  if (hl >= r || hr <= l || ht >= b || hb <= t) return [[l, t, r, b]]
  const [ml, mr] = [Math.max(l, hl), Math.min(r, hr)]
  const all: Box[] = [[l, t, ml, b], [mr, t, r, b], [ml, t, mr, Math.max(t, ht)], [ml, Math.min(b, hb), mr, b]]
  return all.filter(s => s[0] < s[2] && s[1] < s[3])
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
