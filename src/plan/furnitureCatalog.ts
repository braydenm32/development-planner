import type { Vec2 } from '../lib/geom'

/**
 * Furniture and fixtures in common Australian sizes. Every drawing is in the item's
 * own frame, in metres: x runs across its width (-w/2 to w/2) and y from its front
 * (-d/2) to its back (+d/2), which is the side that goes against a wall.
 */

/** A line of a plan symbol. Closed parts are filled white so they hide the floor under them. */
export interface SymbolPart {
  pts: Vec2[]
  closed: boolean
  /** Drawn dashed: something overhead (wall cupboards, a roof over), as a plan shows it. Only on open lines. */
  dashed?: boolean
}

/** A block of the 3D shape: a plan outline extruded between two heights above the floor. */
export interface Solid {
  pts: Vec2[]
  z0: number
  z1: number
}

export type FurnitureGroup = 'bedroom' | 'living' | 'dining' | 'kitchen' | 'laundry' | 'bathroom' | 'study' | 'services' | 'outdoor' | 'other'

export const FURNITURE_GROUPS: { id: FurnitureGroup; label: string }[] = [
  { id: 'bedroom', label: 'Bedroom' },
  { id: 'living', label: 'Living' },
  { id: 'dining', label: 'Dining' },
  { id: 'kitchen', label: 'Kitchen' },
  { id: 'laundry', label: 'Laundry' },
  { id: 'bathroom', label: 'Bathroom' },
  { id: 'study', label: 'Study' },
  { id: 'services', label: 'Water, hot water and air' },
  { id: 'outdoor', label: 'Garage and outdoor' },
  { id: 'other', label: 'Anything else' },
]

/** A piece's own settings (a kitchen run's wall cupboards, a shower's screen), by the catalogue's option keys. */
export type FurnitureOptions = Record<string, string | boolean>

/** One of a piece's settings, shown on its card: a tick, or a pick from a short list. */
export interface CatalogOption {
  key: string
  label: string
  /** A pick from these; a tick when missing. */
  choices?: { id: string; label: string }[]
  /** What a piece with nothing set has: older pieces, and a new one. */
  value: string | boolean
}

export interface CatalogItem {
  key: string
  name: string
  group: FurnitureGroup
  /** Width, depth and height (m). */
  size: [number, number, number]
  /** Its back goes against a wall: it snaps flush to a wall face and turns to face the room. */
  wall: boolean
  draw: (w: number, d: number, o: FurnitureOptions) => SymbolPart[]
  /** A short note written on the symbol, as architects do for appliances. */
  code?: string
  /** The 3D shape; one box of the full size when missing. */
  solids?: (w: number, d: number, h: number, o: FurnitureOptions) => Solid[]
  /** Its own settings, shown on its card (src/components/FurniturePanel.tsx). */
  options?: CatalogOption[]
  /** Its usual size with these settings, when they change it (a kitchen run without wall cupboards is lower). */
  sizeFor?: (o: FurnitureOptions) => [number, number, number]
  /**
   * Pieces of one family are kinds of one thing (a round or a slimline tank): its card's Type
   * swaps one for another where it stands. `variant` is its name in that list.
   */
  family?: string
  variant?: string
  /** What its card's header calls it, when it's not a piece of furniture: "Fixture", "Outdoor structure". */
  kindWord?: string
  /** It has a left and a right hand (a corner sofa's return, a bath's tap end), so it can be mirrored. */
  handed?: boolean
  /** Outside on the ground, it can be set in the ground or on a level base (src/plan/groundPieces.ts): how a new one sits. */
  sits?: 'in' | 'above'
}

// ---- drawing helpers ----

const rectPts = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
]
const rect = (x0: number, y0: number, x1: number, y1: number): SymbolPart => ({ pts: rectPts(x0, y0, x1, y1), closed: true })
const line = (...pts: Vec2[]): SymbolPart => ({ pts, closed: false })
/** A dashed line; a dashed outline repeats its first point so it reads as a closed shape. */
const dashed = (...pts: Vec2[]): SymbolPart => ({ pts, closed: false, dashed: true })
const dashedRect = (x0: number, y0: number, x1: number, y1: number): SymbolPart => dashed(...rectPts(x0, y0, x1, y1), [x0, y0])

function roundRect(x0: number, y0: number, x1: number, y1: number, r: number): SymbolPart {
  const rr = Math.max(0, Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2))
  if (rr < 1e-4) return rect(x0, y0, x1, y1)
  const pts: Vec2[] = []
  const corners: [number, number, number][] = [
    [x1 - rr, y0 + rr, -90],
    [x1 - rr, y1 - rr, 0],
    [x0 + rr, y1 - rr, 90],
    [x0 + rr, y0 + rr, 180],
  ]
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= 4; i++) {
      const a = ((a0 + (i * 90) / 4) * Math.PI) / 180
      pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr])
    }
  }
  return { pts, closed: true }
}

const ellipsePts = (cx: number, cy: number, rx: number, ry: number, n = 24): Vec2[] =>
  Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * 2 * Math.PI) * rx, cy + Math.sin((i / n) * 2 * Math.PI) * ry] as Vec2)
const ellipse = (cx: number, cy: number, rx: number, ry: number): SymbolPart => ({ pts: ellipsePts(cx, cy, rx, ry), closed: true })
const circle = (cx: number, cy: number, r: number) => ellipse(cx, cy, r, r)
const outline = (w: number, d: number) => rect(-w / 2, -d / 2, w / 2, d / 2)

const box = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number): Solid => ({ pts: rectPts(x0, y0, x1, y1), z0, z1 })
const fullBox = (w: number, d: number, h: number, z0 = 0) => box(-w / 2, -d / 2, w / 2, d / 2, z0, h)

// ---- the pieces ----

/** A bed: base, headboard and pillows, with the covers turned down. */
function bed(pillows: 1 | 2): Pick<CatalogItem, 'draw' | 'solids'> {
  const head = 0.06
  const pillowDepth = (d: number) => Math.min(0.35, d * 0.18)
  const pillowRects = (w: number, d: number): [number, number, number, number][] => {
    const top = d / 2 - head - 0.05
    const bottom = top - pillowDepth(d)
    if (pillows === 1) return [[-w / 2 + 0.12, bottom, w / 2 - 0.12, top]]
    const pw = (w - 0.2 - 0.08) / 2
    return [
      [-w / 2 + 0.1, bottom, -w / 2 + 0.1 + pw, top],
      [w / 2 - 0.1 - pw, bottom, w / 2 - 0.1, top],
    ]
  }
  return {
    draw: (w, d) => {
      const fold = d / 2 - head - 0.05 - pillowDepth(d) - 0.15
      const corner = Math.min(0.45, w * 0.3)
      return [
        outline(w, d),
        line([-w / 2, d / 2 - head], [w / 2, d / 2 - head]),
        ...pillowRects(w, d).map(([x0, y0, x1, y1]) => roundRect(x0, y0, x1, y1, 0.06)),
        line([-w / 2, fold], [w / 2, fold]),
        line([w / 2 - corner, fold], [w / 2, fold - corner]),
      ]
    },
    solids: (w, d, h) => {
      const base = Math.min(0.5, h)
      return [
        box(-w / 2, -d / 2, w / 2, d / 2 - head, 0, base),
        box(-w / 2, d / 2 - head, w / 2, d / 2, 0, h),
        ...pillowRects(w, d).map(([x0, y0, x1, y1]) => box(x0, y0, x1, y1, base, Math.min(base + 0.1, h))),
      ]
    },
  }
}

/** A sofa or armchair: back, arms and seat cushions. */
function sofa(seats: number): Pick<CatalogItem, 'draw' | 'solids'> {
  const back = (d: number) => Math.min(0.2, d * 0.25)
  const arm = (w: number) => Math.min(0.2, w * 0.15)
  return {
    draw: (w, d) => {
      const b = back(d)
      const a = arm(w)
      const seat = (w - 2 * a) / seats
      return [
        roundRect(-w / 2, -d / 2, w / 2, d / 2, 0.05),
        rect(-w / 2, d / 2 - b, w / 2, d / 2),
        rect(-w / 2, -d / 2, -w / 2 + a, d / 2 - b),
        rect(w / 2 - a, -d / 2, w / 2, d / 2 - b),
        ...Array.from({ length: seats - 1 }, (_, i) => line([-w / 2 + a + (i + 1) * seat, -d / 2], [-w / 2 + a + (i + 1) * seat, d / 2 - b])),
      ]
    },
    solids: (w, d, h) => {
      const b = back(d)
      const a = arm(w)
      const seat = Math.min(0.42, h)
      const arms = Math.min(0.6, h)
      return [
        box(-w / 2 + a, -d / 2, w / 2 - a, d / 2 - b, 0, seat),
        box(-w / 2, d / 2 - b, w / 2, d / 2, 0, h),
        box(-w / 2, -d / 2, -w / 2 + a, d / 2 - b, 0, arms),
        box(w / 2 - a, -d / 2, w / 2, d / 2 - b, 0, arms),
      ]
    },
  }
}

const CHAIR_ZONE = 0.4 // how far dining chairs stand out from the table edge

/** A seat seen from above with its back towards +y. */
function chairAt(cx: number, cy: number, w: number, d: number, turn: 0 | 90 | 180 | 270): SymbolPart[] {
  const t = (turn * Math.PI) / 180
  const c = Math.round(Math.cos(t))
  const s = Math.round(Math.sin(t))
  const tf = (p: SymbolPart): SymbolPart => ({ pts: p.pts.map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c] as Vec2), closed: p.closed })
  return [roundRect(-w / 2, -d / 2, w / 2, d / 2 - 0.06, 0.04), rect(-w / 2, d / 2 - 0.06, w / 2, d / 2)].map(tf)
}

/** A rectangular dining table with chairs along both long sides. */
function diningTable(perSide: number): Pick<CatalogItem, 'draw' | 'solids'> {
  const chairs = (w: number, d: number) => {
    const edge = d / 2 - CHAIR_ZONE
    const cw = Math.min(0.45, w / perSide - 0.1)
    return Array.from({ length: perSide }, (_, i) => -w / 2 + ((i + 0.5) * w) / perSide).flatMap(x => [
      { x, y: edge + CHAIR_ZONE / 2 + 0.01, w: cw, turn: 0 as const },
      { x, y: -edge - CHAIR_ZONE / 2 - 0.01, w: cw, turn: 180 as const },
    ])
  }
  return {
    draw: (w, d) => [
      ...chairs(w, d).flatMap(c => chairAt(c.x, c.y, c.w, CHAIR_ZONE - 0.04, c.turn)),
      rect(-w / 2, -(d / 2 - CHAIR_ZONE), w / 2, d / 2 - CHAIR_ZONE),
    ],
    solids: (w, d, h) => [
      box(-w / 2, -(d / 2 - CHAIR_ZONE), w / 2, d / 2 - CHAIR_ZONE, 0, h),
      ...chairs(w, d).map(c => box(c.x - c.w / 2, c.y - CHAIR_ZONE / 2 + 0.02, c.x + c.w / 2, c.y + CHAIR_ZONE / 2 - 0.02, 0, Math.min(0.45, h))),
    ],
  }
}

/** A round outdoor table with four chairs around it. */
const roundTable: Pick<CatalogItem, 'draw' | 'solids'> = {
  draw: (w, d) => {
    const r = Math.max(0.2, Math.min(w, d) / 2 - CHAIR_ZONE)
    const cw = Math.min(0.45, r)
    const cd = CHAIR_ZONE - 0.04
    return [
      ...chairAt(0, r + cd / 2 + 0.02, cw, cd, 0),
      ...chairAt(0, -r - cd / 2 - 0.02, cw, cd, 180),
      ...chairAt(r + cd / 2 + 0.02, 0, cw, cd, 270),
      ...chairAt(-r - cd / 2 - 0.02, 0, cw, cd, 90),
      circle(0, 0, r),
      circle(0, 0, 0.03),
    ]
  },
  solids: (w, d, h) => {
    const r = Math.max(0.2, Math.min(w, d) / 2 - CHAIR_ZONE)
    const cw = Math.min(0.45, r)
    const seat = Math.min(0.45, h)
    const c = r + CHAIR_ZONE / 2
    const half = CHAIR_ZONE / 2 - 0.03
    return [
      { pts: ellipsePts(0, 0, r, r, 16), z0: 0, z1: h },
      box(-cw / 2, c - half, cw / 2, c + half, 0, seat),
      box(-cw / 2, -c - half, cw / 2, -c + half, 0, seat),
      box(c - half, -cw / 2, c + half, cw / 2, 0, seat),
      box(-c - half, -cw / 2, -c + half, cw / 2, 0, seat),
    ]
  },
}

/** A cabinet with a round bowl or drum and an optional tap at the back. */
const bowl = (w: number, d: number, tap: boolean): SymbolPart[] => [
  outline(w, d),
  roundRect(-w / 2 + 0.06, -d / 2 + 0.06, w / 2 - 0.06, d / 2 - (tap ? 0.12 : 0.06), 0.08),
  ...(tap ? [circle(0, d / 2 - 0.06, 0.025)] : []),
]

/**
 * An L: a run `a` deep along the back (+y) the full width, and a return `b` wide down the left
 * side to the front. Mirroring the piece (Furniture.mirrored) puts the return on the right.
 */
const lPts = (w: number, d: number, a: number, b: number): Vec2[] => [
  [-w / 2, -d / 2],
  [-w / 2 + b, -d / 2],
  [-w / 2 + b, d / 2 - a],
  [w / 2, d / 2 - a],
  [w / 2, d / 2],
  [-w / 2, d / 2],
]

/** A corner sofa: seats along the back and down a return on the left, with a back on both and an arm at the open end. */
const cornerSofa: Pick<CatalogItem, 'draw' | 'solids'> = {
  draw: (w, d) => {
    const seat = Math.min(0.95, w / 2, d / 2)
    const b = Math.min(0.2, seat / 4)
    const a = Math.min(0.2, w / 10)
    const run = w - seat
    const seats = Math.max(1, Math.round((run - a) / 0.75))
    return [
      { pts: lPts(w, d, seat, seat), closed: true },
      rect(-w / 2, d / 2 - b, w / 2, d / 2),
      rect(-w / 2, -d / 2, -w / 2 + b, d / 2 - b),
      rect(w / 2 - a, d / 2 - seat, w / 2, d / 2 - b),
      line([-w / 2 + b, d / 2 - seat], [-w / 2 + seat, d / 2 - seat], [-w / 2 + seat, d / 2 - b]),
      ...Array.from({ length: seats - 1 }, (_, i) => {
        const x = -w / 2 + seat + ((i + 1) * (run - a)) / seats
        return line([x, d / 2 - seat], [x, d / 2 - b])
      }),
    ]
  },
  solids: (w, d, h) => {
    const seat = Math.min(0.95, w / 2, d / 2)
    const b = Math.min(0.2, seat / 4)
    const a = Math.min(0.2, w / 10)
    const sh = Math.min(0.42, h)
    return [
      box(-w / 2 + b, d / 2 - seat, w / 2 - a, d / 2 - b, 0, sh),
      box(-w / 2 + b, -d / 2, -w / 2 + seat, d / 2 - seat, 0, sh),
      box(-w / 2, d / 2 - b, w / 2, d / 2, 0, h),
      box(-w / 2, -d / 2, -w / 2 + b, d / 2 - b, 0, h),
      box(w / 2 - a, d / 2 - seat, w / 2, d / 2 - b, 0, Math.min(0.6, h)),
    ]
  },
}

/** A bench or desk in an L, `run` deep along the back and its return down the left; doors drawn along a bench's front. */
function lBench(run: number, doors: boolean): Pick<CatalogItem, 'draw' | 'solids'> {
  const deep = (w: number, d: number) => Math.min(run, w / 2, d / 2)
  return {
    draw: (w, d) => {
      const a = deep(w, d)
      const parts: SymbolPart[] = [{ pts: lPts(w, d, a, a), closed: true }]
      if (doors) {
        // The kickboard line along the front of each leg, and a door every 600 or so.
        parts.push(line([-w / 2 + a - 0.03, -d / 2], [-w / 2 + a - 0.03, d / 2 - a + 0.03], [w / 2, d / 2 - a + 0.03]))
        const along = Math.max(1, Math.round((w - a) / 0.6))
        for (let i = 1; i < along; i++) parts.push(line([-w / 2 + a + (i * (w - a)) / along, d / 2 - a + 0.03], [-w / 2 + a + (i * (w - a)) / along, d / 2]))
        const down = Math.max(1, Math.round((d - a) / 0.6))
        for (let i = 1; i < down; i++) parts.push(line([-w / 2, -d / 2 + (i * (d - a)) / down], [-w / 2 + a - 0.03, -d / 2 + (i * (d - a)) / down]))
      } else {
        // The desk's corner, where the two tops meet.
        parts.push(line([-w / 2, d / 2 - a], [-w / 2 + a, d / 2 - a]))
      }
      return parts
    },
    solids: (w, d, h) => {
      const a = deep(w, d)
      if (doors) return [box(-w / 2, d / 2 - a, w / 2, d / 2, 0, h), box(-w / 2, -d / 2, -w / 2 + a, d / 2 - a, 0, h)]
      // A desk: its tops on legs at the corners.
      const top = Math.max(0, h - 0.03)
      const leg = 0.05
      return [
        box(-w / 2, d / 2 - a, w / 2, d / 2, top, h),
        box(-w / 2, -d / 2, -w / 2 + a, d / 2 - a, top, h),
        box(w / 2 - leg, d / 2 - a, w / 2, d / 2 - a + leg, 0, top),
        box(-w / 2, -d / 2, -w / 2 + leg, -d / 2 + leg, 0, top),
        box(-w / 2 + a - leg, -d / 2, -w / 2 + a, -d / 2 + leg, 0, top),
        box(-w / 2, d / 2 - leg, -w / 2 + leg, d / 2, 0, top),
      ]
    },
  }
}

// ---- library pieces: kitchens, bathrooms, water and air, outdoor structures ----

/** A tick on the piece's card is on, the setting missing taking the catalogue's own. */
const on = (o: FurnitureOptions, key: string) => o[key] === true

/** Where a kitchen run's sink and cooktop go: a quarter of the way in from each end. */
const runMarks = (w: number) => ({ sink: -w / 4, cook: w / 4, sw: Math.min(0.8, w * 0.3), cw: Math.min(0.6, w * 0.28) })

/** The wall cupboards' depth, front to back (m). */
const OVERHEAD = 0.35

/** A sink's bowls (two when there's room) and its tap at the back, centred at x. */
function sinkMarks(x: number, sw: number, y0: number, y1: number): SymbolPart[] {
  const two = sw >= 0.7
  const bowls: SymbolPart[] = two
    ? [roundRect(x - sw / 2 + 0.03, y0, x - 0.02, y1, 0.04), roundRect(x + 0.02, y0, x + sw / 2 - 0.03, y1, 0.04)]
    : [roundRect(x - sw / 2 + 0.03, y0, x + sw / 2 - 0.03, y1, 0.04)]
  return [rect(x - sw / 2, y0 - 0.03, x + sw / 2, y1 + 0.03), ...bowls, circle(x, y1 + 0.035, 0.02)]
}

/** A cooktop's four burners in its outline, centred at x. */
function cooktopMarks(x: number, cw: number, y0: number, y1: number): SymbolPart[] {
  const r = Math.min(cw, y1 - y0) * 0.13
  const parts = [rect(x - cw / 2, y0, x + cw / 2, y1)]
  for (const dx of [-cw / 4, cw / 4]) for (const f of [0.28, 0.72]) parts.push(circle(x + dx, y0 + (y1 - y0) * f, r))
  return parts
}

/**
 * A straight kitchen run against a wall: base cupboards with a benchtop, a sink and a cooktop
 * marked on it, and wall cupboards over it drawn dashed, as a plan shows what's overhead. Its
 * height is to the top of the wall cupboards, or the benchtop without them.
 */
const kitchenRun: Pick<CatalogItem, 'draw' | 'solids' | 'options' | 'sizeFor'> = {
  options: [
    { key: 'overheads', label: 'Wall cupboards over it', value: true },
    { key: 'sink', label: 'Sink', value: true },
    { key: 'cooktop', label: 'Cooktop (oven under)', value: true },
  ],
  sizeFor: o => [3.6, 0.6, on(o, 'overheads') ? 2.1 : 0.9],
  draw: (w, d, o) => {
    const m = runMarks(w)
    const parts: SymbolPart[] = [outline(w, d), line([-w / 2, -d / 2 + 0.03], [w / 2, -d / 2 + 0.03])]
    // A door every 600 or so, marked at the front.
    const doors = Math.max(1, Math.round(w / 0.6))
    for (let i = 1; i < doors; i++) parts.push(line([-w / 2 + (i * w) / doors, -d / 2], [-w / 2 + (i * w) / doors, -d / 2 + 0.03]))
    const y0 = -d / 2 + 0.1
    const y1 = d / 2 - 0.1
    if (on(o, 'sink') && y1 - y0 > 0.15) parts.push(...sinkMarks(m.sink, m.sw, y0 + 0.03, y1 - 0.06))
    if (on(o, 'cooktop') && y1 - y0 > 0.15) parts.push(...cooktopMarks(m.cook, m.cw, y0, y1))
    if (on(o, 'overheads')) parts.push(dashedRect(-w / 2, d / 2 - Math.min(OVERHEAD, d * 0.6), w / 2, d / 2))
    return parts
  },
  solids: (w, d, h, o) => {
    const m = runMarks(w)
    const top = Math.min(0.9, h)
    const out = [box(-w / 2, -d / 2 + 0.02, w / 2, d / 2, 0, top - 0.03), box(-w / 2, -d / 2, w / 2, d / 2, top - 0.03, top)]
    if (on(o, 'sink') && h > top + 0.25) out.push(box(m.sink - 0.015, d / 2 - 0.09, m.sink + 0.015, d / 2 - 0.06, top, top + 0.25))
    if (on(o, 'cooktop')) out.push(box(m.cook - m.cw / 2, -d / 2 + 0.1, m.cook + m.cw / 2, d / 2 - 0.1, top - 0.01, top))
    if (on(o, 'overheads') && h > top + 0.6) out.push(box(-w / 2, d / 2 - Math.min(OVERHEAD, d * 0.6), w / 2, d / 2, Math.max(top + 0.55, h - 0.72), h))
    return out
  },
}

/** An island's overhang at the front, where stools tuck in (m). */
const islandOverhang = (d: number) => Math.min(0.3, d * 0.3)

/** An island bench: cupboards under its top, the top overhanging at the front, with stools there and a sink if wanted. */
const island: Pick<CatalogItem, 'draw' | 'solids' | 'options'> = {
  options: [
    { key: 'seats', label: 'Seats at the overhang', value: false },
    { key: 'sink', label: 'Sink in it', value: false },
  ],
  draw: (w, d, o) => {
    const ov = islandOverhang(d)
    const parts: SymbolPart[] = [outline(w, d), line([-w / 2, -d / 2 + ov], [w / 2, -d / 2 + ov])]
    if (on(o, 'seats')) for (const x of stoolsAt(w)) parts.push(circle(x, -d / 2 + ov / 2, Math.min(0.16, ov / 2 - 0.01)))
    if (on(o, 'sink') && d - ov > 0.4) parts.push(...sinkMarks(0, Math.min(0.8, w * 0.35), -d / 2 + ov + 0.1, d / 2 - 0.15))
    return parts
  },
  solids: (w, d, h, o) => {
    const ov = islandOverhang(d)
    const top = Math.max(0.02, h - 0.04)
    const out = [box(-w / 2, -d / 2 + ov, w / 2, d / 2, 0, top), box(-w / 2, -d / 2, w / 2, d / 2, top, h)]
    if (on(o, 'seats')) for (const x of stoolsAt(w)) out.push({ pts: ellipsePts(x, -d / 2 + ov / 2, Math.min(0.16, ov / 2 - 0.01), Math.min(0.16, ov / 2 - 0.01), 12), z0: 0, z1: Math.min(0.65, top - 0.05) })
    return out
  },
}

/** Where the stools go along an island: one every 600 or so. */
function stoolsAt(w: number): number[] {
  const n = Math.max(1, Math.floor((w - 0.1) / 0.6))
  return Array.from({ length: n }, (_, i) => -w / 2 + ((i + 0.5) * w) / n)
}

/** A vanity with one or two basins and their taps, standing on the floor or hung on the wall. */
function vanity(basins: 1 | 2): Pick<CatalogItem, 'draw' | 'solids' | 'options'> {
  const at = (w: number) => (basins === 1 ? [0] : [-w / 4, w / 4])
  return {
    options: [{ key: 'wall-hung', label: 'Hung on the wall (floor clear under it)', value: false }],
    draw: (w, d) => [outline(w, d), ...at(w).flatMap(x => [ellipse(x, -0.02, Math.min(0.25, (w / basins) * 0.32), d * 0.3), circle(x, d / 2 - 0.06, 0.025)])],
    solids: (w, d, h, o) => [fullBox(w, d, h, on(o, 'wall-hung') ? Math.max(0, h - 0.5) : 0)],
  }
}

/** A shower's tray with its floor waste, and its glass screen: across the front, the front and one side, or none. */
const shower: Pick<CatalogItem, 'draw' | 'solids' | 'options'> = {
  options: [
    {
      key: 'screen',
      label: 'Screen',
      value: 'front',
      choices: [
        { id: 'front', label: 'Glass across the front' },
        { id: 'corner', label: 'Glass on the front and one side' },
        { id: 'none', label: 'None (walk-in, or a curtain)' },
      ],
    },
  ],
  draw: (w, d, o) => {
    const g = 0.012
    const parts = [outline(w, d), line([-w / 2, -d / 2], [w / 2, d / 2]), line([-w / 2, d / 2], [w / 2, -d / 2]), circle(0, 0, 0.04)]
    if (o.screen === 'front' || o.screen === 'corner') parts.push(rect(-w / 2, -d / 2, w / 2, -d / 2 + g))
    if (o.screen === 'corner') parts.push(rect(-w / 2, -d / 2 + g, -w / 2 + g, d / 2))
    return parts
  },
  solids: (w, d, h, o) => {
    const g = 0.012
    const tray = Math.min(0.05, h)
    // A shower saved before it had a screen is only its tray's height: its screen stands the usual 2 m.
    const top = h < 1 ? 2 : h
    const out = [fullBox(w, d, tray)]
    if (o.screen === 'front' || o.screen === 'corner') out.push(box(-w / 2, -d / 2, w / 2, -d / 2 + g, tray, top))
    if (o.screen === 'corner') out.push(box(-w / 2, -d / 2 + g, -w / 2 + g, d / 2, tray, top))
    return out
  },
}

/** A freestanding bath: a rounded tub on the floor, its waste at one end and a floor mixer at the corner. */
const freestandingBath: Pick<CatalogItem, 'draw' | 'solids'> = {
  draw: (w, d) => {
    const r = Math.min(0.35, d / 2, w / 2)
    return [
      roundRect(-w / 2 + 0.04, -d / 2, w / 2 - 0.04, d / 2, r),
      roundRect(-w / 2 + 0.1, -d / 2 + 0.06, w / 2 - 0.1, d / 2 - 0.06, Math.max(0.05, r - 0.06)),
      circle(-w / 2 + 0.22, 0, 0.03),
      circle(-w / 2 + 0.03, d / 2 - 0.04, 0.025),
    ]
  },
  solids: (w, d, h) => [{ pts: roundRect(-w / 2 + 0.04, -d / 2, w / 2 - 0.04, d / 2, Math.min(0.35, d / 2, w / 2)).pts, z0: 0, z1: h }],
}

/** A laundry bench with its tub at one end and cupboards along the rest. */
const tubBench: Pick<CatalogItem, 'draw' | 'solids'> = {
  draw: (w, d) => {
    const t = Math.min(0.55, w / 2)
    const doors = Math.max(1, Math.round((w - t) / 0.6))
    return [
      outline(w, d),
      ...bowl(t, d, true).slice(1).map(p => ({ ...p, pts: p.pts.map(([x, y]) => [x - w / 2 + t / 2, y] as Vec2) })),
      line([-w / 2 + t, -d / 2], [-w / 2 + t, -d / 2 + 0.03]),
      ...Array.from({ length: doors - 1 }, (_, i) => line([-w / 2 + t + ((i + 1) * (w - t)) / doors, -d / 2], [-w / 2 + t + ((i + 1) * (w - t)) / doors, -d / 2 + 0.03])),
    ]
  },
}

/** Rainwater tanks: what one this size holds, as a share of its outside size. */
export const TANK_FULL = { round: 0.885, slimline: 0.87 } as const

/** A slimline tank: a long rounded box against a wall, its inlet strainer on top. */
const slimlineTank: Pick<CatalogItem, 'draw' | 'solids'> = {
  draw: (w, d) => [roundRect(-w / 2, -d / 2, w / 2, d / 2, Math.min(0.15, d / 3)), circle(-w / 2 + Math.min(0.3, w / 4), 0, Math.min(0.12, d / 4)), line([-w / 2 + 0.1, -d / 2 + 0.06], [w / 2 - 0.1, -d / 2 + 0.06])],
  solids: (w, d, h) => [{ pts: roundRect(-w / 2, -d / 2, w / 2, d / 2, Math.min(0.15, d / 3)).pts, z0: 0, z1: h }],
}

/** A hot water unit: a round cylinder; a heat pump has its fan unit on top, drawn as a fan. */
function hotWater(pump: boolean): Pick<CatalogItem, 'draw' | 'solids'> {
  return {
    draw: (w, d) => {
      const r = Math.min(w, d) / 2
      const parts = [ellipse(0, 0, w / 2, d / 2), circle(0, 0, r * 0.55)]
      if (pump) for (const a of [0, 60, 120]) parts.push(line([Math.cos((a * Math.PI) / 180) * r * 0.5, Math.sin((a * Math.PI) / 180) * r * 0.5], [-Math.cos((a * Math.PI) / 180) * r * 0.5, -Math.sin((a * Math.PI) / 180) * r * 0.5]))
      return parts
    },
    solids: (w, d, h) =>
      pump
        ? [
            { pts: ellipsePts(0, 0, w / 2, d / 2, 16), z0: 0, z1: Math.max(0.1, h - 0.35) },
            { pts: ellipsePts(0, 0, w * 0.46, d * 0.46, 16), z0: Math.max(0.1, h - 0.35), z1: h },
          ]
        : [{ pts: ellipsePts(0, 0, w / 2, d / 2, 16), z0: 0, z1: h }],
  }
}

/** How tall a split system's outdoor unit is itself (m); the piece's height is to its top, so it can stand on brackets. */
const AC_UNIT = 0.55

/** A split system's outdoor unit against an outside wall: its fan and grille, on a pad or on brackets on the wall. */
const acOutdoor: Pick<CatalogItem, 'draw' | 'solids' | 'options' | 'sizeFor'> = {
  options: [
    {
      key: 'mount',
      label: 'Stands',
      value: 'pad',
      choices: [
        { id: 'pad', label: 'On a pad on the ground' },
        { id: 'wall', label: 'On brackets on the wall' },
      ],
    },
  ],
  sizeFor: o => [0.85, 0.32, o.mount === 'wall' ? 1.8 : 0.65],
  draw: (w, d) => {
    const r = Math.min(d * 0.42, w * 0.25)
    const fx = -w / 2 + r + 0.06
    const g0 = fx + r + 0.06
    const bars = Math.max(1, Math.round((w / 2 - 0.04 - g0) / 0.05))
    return [outline(w, d), circle(fx, 0, r), ...Array.from({ length: bars }, (_, i) => line([g0 + i * 0.05, -d / 2 + 0.05], [g0 + i * 0.05, d / 2 - 0.05]))]
  },
  solids: (w, d, h, o) => {
    const unit = Math.min(AC_UNIT, h)
    const out = [fullBox(w, d, h, h - unit)]
    // On the ground it stands on a pad; on the wall, on two brackets from the wall under it.
    if (o.mount === 'wall' && h - unit > 0.05) for (const x of [-w / 2 + 0.1, w / 2 - 0.14]) out.push(box(x, -d / 2, x + 0.04, d / 2, h - unit - 0.05, h - unit))
    else if (h - unit > 0.01) out.push(fullBox(w, d, h - unit))
    return out
  },
}

/** Posts this size square (m), along an outdoor structure's front no more than 4 m apart. */
const POST = 0.09
const postsAlong = (w: number) => {
  const n = Math.max(2, Math.ceil(w / 4 - 1e-6) + 1)
  return Array.from({ length: n }, (_, i) => -w / 2 + (i * (w - POST)) / (n - 1))
}

/**
 * An alfresco: a roof on posts out from the house, its back fixed to the house wall (it snaps to
 * one) and posts along its front. Drawn as a plan draws a roof over, dashed, so the slab or deck
 * under it still shows; the posts are solid.
 */
const alfresco: Pick<CatalogItem, 'draw' | 'solids' | 'options'> = {
  options: [{ key: 'ceiling', label: 'Lined ceiling under the roof', value: true }],
  draw: (w, d) => [dashedRect(-w / 2, -d / 2, w / 2, d / 2), dashed([-w / 2, -d / 2 + POST], [w / 2, -d / 2 + POST]), ...postsAlong(w).map(x => rect(x, -d / 2, x + POST, -d / 2 + POST))],
  solids: (w, d, h) => {
    const beam = Math.max(0, h - 0.3)
    return [
      ...postsAlong(w).map(x => box(x, -d / 2, x + POST, -d / 2 + POST, 0, beam)),
      // The beam along the front, the one fixed to the house, and the roof over them.
      box(-w / 2, -d / 2, w / 2, -d / 2 + POST, beam, h - 0.1),
      box(-w / 2, d / 2 - 0.05, w / 2, d / 2, beam, h - 0.1),
      fullBox(w, d, h, h - 0.1),
    ]
  },
}

/** A pergola: posts, beams and rafters with an open roof (or clear sheets on it), fixed to the house or standing on its own. */
const pergola: Pick<CatalogItem, 'draw' | 'solids' | 'options'> = {
  options: [
    { key: 'attached', label: 'Fixed to the house (no posts at the back)', value: true },
    {
      key: 'cover',
      label: 'Roof',
      value: 'open',
      choices: [
        { id: 'open', label: 'Open, rafters only' },
        { id: 'clear', label: 'Clear roof sheets' },
      ],
    },
  ],
  draw: (w, d, o) => {
    const rafters = Math.max(2, Math.round(w / 0.6))
    const parts: SymbolPart[] = [dashedRect(-w / 2, -d / 2, w / 2, d / 2)]
    for (let i = 1; i < rafters; i++) parts.push(dashed([-w / 2 + (i * w) / rafters, -d / 2], [-w / 2 + (i * w) / rafters, d / 2]))
    for (const x of postsAlong(w)) {
      parts.push(rect(x, -d / 2, x + POST, -d / 2 + POST))
      if (!on(o, 'attached')) parts.push(rect(x, d / 2 - POST, x + POST, d / 2))
    }
    return parts
  },
  solids: (w, d, h, o) => {
    const beam = Math.max(0, h - 0.3)
    const rafters = Math.max(2, Math.round(w / 0.6))
    const out = postsAlong(w).flatMap(x => [box(x, -d / 2, x + POST, -d / 2 + POST, 0, beam), ...(on(o, 'attached') ? [] : [box(x, d / 2 - POST, x + POST, d / 2, 0, beam)])])
    out.push(box(-w / 2, -d / 2, w / 2, -d / 2 + POST, beam, h - 0.15), box(-w / 2, d / 2 - POST, w / 2, d / 2, beam, h - 0.15))
    for (let i = 0; i <= rafters; i++) {
      const x = Math.min(w / 2 - 0.045, -w / 2 + (i * w) / rafters)
      out.push(box(x, -d / 2, x + 0.045, d / 2, h - 0.15, h - (o.cover === 'clear' ? 0.01 : 0)))
    }
    if (o.cover === 'clear') out.push(fullBox(w, d, h, h - 0.01))
    return out
  },
}

/** The catalogue key of the box that stands in for anything. */
export const CUSTOM_BOX = 'box'

const ITEMS: CatalogItem[] = [
  // Bedroom
  { key: 'bed-single', name: 'Single bed', group: 'bedroom', size: [0.92, 1.88, 1], wall: true, ...bed(1) },
  { key: 'bed-king-single', name: 'King single bed', group: 'bedroom', size: [1.07, 2.03, 1], wall: true, ...bed(1) },
  { key: 'bed-double', name: 'Double bed', group: 'bedroom', size: [1.38, 1.88, 1], wall: true, ...bed(2) },
  { key: 'bed-queen', name: 'Queen bed', group: 'bedroom', size: [1.53, 2.03, 1], wall: true, ...bed(2) },
  { key: 'bed-king', name: 'King bed', group: 'bedroom', size: [1.83, 2.03, 1], wall: true, ...bed(2) },
  {
    key: 'bedside',
    name: 'Bedside table',
    group: 'bedroom',
    size: [0.45, 0.4, 0.55],
    wall: true,
    draw: (w, d) => [outline(w, d), circle(0, 0, Math.min(w, d) * 0.25)],
  },
  {
    key: 'wardrobe',
    name: 'Wardrobe',
    group: 'bedroom',
    size: [1.8, 0.6, 2.1],
    wall: true,
    draw: (w, d) => {
      const hangers = Math.max(1, Math.floor((w - 0.2) / 0.25))
      return [
        outline(w, d),
        line([-w / 2 + 0.05, 0.03], [w / 2 - 0.05, 0.03]),
        ...Array.from({ length: hangers }, (_, i) => {
          const x = -w / 2 + 0.1 + ((i + 0.5) * (w - 0.2)) / hangers
          return line([x - 0.06, 0.03 - d * 0.28], [x + 0.06, 0.03 + d * 0.28])
        }),
        line([-w / 2, -d / 2 + 0.04], [0.05, -d / 2 + 0.04]),
        line([-0.05, -d / 2 + 0.08], [w / 2, -d / 2 + 0.08]),
      ]
    },
  },

  // Living
  { key: 'sofa-2', name: '2-seat sofa', group: 'living', size: [1.6, 0.9, 0.85], wall: true, ...sofa(2) },
  { key: 'sofa-3', name: '3-seat sofa', group: 'living', size: [2.1, 0.9, 0.85], wall: true, ...sofa(3) },
  { key: 'sofa-corner', name: 'Corner sofa', group: 'living', size: [2.7, 1.9, 0.85], wall: true, handed: true, ...cornerSofa },
  { key: 'armchair', name: 'Armchair', group: 'living', size: [0.85, 0.85, 0.85], wall: false, ...sofa(1) },
  {
    key: 'coffee-table',
    name: 'Coffee table',
    group: 'living',
    size: [1.2, 0.6, 0.45],
    wall: false,
    draw: (w, d) => [roundRect(-w / 2, -d / 2, w / 2, d / 2, 0.04), roundRect(-w / 2 + 0.06, -d / 2 + 0.06, w / 2 - 0.06, d / 2 - 0.06, 0.02)],
  },
  {
    key: 'tv-unit',
    name: 'TV unit',
    group: 'living',
    size: [1.8, 0.45, 1.2],
    wall: true,
    draw: (w, d) => {
      const tv = Math.min(1.25, w - 0.2) / 2
      return [outline(w, d), rect(-tv, 0.02, tv, 0.08), rect(-0.15, -0.06, 0.15, 0.02)]
    },
    solids: (w, d, h) => {
      const unit = Math.min(0.5, h)
      const tv = Math.min(1.25, w - 0.2) / 2
      return [fullBox(w, d, unit), box(-tv, 0.02, tv, 0.08, unit, h)]
    },
  },

  // Dining: the size is the table with its chairs pulled out (CHAIR_ZONE each side), as it is placed and
  // as its card reads, so the name gives that size too.
  { key: 'dining-4', name: 'Dining table for 4, with chairs (1200 × 1600)', group: 'dining', size: [1.2, 0.8 + 2 * CHAIR_ZONE, 0.75], wall: false, ...diningTable(2) },
  { key: 'dining-6', name: 'Dining table for 6, with chairs (1800 × 1700)', group: 'dining', size: [1.8, 0.9 + 2 * CHAIR_ZONE, 0.75], wall: false, ...diningTable(3) },
  { key: 'dining-8', name: 'Dining table for 8, with chairs (2400 × 1800)', group: 'dining', size: [2.4, 1 + 2 * CHAIR_ZONE, 0.75], wall: false, ...diningTable(4) },

  // Kitchen
  {
    key: 'bench',
    name: 'Bench run (600 deep)',
    group: 'kitchen',
    size: [2.4, 0.6, 0.9],
    wall: true,
    draw: (w, d) => {
      const doors = Math.max(1, Math.round(w / 0.6))
      return [
        outline(w, d),
        line([-w / 2, -d / 2 + 0.03], [w / 2, -d / 2 + 0.03]),
        ...Array.from({ length: doors - 1 }, (_, i) => line([-w / 2 + ((i + 1) * w) / doors, -d / 2 + 0.03], [-w / 2 + ((i + 1) * w) / doors, d / 2])),
      ]
    },
  },
  { key: 'bench-l', name: 'Bench run with a return (L)', group: 'kitchen', size: [3, 2.4, 0.9], wall: true, handed: true, ...lBench(0.6, true) },
  {
    key: 'pantry',
    name: 'Pantry cupboard',
    group: 'kitchen',
    size: [0.9, 0.6, 2.1],
    wall: true,
    code: 'PAN',
    // Two doors across the front, and the shelves behind them.
    draw: (w, d) => [
      outline(w, d),
      line([-w / 2, -d / 2 + 0.04], [w / 2, -d / 2 + 0.04]),
      line([0, -d / 2], [0, -d / 2 + 0.04]),
      line([-w / 2 + 0.03, d / 2 - Math.min(0.35, d * 0.6)], [w / 2 - 0.03, d / 2 - Math.min(0.35, d * 0.6)]),
    ],
  },
  { key: 'island', name: 'Island bench', group: 'kitchen', size: [2.4, 1.1, 0.9], wall: false, ...island },
  { key: 'kitchen-run', name: 'Kitchen run, straight', group: 'kitchen', size: [3.6, 0.6, 2.1], wall: true, handed: true, ...kitchenRun },
  {
    key: 'fridge',
    name: 'Fridge space (900 wide)',
    group: 'kitchen',
    size: [0.9, 0.7, 1.8],
    wall: true,
    code: 'REF',
    draw: (w, d) => [outline(w, d), line([-w / 2, -d / 2 + 0.05], [w / 2, -d / 2 + 0.05]), line([0, -d / 2], [0, -d / 2 + 0.05])],
  },
  {
    key: 'cooktop',
    name: 'Cooktop and oven',
    group: 'kitchen',
    size: [0.9, 0.6, 0.9],
    wall: true,
    draw: (w, d) => {
      const r = Math.min(w, d) * 0.11
      const parts = [outline(w, d)]
      for (const x of [-w * 0.27, w * 0.27]) for (const y of [-d * 0.2, d * 0.2]) parts.push(circle(x, y, r))
      if (w >= 0.85) parts.push(circle(0, 0, r * 1.2))
      return parts
    },
  },
  {
    key: 'sink',
    name: 'Sink',
    group: 'kitchen',
    size: [0.9, 0.6, 0.9],
    wall: true,
    draw: (w, d) => [
      outline(w, d),
      roundRect(-w / 2 + 0.06, -d / 2 + 0.08, -0.03, d / 2 - 0.13, 0.05),
      roundRect(0.03, -d / 2 + 0.08, w / 2 - 0.06, d / 2 - 0.13, 0.05),
      circle(0, d / 2 - 0.07, 0.025),
    ],
  },
  {
    key: 'dishwasher',
    name: 'Dishwasher',
    group: 'kitchen',
    size: [0.6, 0.6, 0.85],
    wall: true,
    code: 'DW',
    draw: (w, d) => [outline(w, d), line([-w / 2, -d / 2 + 0.04], [w / 2, -d / 2 + 0.04])],
  },

  // Laundry
  {
    key: 'washer',
    name: 'Washing machine',
    group: 'laundry',
    size: [0.6, 0.65, 0.85],
    wall: true,
    code: 'WM',
    draw: (w, d) => [outline(w, d), circle(0, 0, Math.min(w, d) * 0.36)],
  },
  {
    key: 'dryer',
    name: 'Dryer',
    group: 'laundry',
    size: [0.6, 0.65, 0.85],
    wall: true,
    code: 'DR',
    draw: (w, d) => [outline(w, d), circle(0, 0, Math.min(w, d) * 0.36)],
  },
  { key: 'tub', name: 'Laundry tub (45 L)', group: 'laundry', size: [0.6, 0.5, 0.9], wall: true, family: 'tub', variant: 'Tub in its own cabinet', draw: (w, d) => bowl(w, d, true) },
  { key: 'tub-bench', name: 'Laundry bench with tub (1200)', group: 'laundry', size: [1.2, 0.6, 0.9], wall: true, handed: true, family: 'tub', variant: 'Tub in a bench with cupboards', ...tubBench },

  // Bathroom
  {
    key: 'toilet',
    name: 'Toilet',
    group: 'bathroom',
    size: [0.4, 0.7, 0.8],
    wall: true,
    draw: (w, d) => {
      const c = Math.min(0.2, d * 0.3)
      const ry = (d - c) / 2
      return [
        ellipse(0, d / 2 - c - ry + 0.02, w * 0.45, ry),
        ellipse(0, d / 2 - c - ry * 1.05 + 0.02, w * 0.3, ry * 0.7),
        roundRect(-w / 2, d / 2 - c, w / 2, d / 2, 0.03),
      ]
    },
    solids: (w, d, h) => {
      const c = Math.min(0.2, d * 0.3)
      return [box(-w / 2, d / 2 - c, w / 2, d / 2, 0, h), { pts: ellipsePts(0, d / 2 - c - (d - c) / 2 + 0.02, w * 0.45, (d - c) / 2, 16), z0: 0, z1: Math.min(0.4, h) }]
    },
  },
  { key: 'vanity', name: 'Vanity, single basin (900)', group: 'bathroom', size: [0.9, 0.46, 0.85], wall: true, family: 'vanity', variant: 'Single basin', ...vanity(1) },
  { key: 'vanity-double', name: 'Vanity, double basin (1500)', group: 'bathroom', size: [1.5, 0.46, 0.85], wall: true, family: 'vanity', variant: 'Double basin', ...vanity(2) },
  { key: 'shower', name: 'Shower (900 × 900)', group: 'bathroom', size: [0.9, 0.9, 2], wall: true, handed: true, family: 'shower', variant: '900 × 900', ...shower },
  { key: 'shower-1200', name: 'Shower (1200 × 900)', group: 'bathroom', size: [1.2, 0.9, 2], wall: true, handed: true, family: 'shower', variant: '1200 × 900', ...shower },
  {
    key: 'bath',
    name: 'Bath, built-in (1700)',
    group: 'bathroom',
    size: [1.7, 0.75, 0.55],
    wall: true,
    handed: true,
    family: 'bath',
    variant: 'Built in',
    draw: (w, d) => [outline(w, d), roundRect(-w / 2 + 0.07, -d / 2 + 0.07, w / 2 - 0.07, d / 2 - 0.07, Math.min(0.22, d * 0.3)), circle(-w / 2 + 0.22, 0, 0.03)],
  },
  { key: 'bath-freestanding', name: 'Bath, freestanding (1600)', group: 'bathroom', size: [1.6, 0.8, 0.6], wall: true, handed: true, family: 'bath', variant: 'Freestanding', ...freestandingBath },

  // Study
  {
    key: 'desk',
    name: 'Desk',
    group: 'study',
    size: [1.5, 0.75, 0.75],
    wall: true,
    draw: (w, d) => [outline(w, d), rect(-Math.min(0.3, w * 0.25), d / 2 - 0.2, Math.min(0.3, w * 0.25), d / 2 - 0.15), rect(-0.22, -d / 2 + 0.12, 0.22, -d / 2 + 0.27)],
  },
  { key: 'desk-l', name: 'Corner desk (L)', group: 'study', size: [1.6, 1.5, 0.75], wall: true, handed: true, ...lBench(0.7, false) },
  {
    // Drawn facing +y, so at the same angle as a desk it sits in front of it facing the desk.
    key: 'desk-chair',
    name: 'Desk chair',
    group: 'study',
    size: [0.6, 0.6, 1],
    wall: false,
    draw: (w, d) => [
      roundRect(-w / 2 + 0.04, -d / 2 + 0.12, w / 2 - 0.04, d / 2 - 0.04, 0.1),
      roundRect(-w / 2 + 0.08, -d / 2, w / 2 - 0.08, -d / 2 + 0.1, 0.04),
      line([-w / 2, -d / 2 + 0.2], [-w / 2, d / 2 - 0.15]),
      line([w / 2, -d / 2 + 0.2], [w / 2, d / 2 - 0.15]),
    ],
    solids: (w, d, h) => [box(-w / 2 + 0.04, -d / 2 + 0.12, w / 2 - 0.04, d / 2 - 0.04, 0, Math.min(0.48, h)), box(-w / 2 + 0.08, -d / 2, w / 2 - 0.08, -d / 2 + 0.1, 0, h)],
  },

  // Garage and outdoor
  {
    // The front of the car is at the front of the item (-y).
    key: 'car',
    name: 'Car (4.9 × 1.9 m)',
    group: 'outdoor',
    size: [1.9, 4.9, 1.5],
    wall: false,
    draw: (w, d) => {
      const at = (f: number) => -d / 2 + f * d
      const side = Math.min(0.18, w * 0.1)
      return [
        roundRect(-w / 2, -d / 2, w / 2, d / 2, Math.min(0.35, w * 0.2)),
        line([-w / 2 + side, at(0.27)], [0, at(0.25)], [w / 2 - side, at(0.27)]),
        roundRect(-w / 2 + side, at(0.38), w / 2 - side, at(0.76), 0.12),
        line([-w / 2 + side, at(0.85)], [0, at(0.87)], [w / 2 - side, at(0.85)]),
        line([-w / 2 + side, at(0.27)], [-w / 2 + side, at(0.85)]),
        line([w / 2 - side, at(0.27)], [w / 2 - side, at(0.85)]),
      ]
    },
    solids: (w, d, h) => {
      const body = Math.min(0.8, h)
      return [fullBox(w, d, body), box(-w / 2 + 0.12, -d / 2 + 0.3 * d, w / 2 - 0.12, -d / 2 + 0.82 * d, body, h)]
    },
  },
  { key: 'outdoor-table', name: 'Outdoor table for 4', group: 'outdoor', size: [1.9, 1.9, 0.75], wall: false, ...roundTable },
  {
    key: 'bbq',
    name: 'BBQ',
    group: 'outdoor',
    size: [1.5, 0.6, 1.1],
    wall: true,
    draw: (w, d) => {
      const g = Math.min(0.45, w * 0.3)
      const bars = Math.max(2, Math.round((2 * g) / 0.08))
      return [
        outline(w, d),
        rect(-g, -d / 2 + 0.06, g, d / 2 - 0.06),
        ...Array.from({ length: bars - 1 }, (_, i) => line([-g + ((i + 1) * 2 * g) / bars, -d / 2 + 0.06], [-g + ((i + 1) * 2 * g) / bars, d / 2 - 0.06])),
      ]
    },
  },

  {
    // A round 5000 L tank on its pad. Outside the house it stands on a level base of its own, or goes in the ground.
    key: 'tank',
    name: 'Rainwater tank, round (5000 L)',
    group: 'outdoor',
    size: [1.85, 1.85, 2.1],
    wall: true,
    sits: 'above',
    code: 'RWT',
    family: 'tank',
    variant: 'Round',
    kindWord: 'Fixture',
    draw: (w, d) => [ellipse(0, 0, w / 2, d / 2), circle(0, 0, Math.min(w, d) * 0.12)],
    solids: (w, d, h) => [{ pts: ellipsePts(0, 0, w / 2, d / 2, 20), z0: 0, z1: h }],
  },
  { key: 'tank-slimline', name: 'Rainwater tank, slimline (3000 L)', group: 'outdoor', size: [2.4, 0.8, 1.8], wall: true, sits: 'above', code: 'RWT', family: 'tank', variant: 'Slimline', kindWord: 'Fixture', ...slimlineTank },
  { key: 'alfresco', name: 'Alfresco roof on posts (4 × 3.5 m)', group: 'outdoor', size: [4, 3.5, 2.85], wall: true, code: 'ALFRESCO', kindWord: 'Outdoor structure', ...alfresco },
  { key: 'pergola', name: 'Pergola (4 × 3 m)', group: 'outdoor', size: [4, 3, 2.7], wall: true, code: 'PERGOLA', kindWord: 'Outdoor structure', ...pergola },

  // Water, hot water and air: what stands against the house outside.
  { key: 'hwu-storage', name: 'Hot water, electric storage (315 L)', group: 'services', size: [0.65, 0.65, 1.75], wall: true, code: 'HWS', family: 'hot-water', variant: 'Electric storage', kindWord: 'Fixture', ...hotWater(false) },
  { key: 'hwu-heat-pump', name: 'Hot water, heat pump (270 L)', group: 'services', size: [0.65, 0.65, 1.95], wall: true, code: 'HP', family: 'hot-water', variant: 'Heat pump', kindWord: 'Fixture', ...hotWater(true) },
  { key: 'ac-outdoor', name: 'Air conditioner outdoor unit (split system)', group: 'services', size: [0.85, 0.32, 0.65], wall: true, code: 'AC', kindWord: 'Fixture', ...acOutdoor },
  {
    // The water inside its coping, with steps down at one end. Outside the house it's dug into the ground (or stands on a base).
    key: 'pool',
    name: 'Swimming pool (7 × 3.5 m)',
    group: 'outdoor',
    size: [7, 3.5, 0.1],
    wall: false,
    handed: true,
    sits: 'in',
    draw: (w, d) => {
      const c = Math.min(0.3, w / 6, d / 6)
      const step = Math.min(0.3, (d - 2 * c) / 4)
      const sw = Math.min(1.2, (w - 2 * c) / 3)
      return [
        outline(w, d),
        rect(-w / 2 + c, -d / 2 + c, w / 2 - c, d / 2 - c),
        ...[1, 2, 3].map(i => line([-w / 2 + c, -d / 2 + c + i * step], [-w / 2 + c + sw, -d / 2 + c + i * step])),
        line([-w / 2 + c + sw, -d / 2 + c], [-w / 2 + c + sw, -d / 2 + c + 3 * step]),
      ]
    },
    solids: (w, d, h) => {
      const c = Math.min(0.3, w / 6, d / 6)
      return [
        box(-w / 2, -d / 2, w / 2, -d / 2 + c, 0, h),
        box(-w / 2, d / 2 - c, w / 2, d / 2, 0, h),
        box(-w / 2, -d / 2 + c, -w / 2 + c, d / 2 - c, 0, h),
        box(w / 2 - c, -d / 2 + c, w / 2, d / 2 - c, 0, h),
        box(-w / 2 + c, -d / 2 + c, w / 2 - c, d / 2 - c, 0, Math.min(0.02, h)),
      ]
    },
  },

  // Anything else: a plain box to name and size, for whatever the catalogue hasn't got (a linen
  // cupboard, a shed). Its name is written on it (see furnitureSymbol in ./furniture).
  {
    key: CUSTOM_BOX,
    name: 'Custom box',
    group: 'other',
    size: [1, 0.6, 0.9],
    wall: true,
    // A double line round it, so it reads as a thing and not a room.
    draw: (w, d) => {
      const t = Math.min(0.03, w / 4, d / 4)
      return [outline(w, d), rect(-w / 2 + t, -d / 2 + t, w / 2 - t, d / 2 - t)]
    },
  },
]

export const CATALOG: readonly CatalogItem[] = ITEMS

const BY_KEY = new Map(ITEMS.map(i => [i.key, i]))

export function catalogItem(key: string): CatalogItem | undefined {
  return BY_KEY.get(key)
}

/** The item's 3D shape in its own frame. */
export function catalogSolids(item: CatalogItem | undefined, w: number, d: number, h: number, o: FurnitureOptions = optionsOf(item)): Solid[] {
  return item?.solids ? item.solids(w, d, h, o) : [fullBox(w, d, h)]
}

/** A piece's settings: its own, with the catalogue's for any it hasn't got (or that aren't one of the choices). */
export function optionsOf(item: CatalogItem | undefined, own?: FurnitureOptions): FurnitureOptions {
  const out: FurnitureOptions = {}
  for (const o of item?.options ?? []) {
    const v = own?.[o.key]
    out[o.key] = o.choices ? (o.choices.some(c => c.id === v) ? v! : o.value) : typeof v === 'boolean' ? v : o.value
  }
  return out
}

/** A piece's usual size with these settings. */
export const usualSize = (item: CatalogItem, o: FurnitureOptions = optionsOf(item)): [number, number, number] => item.sizeFor?.(o) ?? item.size

/** The other kinds of the piece's family, itself among them, in catalogue order; none for a piece of no family. */
export const familyOf = (item: CatalogItem | undefined): CatalogItem[] => (item?.family ? ITEMS.filter(i => i.family === item.family) : [])

/** The item's plan symbol in its own frame; a plain box for an item the catalog no longer has. */
export function catalogSymbol(item: CatalogItem | undefined, w: number, d: number, o: FurnitureOptions = optionsOf(item)): SymbolPart[] {
  return item ? item.draw(w, d, o) : [outline(w, d), line([-w / 2, -d / 2], [w / 2, d / 2])]
}
