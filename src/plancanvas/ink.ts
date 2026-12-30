// The stylesheets, read for a canvas: what colour, line and type each mark of a picture has. The mark
// is put in the drawing as the element it would be as SVG, unseen, in the same place and groups, and
// the browser says what its rules come to there: variables, the app's own overrides, a tool's class
// on the drawing, a rule for a narrow window. So there is no second list of colours to keep in step.
//
// Asking costs the browser a pass over the styles, so each kind of mark is asked about once and
// remembered, for every layer in the same place, and all the new ones of a picture are asked about together.

import { whole, type Hatch, type Look, type Marks, type Seen } from './picture'

/** How a mark is drawn, as the stylesheets have it. */
export interface Ink {
  /** Colours as CSS writes them; null for none; `url(#id)` for a hatch. */
  fill: string | null
  fillOpacity: number
  rule: CanvasFillRule
  stroke: string | null
  strokeOpacity: number
  width: number
  dash: number[]
  dashFrom: number
  cap: CanvasLineCap
  join: CanvasLineJoin
  miter: number
  /** Its lines keep their width on the screen however the group is scaled (vector-effect). */
  keepsWidth: boolean
  /** The line goes under the fill: a halo round words. */
  strokeFirst: boolean
  opacity: number
  hidden: boolean
  font: string
  fontSize: number
  spacing: string
  /** Set in capitals, or in small letters, whatever was written (text-transform). */
  letters: string
  anchor: string
  baseline: string
}

const TAG: Record<Seen['t'], string> = { path: 'path', line: 'line', circle: 'circle', rect: 'rect', text: 'text', picture: 'image', group: 'g' }
/** The settings of a mark as SVG spells them. */
const ATTR: Record<string, string> = {
  fill: 'fill',
  fillOpacity: 'fill-opacity',
  fillRule: 'fill-rule',
  stroke: 'stroke',
  strokeWidth: 'stroke-width',
  strokeOpacity: 'stroke-opacity',
  strokeLinecap: 'stroke-linecap',
  strokeDasharray: 'stroke-dasharray',
  opacity: 'opacity',
  visibility: 'visibility',
}
const dashed = (name: string) => (name.startsWith('--') ? name : name.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`))
/** A number in an inline style is px, but for the ones that are bare numbers. */
const BARE = /^(--|opacity$|fill-opacity$|stroke-opacity$|stroke-width$|stroke-miterlimit$|font-weight$)/

const number = (v: string, or: number) => {
  const n = Number.parseFloat(v)
  return Number.isFinite(n) ? n : or
}
const colour = (v: string) => (!v || v === 'none' ? null : v.startsWith('url(') ? `url(#${/#([^"')]+)/.exec(v)?.[1] ?? ''})` : v)

/** A mark's ink from its computed style. */
export function inkFrom(get: (property: string) => string): Ink {
  const dash = get('stroke-dasharray')
  const size = number(get('font-size'), 12)
  return {
    fill: colour(get('fill')),
    fillOpacity: number(get('fill-opacity'), 1),
    rule: get('fill-rule') === 'evenodd' ? 'evenodd' : 'nonzero',
    stroke: colour(get('stroke')),
    strokeOpacity: number(get('stroke-opacity'), 1),
    width: number(get('stroke-width'), 1),
    dash: !dash || dash === 'none' ? [] : dash.split(/[\s,]+/).map(d => number(d, 0)),
    dashFrom: number(get('stroke-dashoffset'), 0),
    cap: (get('stroke-linecap') || 'butt') as CanvasLineCap,
    join: (get('stroke-linejoin') || 'miter') as CanvasLineJoin,
    miter: number(get('stroke-miterlimit'), 4),
    keepsWidth: get('vector-effect') === 'non-scaling-stroke',
    strokeFirst: /^stroke/.test(get('paint-order')),
    opacity: number(get('opacity'), 1),
    hidden: get('display') === 'none' || get('visibility') === 'hidden',
    font: `${get('font-style') || 'normal'} ${get('font-weight') || '400'} ${size}px ${get('font-family') || 'sans-serif'}`,
    fontSize: size,
    spacing: get('letter-spacing') === 'normal' ? '0px' : get('letter-spacing') || '0px',
    letters: get('text-transform') || 'none',
    anchor: get('text-anchor') || 'start',
    baseline: get('dominant-baseline') || 'auto',
  }
}

/** One kind of mark in its place: what it is made of there, and what it is remembered by. */
export interface Kind {
  key: string
  /** The group it is in; null straight in the layer. */
  in: Kind | null
  tag: string
  look: Look
}

/** Each mark's own part of what it is remembered by, worked out once. */
const written = new WeakMap<object, string>()
function part(m: Seen): string {
  let s = written.get(m)
  if (s === undefined) {
    const words = m.t === 'text' ? `${m.anchor ?? ''},${m.baseline ?? ''}` : ''
    s = `${TAG[m.t]}.${m.cls ?? ''}|${m.paint ? JSON.stringify(m.paint) : ''}|${m.style ? JSON.stringify(m.style) : ''}|${words}`
    written.set(m, s)
  }
  return s
}

export const kindOf = (m: Seen, group: Kind | null): Kind => ({
  key: `${group ? `${group.key} > ` : ''}${part(m)}`,
  in: group,
  tag: TAG[m.t],
  look: m.t === 'text' ? { ...m, paint: { ...m.paint, ...({ anchor: m.anchor, baseline: m.baseline } as object) } } : m,
})

/** The lines of a hatch whose colour is in the stylesheets, as SVG has them: a path of that class, where the hatch is named. */
export const hatchKind = (h: Hatch, group: Kind | null): Kind => kindOf({ t: 'path', cls: h.cls, d: '' }, group)

/** Past this many kinds remembered (a width in metres is a new kind at every zoom), they are forgotten and asked again. */
const MOST = 3000

export interface Inks {
  /** Ask about every kind of mark in a picture not met before. */
  meet: (marks: Marks) => void
  of: (kind: Kind) => Ink
  /** The stylesheets may come to something else now (a theme, a window size, a tool's class): read them again for a picture, and say whether anything in it looks different. */
  again: (marks: Marks) => boolean
}

/** What has been asked so far on a sheet, by where the layer that asked stands (`placeOf`): a layer put in the same place is the same to look at. */
export type Asked = Map<string, Map<string, Ink>>

/**
 * The classes above a layer: a tool picked or a panel's state can change what its rules come to. What a
 * drag carries on the top sheet (planedit/Carried.tsx) has the looks it had in the plan's drawing, and
 * counts as there: so it needn't be asked about just as the drag starts.
 */
function placeOf(host: Element): string {
  let s = ''
  for (let el = host.parentElement; el; el = el.parentElement) {
    let cls = el.getAttribute('class') ?? ''
    if (cls.startsWith('carried')) continue
    if (cls.startsWith('plan-over')) cls = el.parentElement?.querySelector(':scope > .plan-svg')?.getAttribute('class') ?? cls
    if (cls) s += `${cls}|`
  }
  return s
}

/** Reads inks for a layer whose SVG goes in `host`. `sheets`: what its sheet has asked, which the sheet clears before it has its layers ask `again`. */
export function inksIn(host: Element, sheets?: Asked): Inks {
  const asked: Asked = sheets ?? new Map()
  let known = new Map<string, Ink>()
  let place = ''
  const here = () => {
    let of = asked.get(place)
    if (!of || of.size > MOST) asked.set(place, (of = new Map()))
    return of
  }
  const ask = (kinds: Map<string, Kind>) => {
    const doc = host.ownerDocument
    const ns = 'http://www.w3.org/2000/svg'
    // (Elements in something that isn't displayed still have their styles worked out.)
    const box = doc.createElementNS(ns, 'g')
    box.setAttribute('style', 'display: none; visibility: visible')
    const made = new Map<string, Element>()
    const make = (k: Kind): Element => {
      let el = made.get(k.key)
      if (el) return el
      el = doc.createElementNS(ns, k.tag)
      if (k.look.cls) el.setAttribute('class', k.look.cls)
      for (const [name, v] of Object.entries(k.look.paint ?? {})) if (v !== undefined) el.setAttribute(name === 'anchor' ? 'text-anchor' : name === 'baseline' ? 'dominant-baseline' : ATTR[name], String(v))
      const style = Object.entries(k.look.style ?? {}).filter(([, v]) => v !== undefined && v !== null)
      if (style.length) el.setAttribute('style', style.map(([name, v]) => `${dashed(name)}: ${typeof v === 'number' && !BARE.test(dashed(name)) ? `${v}px` : v}`).join('; '))
      ;(k.in ? make(k.in) : box).appendChild(el)
      made.set(k.key, el)
      return el
    }
    for (const k of kinds.values()) make(k)
    host.appendChild(box)
    for (const [key, el] of made) {
      if (known.has(key)) continue
      const cs = getComputedStyle(el)
      const ink = inkFrom(p => cs.getPropertyValue(p))
      known.set(key, ink)
      here().set(key, ink)
    }
    box.remove()
  }
  const note = (k: Kind, out: Map<string, Kind>) => {
    if (known.has(k.key)) return
    const ink = here().get(k.key)
    if (ink) known.set(k.key, ink)
    else out.set(k.key, k)
  }
  const gather = (marks: Marks, group: Kind | null, out: Map<string, Kind>) => {
    for (const m of marks) {
      if (!m) continue
      if (m.t === 'defs') {
        for (const h of m.items) if (h.t === 'hatch' && h.cls) note(hatchKind(h, group), out)
        continue
      }
      if (m.t === 'faded') {
        gather([whole(m)], group, out)
        continue
      }
      const k = kindOf(m, group)
      note(k, out)
      if (m.t === 'group') gather(m.marks, k, out)
    }
    return out
  }
  const meet = (marks: Marks) => {
    const now = placeOf(host)
    if (now !== place || known.size > MOST) known.clear()
    place = now
    const fresh = gather(marks, null, new Map())
    if (fresh.size) ask(fresh)
  }
  return {
    meet,
    of: k => known.get(k.key)!,
    again(marks) {
      const was = known
      if (!sheets) asked.clear()
      known = new Map()
      meet(marks)
      return [...known].some(([key, ink]) => JSON.stringify(ink) !== JSON.stringify(was.get(key)))
    },
  }
}
