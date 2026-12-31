// A layer's marks on a canvas (src/plancanvas/paint.ts), read back from a stand-in that writes down
// what it is asked to draw. How it looks beside the SVG is compared in a browser, by
// scripts/plan-canvas.mjs; here are the rules it follows.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { inkFrom, inksIn, kindOf, type Asked, type Ink, type Inks } from '../ink'
import { boundsOf, paintPicture, runsIn, type Easel } from '../paint'
import { copyOf, kept, type Group, type Look, type Mark, type Marks } from '../picture'
import { backing, checkSheets, restyleSheets, sharpness, sheetOn } from '../sheet'
import { isOnCanvas, setPlanCanvas } from '../switch'

/** A path that remembers how it was made. */
class Path {
  d: string
  constructor(d = '') {
    this.d = d
  }
  moveTo(x: number, y: number) {
    this.d += `M${x} ${y}`
  }
  lineTo(x: number, y: number) {
    this.d += `L${x} ${y}`
  }
  arc(x: number, y: number, r: number) {
    this.d += `O${x} ${y} ${r}`
  }
  rect(...n: number[]) {
    this.d += `R${n.join(' ')}`
  }
  closePath() {}
  addPath(p: Path, m: { a: number; e: number; f: number }) {
    this.d += `[${p.d} x${m.a} +${m.e} +${m.f}]`
  }
}

/** A canvas's context that writes down each thing drawn: what, how it is painted, and where its zero is. */
function paper(log: string[], name = '', size: object = {}) {
  let state = { globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', globalCompositeOperation: 'source-over', clips: 0, m: [1, 0, 0, 1, 0, 0] as number[] }
  const saved: (typeof state)[] = []
  const at = () => `@${state.m.map(n => +n.toFixed(3)).join(',')}${state.clips ? ` cut${state.clips}` : ''} a${+state.globalAlpha.toFixed(3)}${state.globalCompositeOperation === 'source-over' ? '' : ` ${state.globalCompositeOperation}`}`
  const ctx = {
    canvas: { name, ...size },
    save: () => saved.push({ ...state }),
    restore: () => (state = saved.pop()!),
    setTransform: (...m: number[]) => (state.m = m),
    clearRect: (...n: number[]) => log.push(`${name}clear ${n.join(',')}`),
    beginPath() {},
    rect() {},
    setLineDash() {},
    clip: () => state.clips++,
    fill: (p: Path, rule: string) => log.push(`${name}fill ${p.d} ${state.fillStyle} ${rule} ${at()}`),
    stroke: (p: Path) => log.push(`${name}stroke ${p.d} ${state.strokeStyle} ${state.lineWidth} ${at()}`),
    fillText: (s: string, x: number, y: number) => log.push(`${name}words "${s}" ${x} ${y} ${state.textAlign} ${at()}`),
    strokeText: (s: string, x: number, y: number) => log.push(`${name}halo "${s}" ${x} ${y} ${at()}`),
    drawImage: (img: { name: string }, x: number, y: number, w?: number) => log.push(`${name}picture ${img.name} ${x} ${y}${w ? ` ${w}` : ''} ${at()}`),
    measureText: () => ({ actualBoundingBoxAscent: 100, fontBoundingBoxAscent: 12, fontBoundingBoxDescent: 4 }),
  }
  return new Proxy(ctx, {
    get: (t, k) => (k in t ? t[k as keyof typeof t] : state[k as keyof typeof state]),
    set: (_, k, v) => ((state as Record<string, unknown>)[k as string] = v, true),
  }) as unknown as CanvasRenderingContext2D
}

const ink = (over: Partial<Ink> = {}): Ink => ({ ...inkFrom(p => ({ fill: 'black', stroke: 'none' })[p] ?? ''), ...over })
/** Inks by class, as the stylesheets would give them. */
const styled = (by: Record<string, Partial<Ink>>): Inks => ({ meet() {}, again: () => false, of: k => ink(by[k.look.cls ?? '']) })

/** Where faded marks are kept whole, from one drawing to the next. */
const keeping = (): Easel['keep'] & { log: string[] } => {
  const log: string[] = []
  let n = 0
  return { log, fresh: (width, height) => paper(log, n++ ? `whole${n} ` : 'whole ', { width, height }) }
}

function draw(marks: Marks, by: Record<string, Partial<Ink>> = {}, base: [number, number, number, number, number, number] = [1, 0, 0, 1, 0, 0], keep = keeping()) {
  const log: string[] = (keep.log.length = 0, keep.log)
  const photos: Record<string, unknown> = { 'in.png': { name: 'in' } }
  paintPicture({ ctx: paper(log), base, view: { x: 0, y: 0, w: 20, h: 10 }, inks: styled(by), photo: h => (photos[h] as CanvasImageSource) ?? null, aside: n => paper(log, `aside${n} `), clean: true, keep }, marks)
  return [...log]
}

beforeEach(() => void vi.stubGlobal('Path2D', Path))
afterEach(() => vi.unstubAllGlobals())

describe('marks on a canvas', () => {
  it('fill, then line, as sharp as the screen and where the sheet’s zero is', () => {
    expect(draw([{ t: 'path', cls: 'w', d: 'M1 1' }], { w: { fill: 'red', stroke: 'blue', width: 2, rule: 'evenodd' } }, [2, 0, 0, 2, 50, 40])).toEqual([
      'fill M1 1 red evenodd @2,0,0,2,50,40 a1',
      'stroke M1 1 blue 2 @2,0,0,2,50,40 a1',
    ])
    expect(draw([{ t: 'group', transform: 'translate(3 4)', marks: [{ t: 'circle', cx: 1, cy: 2, r: 3, transform: 'scale(2)' }] }])).toEqual(['fill O1 2 3 black nonzero @2,0,0,2,3,4 a1'])
  })

  it('leave out what the stylesheets hide, and never fill a line', () => {
    expect(draw([{ t: 'path', cls: 'no', d: 'M0 0' }, { t: 'group', cls: 'no', marks: [{ t: 'path', d: 'M0 0' }] }, { t: 'line', x1: 0, y1: 0, x2: 1, y2: 1 }], { no: { hidden: true } })).toEqual([])
  })

  it('faded in bands: drawn whole on a canvas of their own, laid on from there and thinned band by band; drawn there again only when they change or run out', () => {
    const band = (id: string, d: string, weight: number) => ({ t: 'clip' as const, id, d, rule: 'evenodd' as const, weight })
    const from = [{}, 1]
    /** `x`: how far along the marks' zero is; the bands reach from 2 to 12 each way. */
    const faded = (x: number, more: object = {}): Marks => {
      const bands = [band('near', 'N', 1), { ...band('far', 'F', 0.25), laid: 0.3 }]
      return [
        { t: 'defs', items: [...bands, { t: 'clip', id: 'all', d: 'A' }] },
        { t: 'faded', bands, matrix: [1, 0, 0, 1, x, 0], clip: 'all', edge: 'E', marks: [{ t: 'path', d: 'T' }, { t: 'path', d: 'L' }], from, reach: [2, 2, 12, 12], slack: 0, ...more },
      ]
    }
    const keep = keeping()
    const at = '@1,0,0,1,0,0'
    /** The nearest band is left as it is, the other thinned to what it lays, and all past the edge of it taken off. */
    const laid = (x: number) => [`picture whole  ${x} 2 ${at} a1`, `fill F #000 evenodd ${at} a0.7 destination-out`, `fill ER-1 -1 22 12 #000 evenodd ${at} a1 destination-out`]
    // Twice as sharp, and all of the reach though the sheet shows less: 20 pixels from 4.
    expect(draw(faded(3), {}, [2, 0, 0, 2, 0, 0], keep)).toEqual(['whole fill T black nonzero @2,0,0,2,2,-4 cut1 a1', 'whole fill L black nonzero @2,0,0,2,2,-4 cut1 a1', 'picture whole  4 4 @1,0,0,1,0,0 a1', 'fill F #000 evenodd @2,0,0,2,0,0 a0.7 destination-out', 'fill ER-1 -1 22 12 #000 evenodd @2,0,0,2,0,0 a1 destination-out'])
    // Where something else is drawn already, it is thinned aside and laid over that.
    expect(draw([{ t: 'path', d: 'B' }, ...faded(3)], {}, [2, 0, 0, 2, 0, 0], keep).map(l => l.split(' ').slice(0, 3).join(' '))).toEqual(['fill B black', 'aside0 picture whole', 'aside0 fill F', 'aside0 fill ER-1', 'picture aside0 '])
    const again = keeping()
    draw(faded(3), {}, undefined, again)
    // Other bands, and the marks moved along: nothing drawn again.
    expect(draw(faded(3), {}, undefined, again)).toEqual(laid(2))
    expect(draw(faded(1, { reach: [0, 2, 10, 12] }), {}, undefined, again)).toEqual(laid(0))
    // Further than was drawn, made from something else, or looking different: drawn again.
    for (const [marks, by] of [[faded(3, { reach: [2, 2, 14, 12] })], [faded(3, { from: [{}, 1] })], [faded(3), { '': { fill: 'red' } }]] as [Marks, Record<string, Partial<Ink>>?][]) {
      const kept = keeping()
      draw(faded(3), {}, undefined, kept)
      expect(draw(marks, by, undefined, kept)).toHaveLength(5)
    }
    // With a little to spare, bands that move out by less than that are laid from what is there.
    const spare = keeping()
    draw(faded(3, { slack: 1 }), {}, undefined, spare)
    expect(draw(faded(3, { slack: 1, reach: [1, 2, 13, 12] }), {}, undefined, spare)).toHaveLength(3)
    // More than a sheet's worth of it: what shows is drawn on the sheet itself, and thinned there.
    expect(draw(faded(3, { reach: [2, 2, 42, 12] }), {}, undefined, again)).toEqual([`fill T black nonzero @1,0,0,1,3,0 cut1 a1`, `fill L black nonzero @1,0,0,1,3,0 cut1 a1`, ...laid(2).slice(1)])
    // Nowhere on the sheet: nothing at all.
    expect(draw(faded(3, { reach: [30, 2, 40, 12] }), {}, undefined, again)).toEqual([])
  })

  it('see-through: one paint is thinned as it is drawn, parts over one another are drawn aside and laid on once', () => {
    expect(draw([{ t: 'path', cls: 'g', d: 'A' }], { g: { opacity: 0.5, fillOpacity: 0.5 } })).toEqual(['fill A black nonzero @1,0,0,1,0,0 a0.25'])
    const both: Marks = [{ t: 'path', cls: 'g', d: 'A' }]
    expect(draw(both, { g: { opacity: 0.5, stroke: 'blue' } })).toEqual(['aside0 fill A black nonzero @1,0,0,1,0,0 a1', 'aside0 stroke A blue 1 @1,0,0,1,0,0 a1', 'picture aside0  0 0 @1,0,0,1,0,0 a0.5'])
    // One inside another uses a second one.
    const nested = draw([{ t: 'group', cls: 'o', marks: [{ t: 'path', d: 'A' }, { t: 'group', cls: 'o', marks: [{ t: 'path', d: 'B' }, { t: 'path', d: 'C' }] }] }], { o: { opacity: 0.5 } })
    expect(nested.map(l => l.split(' ').slice(0, 3).join(' '))).toEqual(['aside0 fill A', 'aside1 fill B', 'aside1 fill C', 'aside0 picture aside1', 'picture aside0 '])
  })

  it('cut to a clip, one inside another, and not past it', () => {
    const out = draw([
      { t: 'defs', items: [{ t: 'clip', id: 'a', d: 'CA' }, { t: 'clip', id: 'b', d: 'CB' }] },
      { t: 'group', clip: 'a', marks: [{ t: 'path', d: 'A' }, { t: 'group', clip: 'b', marks: [{ t: 'path', d: 'B' }] }] },
      { t: 'path', d: 'C' },
    ])
    expect(out).toEqual(['fill A black nonzero @1,0,0,1,0,0 cut1 a1', 'fill B black nonzero @1,0,0,1,0,0 cut2 a1', 'fill C black nonzero @1,0,0,1,0,0 a1'])
  })

  it('a hatch goes no further than the shape it fills, and isn’t cut to it, where that is told from how it is written', () => {
    const d: Marks = [{ t: 'defs', items: [{ t: 'hatch', id: 'h', gap: 2, ink: 'brown', width: 1 }] }]
    const lines = (m: Mark) => draw([...d, { ...m, cls: 'h' } as Mark], { h: { fill: 'url(#h)' } }).map(l => l.replace(' brown 0.5 @1,0,0,1,0,0', ''))
    // The sheet is 20 by 10: a line every 2 across all of it, or only where the shape is.
    expect(lines({ t: 'path', d: 'A' }).map(l => [l.split('M').length - 1, l.slice(-8)])).toEqual([[11, ' cut1 a1']])
    expect(lines({ t: 'path', d: 'M6,1L10 1L10 5Z' })).toEqual(['stroke M6.25 1L6.25 1.25M8.25 1L8.25 3.25 a1'])
    expect(lines({ t: 'rect', x: 6, y: 1, w: 3.5, h: 2 })).toEqual(['stroke M6.25 1L6.25 3M8.25 1L8.25 3 a1'])
    expect(lines({ t: 'path', d: 'M60 1L95 1L95 3Z' })).toEqual([])
    expect(boundsOf({ t: 'path', d: 'M1e1 -2.5L-3-4L.5 7Z' })).toEqual([-3, -4, 10, 7])
    expect(boundsOf({ t: 'path', d: 'M1 1l3 3' })).toBeNull()
  })

  it('lines end where a shape does, whatever its corners and holes', () => {
    const ring = (r: number[], from: number) => r.map((n, i): [number, number] => [50 + n * Math.cos(from + (i * 2 * Math.PI) / r.length), 40 + n * Math.sin(from + (i * 2 * Math.PI) / r.length)])
    // A star, a hole in it, and a piece with a corner and a side just on the lines.
    const rings = [ring([38, 14, 30, 9, 39, 20, 33], 0.3), ring([6, 8, 5], 1).reverse(), [[90, 10], [95, 10], [95, 20], [92, 30]] as [number, number][]]
    const winding = ([x, y]: number[]) =>
      rings.flatMap(r => r.map((a, i) => [a, r[(i + 1) % r.length]])).map(([a, b]) => (a[1] > y !== b[1] > y && x < a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]) ? (a[1] < b[1] ? 1 : -1) : 0)) as number[]
    for (const rule of ['evenodd', 'nonzero'] as const)
      for (const way of [0, 1] as const)
        runsIn(rings, rule, way, 0, 2.5, 45).forEach((run, k) => {
          expect(run.length % 2).toBe(0)
          for (let at = 0.13; at < 110; at += 1.7) {
            const w = winding(way ? [at, k * 2.5 + 1e-7] : [k * 2.5 + 1e-7, at])
            const inside = rule === 'evenodd' ? w.filter(Boolean).length % 2 === 1 : w.reduce((a, b) => a + b, 0) !== 0
            expect(run.some((a, i) => i % 2 === 0 && a <= at && at <= run[i + 1])).toBe(inside)
          }
        })
  })

  it('a group is cut to a shape only where that takes something off it', () => {
    const cut = (block: string, d: string) => draw([{ t: 'defs', items: [{ t: 'clip', id: 'c', d: block }] }, { t: 'group', clip: 'c', marks: [{ t: 'path', d }] }])[0].includes('cut1')
    expect(cut('M0 0L20 0L20 20L0 20Z', 'M4 4L9 4L9 9Z')).toBe(false)
    expect(cut('M0 20L20 20L20 0L0 0L0 20Z', 'M4 4L9 4L9 9Z')).toBe(false)
    // Over its edge, right by it, in one with a corner turned in, or not told.
    expect(cut('M0 0L20 0L20 20L0 20Z', 'M4 4L29 4L9 9Z')).toBe(true)
    expect(cut('M0 0L20 0L20 20L0 20Z', 'M4 1L9 4L9 9Z')).toBe(true)
    expect(cut('M0 0L20 0L10 10L20 20L0 20Z', 'M4 4L9 4L9 9Z')).toBe(true)
    expect(cut('B', 'M4 4L9 4L9 9Z')).toBe(true)
  })

  it('a hatch is lines across what shows, cut to the shape, half as wide as an SVG pattern’s are written', () => {
    const hatch = { t: 'hatch' as const, id: 'h', gap: 10, ground: 'cream', ink: 'brown', width: 2 }
    const out = draw([{ t: 'defs', items: [hatch] }, { t: 'path', cls: 'h', d: 'A' }], { h: { fill: 'url(#h)' } })
    expect(out).toEqual(['fill A cream nonzero @1,0,0,1,0,0 a1', 'stroke M0.5 0L0.5 10M10.5 0L10.5 10M20.5 0L20.5 10 brown 1 @1,0,0,1,0,0 cut1 a1'])
    // A name nothing has draws nothing, as in SVG.
    expect(draw([{ t: 'path', cls: 'h', d: 'A' }], { h: { fill: 'url(#gone)' } })).toEqual([])
    // A + is two lines, each laid on by itself.
    const plus = draw([{ t: 'defs', items: [{ ...hatch, id: 'p', ground: undefined, gap: 20, mark: 'plus', arm: 3, opacity: 0.5 }] }, { t: 'path', cls: 'p', d: 'A' }], { p: { fill: 'url(#p)' } })
    expect(plus).toEqual(['stroke M7 10L13 10 brown 2 @1,0,0,1,0,0 cut1 a0.5', 'stroke M10 7L10 10M30 7L30 10 brown 2 @1,0,0,1,0,0 cut1 a0.5'])
  })

  it('a line that keeps its width is drawn on the screen, not in its group’s units', () => {
    expect(draw([{ t: 'group', transform: 'matrix(8 0 0 8 1 2)', marks: [{ t: 'path', cls: 'k', d: 'A' }] }], { k: { fill: null, stroke: 'blue', width: 2, keepsWidth: true } }, [2, 0, 0, 2, 0, 0])).toEqual(['stroke [A x8 +1 +2] blue 2 @2,0,0,2,0,0 a1'])
  })

  it('words sit where SVG puts them, on their halo, with its spaces', () => {
    const by = { halo: { stroke: 'white', strokeFirst: true, fontSize: 12, font: 'normal 400 12px Plex' } }
    expect(draw([{ t: 'text', cls: 'halo', x: 5, y: 10, dy: -4, text: ' 3,250 mm  90° ' }], by).map(l => l.split(' @')[0])).toEqual(['halo "3,250 mm 90°" 5 6', 'words "3,250 mm 90°" 5 6 left'])
    // Half the height of an x (100 at 200 px, so 6 at 12) below the point; half way between top and foot of the type.
    const down = (baseline: string, dy?: string) => draw([{ t: 'text', x: 0, y: 10, dy, text: 'A' }], { '': { baseline, fontSize: 12, font: 'normal 400 12px Plex', anchor: 'middle' } })[0].split(' @')[0]
    expect(down('middle')).toBe('words "A" 0 13 center')
    expect(down('central')).toBe('words "A" 0 14 center')
    expect(down('auto', '0.5em')).toBe('words "A" 0 16 center')
    expect(draw([{ t: 'text', x: 0, y: 10, text: ['Kitchen and ', 'dining '], leading: 14 }]).map(l => l.split(' @')[0])).toEqual(['words "Kitchen and " 0 10 left', 'words "dining" 0 24 left'])
    // In capitals where the stylesheets say so, as the street's name is.
    expect(draw([{ t: 'text', cls: 'street', x: 0, y: 10, text: 'Street' }], { street: { letters: 'uppercase' } })[0]).toContain('words "STREET"')
  })

  it('a picture that isn’t in yet is left out until it is', () => {
    expect(draw([{ t: 'picture', href: 'in.png', w: 4, h: 3 }, { t: 'picture', href: 'later.png', w: 4, h: 3 }])).toEqual(['picture in 0 0 4 @1,0,0,1,0,0 a1'])
  })
})

describe('what the stylesheets say of a mark', () => {
  it('is read from its computed style', () => {
    const css: Record<string, string> = { fill: 'url("#retaining-hatch")', stroke: 'rgb(1, 2, 3)', 'stroke-width': '1.5px', 'stroke-dasharray': '6px, 4px', 'paint-order': 'stroke', opacity: '0.8', 'font-size': '10.5px', 'font-family': 'Plex', 'font-weight': '600', 'vector-effect': 'non-scaling-stroke', 'letter-spacing': 'normal' }
    expect(inkFrom(p => css[p] ?? '')).toMatchObject({ fill: 'url(#retaining-hatch)', stroke: 'rgb(1, 2, 3)', width: 1.5, dash: [6, 4], strokeFirst: true, opacity: 0.8, font: 'normal 600 10.5px Plex', keepsWidth: true, miter: 4, hidden: false, spacing: '0px' })
    expect(inkFrom(p => ({ fill: 'none', display: 'none' })[p] ?? '')).toMatchObject({ fill: null, stroke: null, dash: [], hidden: true })
  })

  it('is asked about once for each kind of mark in each place, and again when what is above it changes', () => {
    let made = 0
    let shell = 'app-shell'
    const element = (): Record<string, unknown> => ({ setAttribute() {}, appendChild() {}, remove() {} })
    const host = { ...element(), ownerDocument: { createElementNS: element }, parentElement: { getAttribute: () => shell, parentElement: null } } as unknown as Element
    vi.stubGlobal('getComputedStyle', () => (made++, { getPropertyValue: () => '' }))
    const inks = inksIn(host)
    const marks: Marks = [{ t: 'path', cls: 'a', d: 'A' }, { t: 'path', cls: 'a', d: 'B' }, { t: 'group', cls: 'g', marks: [{ t: 'path', cls: 'a', d: 'C' }] }]
    inks.meet(marks)
    // One alone, the group, and one in the group.
    expect(made).toBe(3)
    inks.meet([...marks, { t: 'path', cls: 'a', d: 'D' }])
    expect(made).toBe(3)
    expect(inks.of(kindOf({ t: 'path', cls: 'a', d: 'E' }, null))).toBeDefined()
    shell = 'app-shell phone'
    inks.meet(marks)
    expect(made).toBe(6)
    // Asked again without that, it says whether anything came out different.
    expect(inks.again(marks)).toBe(false)
    expect(made).toBe(9)
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: (p: string) => (p === 'fill' ? 'red' : '') }))
    expect(inks.again(marks)).toBe(true)
    expect(inks.of(kindOf({ t: 'path', cls: 'a', d: 'E' }, null)).fill).toBe('red')
  })

  it('is not asked again for a layer put where another was, nor for what a drag carries over the drawing', () => {
    let made = 0
    let shell = 'app-shell'
    const element = (): Record<string, unknown> => ({ setAttribute() {}, appendChild() {}, remove() {} })
    vi.stubGlobal('getComputedStyle', () => (made++, { getPropertyValue: () => '' }))
    const under = (parentElement: object | null, cls: () => string, more: object = {}) => ({ getAttribute: cls, parentElement, ...more })
    const app = under(null, () => shell, { querySelector: () => plan })
    const plan = under(app, () => 'plan-svg tool-select labels-far')
    const top = under(under(app, () => 'plan-over tool-select'), () => 'carried')
    const layer = (parentElement: object) => ({ ...element(), ownerDocument: { createElementNS: element }, parentElement }) as unknown as Element
    const asked: Asked = new Map()
    const marks: Marks = [{ t: 'path', cls: 'a', d: 'A' }]
    const inks = inksIn(layer(plan), asked)
    inks.meet(marks)
    expect(made).toBe(1)
    inksIn(layer(plan), asked).meet(marks)
    // Moved by a group of its own, too.
    const carried = inksIn(layer(under(top, () => '')), asked)
    carried.meet(marks)
    expect(made).toBe(1)
    expect(carried.of(kindOf({ t: 'path', cls: 'a', d: 'E' }, null))).toBe(inks.of(kindOf({ t: 'path', cls: 'a', d: 'E' }, null)))
    // Somewhere else, or once something above it is different, it is.
    inksIn(layer(under(plan, () => 'room-label')), asked).meet(marks)
    expect(made).toBe(2)
    shell = 'app-shell phone'
    inks.meet(marks)
    expect(made).toBe(3)
    // And when the sheet has forgotten.
    asked.clear()
    expect(inks.again(marks)).toBe(false)
    expect(made).toBe(4)
    carried.again(marks)
    expect(made).toBe(4)
  })

  it('a grid’s lines have their colour from the stylesheets too', () => {
    const squares = { t: 'hatch' as const, id: 'g', gap: 10, mark: 'squares' as const, cls: 'fine', width: 1 }
    const out = draw([{ t: 'group', cls: 'plan-grid', marks: [{ t: 'defs', items: [squares] }, { t: 'rect', w: 20, h: 10, paint: { fill: 'url(#g)' } }] }], { fine: { stroke: 'grey' }, '': { fill: 'url(#g)' } })
    expect(out).toEqual(['stroke M0 0L0 10M10 0L10 10M0 0L20 0 grey 1 @1,0,0,1,0,0 a1'])
  })
})

/** An element of the drawing: its place in it by `n`, the labels under it with no room, and whether a drag has hidden it. */
class Spot {
  parentElement = null
  crowded: object[] = []
  lifted = false
  n: number
  ownerDocument = { createElementNS: () => new Spot(0) }
  constructor(n: number) {
    this.n = n
  }
  setAttribute() {}
  appendChild() {}
  remove() {}
  closest(q: string) {
    return q.includes('data-lift') ? (this.lifted ? this : null) : this
  }
  querySelectorAll() {
    return this.crowded
  }
  compareDocumentPosition(o: Spot) {
    return o.n > this.n ? 4 : 2
  }
}

describe('a sheet', () => {
  const heard = { addEventListener() {}, removeEventListener() {} }
  let log: string[]
  let fill: string
  let size: { width: string; height: string }
  let over: (e: object) => void
  const spot = (n: number) => new Spot(n) as unknown as Element & Spot
  beforeEach(() => {
    log = []
    fill = 'black'
    size = { width: '150px', height: '75px' }
    vi.stubGlobal('window', { ...heard, devicePixelRatio: 2 })
    vi.stubGlobal('document', { fonts: heard })
    vi.stubGlobal('Node', { DOCUMENT_POSITION_FOLLOWING: 4 })
    vi.stubGlobal('Element', Spot)
    vi.stubGlobal('cancelAnimationFrame', () => {})
    vi.stubGlobal('matchMedia', () => heard)
    vi.stubGlobal('MutationObserver', class { observe() {} disconnect() {} })
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    vi.stubGlobal('getComputedStyle', () => ({ ...size, getPropertyValue: (p: string) => (p === 'fill' ? fill : '') }))
  })
  /** A sheet with its canvas on the page. At rest a drawing has a margin all round, and its zero is that far in. */
  const onPage = () => {
    const ctx = paper(log)
    const canvas = { width: 300, height: 150, style: {}, dataset: { glide: '100x50' }, getContext: () => ctx, parentElement: { parentElement: null, querySelector: () => null, removeEventListener() {}, addEventListener: (_: string, fn: (e: object) => void) => (over = fn), getAttribute: () => null } } as unknown as HTMLCanvasElement
    const stage = {} as Element
    const sheet = sheetOn(stage, 'ground')
    expect(sheetOn(stage, 'ground')).toBe(sheet)
    expect(sheetOn(stage, 'tint')).not.toBe(sheet)
    return { sheet, canvas, end: sheet.mount(canvas) }
  }
  const path = (d: string): Marks => [{ t: 'path', d }]
  /** What was painted since last asked, in short. */
  const painted = async () => {
    await Promise.resolve()
    return log.splice(0).map(l => (l.startsWith('clear') ? 'clear' : l.split(' ').slice(0, 2).join(' ')))
  }

  it('is as sharp as the screen until the canvas would be bigger than its browser shows', () => {
    expect(sharpness(1440, 900, 2, 4096 * 4096)).toBe(2)
    expect(backing(1440, 900, 2, 4096 * 4096)).toEqual([2880, 1800])
    // A phone or tablet: never past 16,777,216 pixels, whatever its size and sharpness come to.
    for (const [w, h, dpr] of [[3840, 2160, 2], [2049, 1537, 3], [1367, 4099.5, 2.625], [9000, 100, 3]]) {
      const [pw, ph] = backing(w, h, dpr, 4096 * 4096)
      expect(pw * ph).toBeLessThanOrEqual(16_777_216)
      expect(pw * ph).toBeGreaterThan(Math.min(16_700_000, w * h * dpr * dpr * 0.99))
    }
  })

  it('paints its layers as they stand in the drawing, once for what changes together, before the page is drawn, and holds no memory with nothing on it', async () => {
    const { sheet, canvas, end } = onPage()
    const [top, under] = [{}, {}]
    sheet.put(top, spot(2), path('OVER'))
    sheet.put(under, spot(1), path('UNDER'))
    expect(log).toEqual([])
    await Promise.resolve()
    expect(log).toEqual(['clear 0,0,300,150', 'fill UNDER black nonzero @2,0,0,2,50,26 a1', 'fill OVER black nonzero @2,0,0,2,50,26 a1'])
    expect([canvas.width, canvas.height]).toEqual([300, 150])
    sheet.take(top)
    sheet.take(under)
    await Promise.resolve()
    expect([canvas.width, canvas.height]).toEqual([1, 1])
    end()
    expect([canvas.width, canvas.height]).toEqual([0, 0])
  })

  it('gives the plan back to SVG where the browser has no canvas to give', async () => {
    const { sheet, canvas, end } = onPage()
    setPlanCanvas(true)
    ;(canvas as { getContext: unknown }).getContext = () => null
    sheet.put({}, spot(1), path('A'))
    await Promise.resolve()
    expect(isOnCanvas()).toBe(false)
    end()
  })

  it('leaves out what a drag has lifted, and paints again only when that changes', async () => {
    const { sheet, end } = onPage()
    const wall = spot(2)
    sheet.put({}, spot(1), path('GROUND'))
    sheet.put({}, wall, path('AREA'))
    expect(await painted()).toEqual(['clear', 'fill GROUND', 'fill AREA'])
    checkSheets()
    expect(await painted()).toEqual([])
    wall.lifted = true
    checkSheets()
    expect(await painted()).toEqual(['clear', 'fill GROUND'])
    checkSheets()
    expect(await painted()).toEqual([])
    wall.lifted = false
    checkSheets()
    expect(await painted()).toEqual(['clear', 'fill GROUND', 'fill AREA'])
    end()
  })

  it('all of it lifted, is put out of sight as it is and shown again, with nothing painted', async () => {
    const { sheet, canvas, end } = onPage()
    const tint = spot(1)
    sheet.put({}, tint, path('TINT'))
    expect(await painted()).toEqual(['clear', 'fill TINT'])
    tint.lifted = true
    checkSheets()
    expect(await painted()).toEqual([])
    expect(canvas.style.opacity).toBe('0')
    tint.lifted = false
    checkSheets()
    expect(await painted()).toEqual([])
    expect(canvas.style.opacity).toBe('')
    end()
  })

  it('paints all of it further along after a pan, and nothing where it didn’t move', async () => {
    const { sheet, end } = onPage()
    sheet.put({}, spot(1), path('A'))
    expect(await painted()).toEqual(['clear', 'fill A'])
    sheet.place([10, -5])
    await Promise.resolve()
    // Twice as many of its own pixels: 20 along and 10 up.
    expect(log.splice(0)).toEqual(['clear 0,0,300,150', 'fill A black nonzero @2,0,0,2,70,16 a1'])
    sheet.place([10, -5])
    expect(await painted()).toEqual([])
    end()
  })

  it('hides a label with no room, and shows it while the pointer is over the copy of it in the drawing', async () => {
    const { sheet, end } = onPage()
    const host = spot(1)
    const marks: Marks = [{ t: 'text', x: 1, y: 2, text: '26.5' }, { t: 'text', x: 3, y: 4, text: '27.0' }]
    const copy = spot(3)
    copyOf.set(copy, marks[0] as Mark)
    host.crowded = [copy]
    sheet.put({}, host, marks)
    expect(await painted()).toEqual(['clear', 'words "27.0"'])
    over({ type: 'pointerover', target: copy })
    expect(await painted()).toEqual(['clear', 'words "26.5"', 'words "27.0"'])
    over({ type: 'pointerout', target: copy })
    expect(await painted()).toEqual(['clear', 'words "27.0"'])
    end()
  })

  it('paints again for a stylesheet’s change only if something on it looks different', async () => {
    const { sheet, end } = onPage()
    sheet.put({}, spot(1), path('A'))
    await painted()
    restyleSheets()
    await Promise.resolve()
    expect(await painted()).toEqual([])
    fill = 'red'
    restyleSheets()
    await Promise.resolve()
    expect(await painted()).toEqual(['clear', 'fill A'])
    end()
  })
})

describe('marks that say the same', () => {
  const inside = (marks: Marks) => (marks[1] as Group).marks
  it('are the same marks, so nothing is painted for them; and a change keeps the ones beside it', () => {
    const [press, later] = [() => {}, () => {}]
    const was: Marks = [{ t: 'path', cls: 'a', d: 'A' }, { t: 'group', marks: [{ t: 'path', d: 'B', press }, false, { t: 'text', x: 1, y: 2, text: ['C', 'D'] }] }]
    const again = structuredClone([was[0]]).concat([{ t: 'group', marks: [{ t: 'path', d: 'B', press: later }, false, { t: 'text', x: 1, y: 2, text: ['C', 'D'] }] }])
    expect(kept(was, again)).toBe(was)
    // Its handler is today's all the same.
    expect((inside(was)[0] as Look).press).toBe(later)
    const moved = kept(was, [{ t: 'path', cls: 'a', d: 'A' }, { t: 'group', marks: [{ t: 'path', d: 'B2', press }, false, { t: 'text', x: 1, y: 2, text: ['C', 'D'] }] }] as Marks)
    expect(moved).not.toBe(was)
    expect(moved[0]).toBe(was[0])
    expect(inside(moved)[2]).toBe(inside(was)[2])
    expect(kept(was, was.slice(0, 1))).toHaveLength(1)
    expect(kept(was, [...was, null])).toHaveLength(3)
  })
})
