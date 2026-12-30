// A layer's marks on a canvas (src/plancanvas/paint.ts), read back from a stand-in that writes down
// what it is asked to draw. How it looks beside the SVG is compared in a browser, by
// scripts/plan-canvas.mjs; here are the rules it follows.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { inkFrom, inksIn, kindOf, type Ink, type Inks } from '../ink'
import { paintPicture } from '../paint'
import type { Marks } from '../picture'
import { sharpness, sheetOn } from '../sheet'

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
function paper(log: string[], name = '') {
  let state = { globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', clips: 0, m: [1, 0, 0, 1, 0, 0] as number[] }
  const saved: (typeof state)[] = []
  const at = () => `@${state.m.map(n => +n.toFixed(3)).join(',')}${state.clips ? ` cut${state.clips}` : ''} a${+state.globalAlpha.toFixed(3)}`
  const ctx = {
    canvas: { name },
    save: () => saved.push({ ...state }),
    restore: () => (state = saved.pop()!),
    setTransform: (...m: number[]) => (state.m = m),
    clearRect: () => log.push(`${name}clear`),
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
const styled = (by: Record<string, Partial<Ink>>): Inks => ({ meet() {}, forget() {}, of: k => ink(by[k.look.cls ?? '']) })

function draw(marks: Marks, by: Record<string, Partial<Ink>> = {}, base: [number, number, number, number, number, number] = [1, 0, 0, 1, 0, 0]) {
  const log: string[] = []
  const photos: Record<string, unknown> = { 'in.png': { name: 'in' } }
  paintPicture({ ctx: paper(log), base, view: { x: 0, y: 0, w: 20, h: 10 }, inks: styled(by), photo: h => (photos[h] as CanvasImageSource) ?? null, aside: n => paper(log, `aside${n} `) }, marks)
  return log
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

  it('a hatch is lines across what shows, cut to the shape, half as wide as an SVG pattern’s are written', () => {
    const hatch = { t: 'hatch' as const, id: 'h', gap: 10, ground: 'cream', ink: 'brown', width: 2 }
    const out = draw([{ t: 'defs', items: [hatch] }, { t: 'path', cls: 'h', d: 'A' }], { h: { fill: 'url(#h)' } })
    expect(out).toEqual(['fill A cream nonzero @1,0,0,1,0,0 a1', 'stroke M0.5 0L0.5 10M10.5 0L10.5 10M20.5 0L20.5 10 brown 1 @1,0,0,1,0,0 cut1 a1'])
    // A name nothing has draws nothing, as in SVG.
    expect(draw([{ t: 'path', cls: 'h', d: 'A' }], { h: { fill: 'url(#gone)' } })).toEqual([])
    // A + is two lines, each laid on by itself.
    const plus = draw([{ t: 'defs', items: [{ ...hatch, id: 'p', ground: undefined, gap: 20, mark: 'plus', arm: 3, opacity: 0.5 }] }, { t: 'path', cls: 'p', d: 'A' }], { p: { fill: 'url(#p)' } })
    expect(plus).toEqual(['stroke M7 10L13 10M27 10L33 10 brown 2 @1,0,0,1,0,0 cut1 a0.5', 'stroke M10 7L10 13M30 7L30 13 brown 2 @1,0,0,1,0,0 cut1 a0.5'])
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
    inks.forget()
    inks.meet(marks)
    expect(made).toBe(9)
  })
})

describe('a sheet', () => {
  it('is as sharp as the screen until the canvas would be too big for an older iPad to show', () => {
    expect(sharpness(1440, 900, 2)).toBe(2)
    const s = sharpness(3840, 2160, 2)
    expect(s).toBeLessThan(2)
    expect(3840 * s * 2160 * s).toBeLessThanOrEqual(4096 * 4096 + 1)
  })

  it('paints its layers in order, once for what changes together, before the page is drawn, and holds no memory with nothing on it', async () => {
    const heard = { addEventListener() {}, removeEventListener() {} }
    const log: string[] = []
    vi.stubGlobal('window', { ...heard, devicePixelRatio: 2 })
    vi.stubGlobal('document', { documentElement: {}, body: {}, fonts: heard })
    vi.stubGlobal('matchMedia', () => heard)
    vi.stubGlobal('MutationObserver', class { observe() {} disconnect() {} })
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: (p: string) => (p === 'fill' ? 'black' : '') }))
    const element = (): Record<string, unknown> => ({ setAttribute() {}, appendChild() {}, remove() {} })
    const host = { ...element(), ownerDocument: { createElementNS: element }, parentElement: null } as unknown as Element
    // At rest a drawing has a margin all round, and its zero is that far in.
    const canvas = { clientWidth: 150, clientHeight: 75, width: 300, height: 150, dataset: { glide: '100x50' }, getContext: () => ctx } as unknown as HTMLCanvasElement
    const ctx = paper(log)
    const stage = {} as Element
    const sheet = sheetOn(stage, 'live')
    expect(sheetOn(stage, 'live')).toBe(sheet)
    const end = sheet.mount(canvas)
    const [over, under] = [{}, {}]
    sheet.put(over, host, 20, [{ t: 'path', d: 'OVER' }])
    sheet.put(under, host, 10, [{ t: 'path', d: 'UNDER' }])
    expect(log).toEqual([])
    await Promise.resolve()
    expect(log).toEqual(['clear', 'fill UNDER black nonzero @2,0,0,2,50,26 a1', 'fill OVER black nonzero @2,0,0,2,50,26 a1'])
    expect([canvas.width, canvas.height]).toEqual([300, 150])
    sheet.take(over)
    sheet.take(under)
    await Promise.resolve()
    expect([canvas.width, canvas.height]).toEqual([1, 1])
    end()
  })
})
