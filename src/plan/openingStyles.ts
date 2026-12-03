// The kinds of door and window: how each opens, what it's called in the schedule, its usual
// Australian size, and its plan symbol. A door or window saved before kinds has none: a door is
// then a hinged door and a window is drawn as it always was, so older plans open unchanged.

import type { Vec2 } from '../lib/geom'
import { DOOR_DEFAULT, GARAGE_DOOR_DEFAULT, OPENING_DEFAULT, OPENING_NAMES, WINDOW_DEFAULT, wallLength, type Opening, type OpeningKind, type Plan } from './model'
import { MIN_OPENING } from './openingFit'

export type DoorStyle = 'hinged' | 'sliding' | 'pocket' | 'pocket-double' | 'stacker-2' | 'stacker-3' | 'stacker-4' | 'double' | 'bifold'
export type WindowStyle = 'sliding' | 'awning' | 'double-hung' | 'fixed'
export type OpeningStyle = DoorStyle | WindowStyle

export interface StyleInfo<T extends OpeningStyle = OpeningStyle> {
  id: T
  /** In the Kind list. */
  label: string
  /** In the schedule, the card's heading and the drawings: "Sliding door". */
  name: string
  /** Its usual size (m). */
  size: { width: number; height: number; sill: number }
}

export const DOOR_STYLES: StyleInfo<DoorStyle>[] = [
  { id: 'hinged', label: 'Hinged (swings)', name: OPENING_NAMES.door, size: DOOR_DEFAULT },
  { id: 'sliding', label: 'Sliding (glass slider)', name: 'Sliding door', size: { width: 2.1, height: 2.1, sill: 0 } },
  // A pocket (cavity sliding) door slides into a cavity in the wall beside it; a pair slides into one each side.
  { id: 'pocket', label: 'Pocket (cavity slider)', name: 'Pocket door', size: { width: 0.82, height: 2.04, sill: 0 } },
  { id: 'pocket-double', label: 'Pocket, pair (one each side)', name: 'Pocket door (pair)', size: { width: 1.64, height: 2.04, sill: 0 } },
  // A stacker's panels each run on their own track and stack behind one another at one end.
  { id: 'stacker-2', label: 'Stacker, 2 panels', name: 'Stacker door (2 panels)', size: { width: 2.4, height: 2.1, sill: 0 } },
  { id: 'stacker-3', label: 'Stacker, 3 panels', name: 'Stacker door (3 panels)', size: { width: 3.3, height: 2.1, sill: 0 } },
  { id: 'stacker-4', label: 'Stacker, 4 panels', name: 'Stacker door (4 panels)', size: { width: 4.2, height: 2.1, sill: 0 } },
  { id: 'double', label: 'Double (French doors)', name: 'Double door', size: { width: 1.64, height: 2.04, sill: 0 } },
  { id: 'bifold', label: 'Bifold (folds to one side)', name: 'Bifold door', size: { width: 2.4, height: 2.1, sill: 0 } },
]

export const WINDOW_STYLES: StyleInfo<WindowStyle>[] = [
  { id: 'sliding', label: 'Sliding', name: 'Sliding window', size: { width: 1.81, height: 1.2, sill: 0.9 } },
  { id: 'awning', label: 'Awning (hinged at the top)', name: 'Awning window', size: { width: 0.85, height: 1.2, sill: 0.9 } },
  { id: 'double-hung', label: 'Double-hung (slides up)', name: 'Double-hung window', size: { width: 0.85, height: 1.5, sill: 0.6 } },
  { id: 'fixed', label: 'Fixed (doesn’t open)', name: 'Fixed window', size: { width: 1.2, height: 1.2, sill: 0.9 } },
]

/** The kind a new window is, until another is picked in the project: the commonest. */
export const NEW_WINDOW_STYLE: WindowStyle = 'sliding'

/** The kinds a door or a window comes in; none for a plain opening or a garage door. */
export function stylesFor(kind: OpeningKind): StyleInfo[] {
  return kind === 'door' ? DOOR_STYLES : kind === 'window' ? WINDOW_STYLES : []
}

/**
 * An opening's kind of door or window, when it has one that suits what it is. A door with none
 * (every door drawn before kinds) is hinged; a window with none isn't said to be any kind.
 */
export function openingStyle(o: Pick<Opening, 'kind' | 'style'>): OpeningStyle | undefined {
  const found = stylesFor(o.kind).find(s => s.id === o.style)
  return found?.id ?? (o.kind === 'door' ? 'hinged' : undefined)
}

/** How many panels a stacker door has; 0 for any other kind. */
export const stackerPanels = (style: OpeningStyle | undefined): number => (style?.startsWith('stacker-') ? Number(style.slice('stacker-'.length)) : 0)

/** How many leaves a pocket door has, each sliding into a cavity in the wall beside it; 0 for any other kind. */
export const pocketLeaves = (style: OpeningStyle | undefined): number => (style === 'pocket' ? 1 : style === 'pocket-double' ? 2 : 0)

/** A door kind that slides in its wall (a slider, a pocket door or a stacker): no swing to flip. */
export const slidesInWall = (style: OpeningStyle | undefined) => style === 'sliding' || pocketLeaves(style) > 0 || stackerPanels(style) > 0

/**
 * The wall a pocket door's leaves slide into, as stretches along its wall from the wall's start
 * (m): one leaf's width beside the opening, on its start side (or the far side with flipHinge),
 * or one each side for a pair. Empty for any other kind.
 */
export function pocketSpans(o: Pick<Opening, 'kind' | 'style' | 'offset' | 'width' | 'flipHinge'>): [number, number][] {
  const n = o.kind === 'door' ? pocketLeaves(openingStyle(o)) : 0
  if (!n) return []
  const leaf = o.width / n
  const a = o.offset - o.width / 2
  const b = o.offset + o.width / 2
  const start: [number, number] = [a - leaf, a]
  const end: [number, number] = [b, b + leaf]
  return n === 2 ? [start, end] : [o.flipHinge ? end : start]
}

/** Door kinds that are glass unless the person says otherwise: sliders, stackers, bifolds and French doors. */
const GLASS_DOOR_STYLES: OpeningStyle[] = ['sliding', 'stacker-2', 'stacker-3', 'stacker-4', 'bifold', 'double']

/** A door or garage door is glass (its own tick, else by its kind): it counts towards the glazing in an outside wall. */
export function isGlassDoor(o: Pick<Opening, 'kind' | 'style' | 'glazed'>): boolean {
  if (o.kind !== 'door' && o.kind !== 'garage') return false
  return o.glazed ?? (o.kind === 'door' && GLASS_DOOR_STYLES.includes(openingStyle(o)!))
}

const infoOf = (o: Pick<Opening, 'kind' | 'style'>): StyleInfo | undefined => {
  const id = openingStyle(o)
  return stylesFor(o.kind).find(s => s.id === id)
}

/** What a door or window is called: "Door", "Sliding door", "Awning window", "Garage door". */
export function openingName(o: Pick<Opening, 'kind' | 'style'>): string {
  return infoOf(o)?.name ?? OPENING_NAMES[o.kind]
}

/** The usual size of a kind of door or window: what the tool starts at when the kind is picked. */
export function styleSize(kind: OpeningKind, style: OpeningStyle | undefined): { width: number; height: number; sill: number } | undefined {
  if (style === undefined) return kind === 'window' ? WINDOW_DEFAULT : kind === 'door' ? DOOR_DEFAULT : undefined
  return stylesFor(kind).find(s => s.id === style)?.size
}

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6

/**
 * Change what kind of door or window an opening is. Its size follows to the new kind's usual one
 * while it's still at the old kind's usual size; a size that was typed is the person's own and
 * stays. `undefined` takes a window back to no kind.
 */
export function setOpeningStyle(plan: Plan, id: string, style: OpeningStyle | undefined): Plan {
  const o = plan.openings.find(x => x.id === id)
  if (!o) return plan
  const next = stylesFor(o.kind).find(s => s.id === style)
  if ((style !== undefined && !next) || openingStyle(o) === (next?.id ?? (o.kind === 'door' ? 'hinged' : undefined))) return plan
  const was = styleSize(o.kind, openingStyle(o))
  const usual = !!was && near(o.width, was.width) && near(o.height, was.height) && near(o.sill, was.sill)
  const size = usual ? styleSize(o.kind, next?.id) : undefined
  const { style: _, ...rest } = o
  const changed: Opening = { ...rest, ...(next ? { style: next.id } : {}), ...(size ? { width: size.width, height: size.height, sill: o.kind === 'window' ? size.sill : 0 } : {}) }
  return { ...plan, openings: plan.openings.map(x => (x.id === id ? changed : x)) }
}

type Size = { width: number; height: number; sill: number }

/** Each kind's usual size, as the tools start. */
const KIND_SIZE: Record<OpeningKind, Size> = { door: DOOR_DEFAULT, window: WINDOW_DEFAULT, opening: OPENING_DEFAULT, garage: GARAGE_DOOR_DEFAULT }

/**
 * Change a door to a window, a window to a garage door, and so on. As with a change of style, its
 * size follows to the new kind's usual one (`usual`: the size its tool draws) while it's still at
 * the old kind's usual size (its kind's, its style's, or the size its tool draws); a size that was
 * typed stays. Then its sill, and if that's not enough its height, comes down so its head stays
 * under its wall, `high` above the floor.
 */
export function setOpeningKind(plan: Plan, id: string, kind: OpeningKind, usual: Record<OpeningKind, Size>, high: number): Plan {
  const o = plan.openings.find(x => x.id === id)
  if (!o || o.kind === kind) return plan
  const at = (s: Size | undefined) => !!s && near(o.width, s.width) && near(o.height, s.height) && near(o.sill, s.sill)
  const size = [KIND_SIZE[o.kind], styleSize(o.kind, openingStyle(o)), usual[o.kind]].some(at) ? usual[kind] : { width: o.width, height: o.height, sill: usual.window.sill }
  // To the mm below, so the head never ends up a hair over the wall.
  const down = (x: number) => Math.floor(x * 1000 + 1e-6) / 1000
  let { height } = size
  let sill = kind === 'window' ? size.sill : 0
  if (sill + height > high + 1e-9) sill = Math.max(0, down(high - height))
  if (sill + height > high + 1e-9 && high >= MIN_OPENING) height = down(high - sill)
  const changed: Opening = { ...o, kind, width: size.width, height, sill }
  return { ...plan, openings: plan.openings.map(x => (x.id === id ? changed : x)) }
}

/** A kind's plan symbol: solid lines, and lighter ones (a swing's arc, a sash shown open). */
export interface StyleSymbol {
  lines: Vec2[][]
  light: Vec2[][]
}

/**
 * The plan symbol of a kind of door or window, between its two jambs on the wall's centreline
 * (`p0` nearer the wall's start, `p1` the far one), with `n` the wall's left-hand normal and `ht`
 * half its thickness. Null for a hinged door, a window with no kind, a plain opening and a garage
 * door, which are drawn as they always were.
 */
export function styleSymbol(o: Pick<Opening, 'kind' | 'style' | 'width' | 'flipHinge' | 'flipSwing'>, p0: Vec2, p1: Vec2, n: Vec2, ht: number): StyleSymbol | null {
  const style = openingStyle(o)
  if (!style || (o.kind === 'door' && style === 'hinged')) return null
  const w = o.width
  const d: Vec2 = [(p1[0] - p0[0]) / (w || 1), (p1[1] - p0[1]) / (w || 1)]
  /** A point `along` the opening from its near jamb and `out` to the wall's left. */
  const at = (along: number, out: number): Vec2 => [p0[0] + d[0] * along + n[0] * out, p0[1] + d[1] * along + n[1] * out]
  const jambs: Vec2[][] = [
    [at(0, -ht), at(0, ht)],
    [at(w, -ht), at(w, ht)],
  ]
  if (o.kind === 'window') {
    if (style === 'fixed') return { lines: [...jambs, [at(0, 0), at(w, 0)]], light: [] }
    // Two sashes that pass one another: each a little over half the width, either side of the middle.
    if (style === 'sliding') return { lines: [...jambs, [at(0, ht / 3), at(w * 0.55, ht / 3)], [at(w * 0.45, -ht / 3), at(w, -ht / 3)]], light: [] }
    // The sash pushed out from the frame.
    if (style === 'awning') return { lines: [...jambs, [at(0, 0), at(w, 0)]], light: [[at(0, 0), at(w / 2, ht * 0.9), at(w, 0)]] }
    // Two sashes one over the other, and the stiles where they meet.
    return { lines: [...jambs, [at(0, ht / 3), at(w, ht / 3)], [at(0, -ht / 3), at(w, -ht / 3)], [at(w / 2, -ht / 3), at(w / 2, ht / 3)]], light: [] }
  }
  const side = o.flipSwing ? -1 : 1
  const pockets = pocketLeaves(style)
  if (pockets) {
    // Each leaf drawn shut across the opening, and the cavity it slides into in the wall beside it.
    const leaf = w / pockets
    const t = Math.min(ht / 2, 0.025)
    const cavity = (from: number, to: number): Vec2[] => [at(from, -t), at(to, -t), at(to, t), at(from, t), at(from, -t)]
    const sides = pockets === 2 ? [-1, 1] : [o.flipHinge ? 1 : -1]
    return {
      lines: [...jambs, [at(0, 0), at(w, 0)]],
      light: sides.map(sd => (sd < 0 ? cavity(-leaf, 0) : cavity(w, w + leaf))),
    }
  }
  if (style === 'sliding') {
    // A fixed panel and the one that slides past it, drawn thick in the wall.
    const t = Math.min(ht / 2, 0.04)
    return { lines: [...jambs, [at(0, t), at(w * 0.55, t)], [at(w * 0.45, -t), at(w, -t)]], light: [] }
  }
  const stack = stackerPanels(style)
  if (stack) {
    // Each panel on its own track across the wall, lapping the next, as they stack to one end.
    const t = Math.min(ht * 0.8, 0.03 * stack)
    const p = w / stack
    const lap = Math.min(0.05, p / 8)
    const lines: Vec2[][] = [...jambs]
    for (let i = 0; i < stack; i++) {
      const off = stack === 1 ? 0 : -t + (2 * t * i) / (stack - 1)
      lines.push([at(Math.max(0, i * p - lap), off), at(Math.min(w, (i + 1) * p + lap), off)])
    }
    return { lines, light: [] }
  }
  if (style === 'double') {
    // Two leaves, hinged at each jamb, meeting in the middle.
    const leaf = w / 2
    const arc = (from: number, dir: 1 | -1): Vec2[] => {
      const pts: Vec2[] = []
      for (let i = 0; i <= 12; i++) {
        const a = (Math.PI / 2) * (i / 12)
        pts.push(at(from + dir * Math.sin(a) * leaf, side * (ht + Math.cos(a) * leaf)))
      }
      return pts
    }
    return {
      lines: [
        [at(0, side * ht), at(0, side * (ht + leaf))],
        [at(w, side * ht), at(w, side * (ht + leaf))],
      ],
      light: [arc(0, 1), arc(w, -1)],
    }
  }
  // Bifold: the panels half folded back to the hinge side, as a zigzag, leaving the rest open.
  // Pairs of panels, each no wider than 800 mm.
  const panels = Math.max(2, 2 * Math.ceil(w / 1.6 - 1e-6))
  const len = w / panels
  const zig: Vec2[] = []
  for (let i = 0; i <= panels; i++) {
    const along = (i * len) / 2
    zig.push(at(o.flipHinge ? w - along : along, side * (ht + (i % 2 ? len * 0.866 : 0))))
  }
  return { lines: [...jambs, zig], light: [] }
}

/**
 * What stops a pocket door's leaves sliding into the wall, in words, or null when nothing does:
 * the wall ends before the cavity does, or another door or window is in the way.
 */
export function pocketClash(plan: Plan, o: Opening): string | null {
  const spans = pocketSpans(o)
  const w = plan.walls.find(x => x.id === o.wall)
  if (!spans.length || !w) return null
  const len = wallLength(w)
  const mm = (m: number) => Math.round(m * 1000)
  for (const [a, b] of spans) {
    if (a < -1e-6 || b > len + 1e-6) {
      const short = a < 0 ? -a : b - len
      return `Its wall ends ${mm(short)} mm before the pocket does: a pocket door needs ${mm(b - a)} mm of plain wall beside it to slide into. Move it along the wall, or flip the pocket side.`
    }
    const hit = plan.openings.find(x => x.id !== o.id && x.wall === o.wall && x.offset + x.width / 2 > a + 1e-6 && x.offset - x.width / 2 < b - 1e-6)
    if (hit) return `The ${openingName(hit).toLowerCase()} beside it is where its leaf slides to: a pocket door needs ${mm(b - a)} mm of plain wall beside it. Move one of them, or flip the pocket side.`
  }
  return null
}
