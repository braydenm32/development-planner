// Minimal DXF reader covering what survey exports use: LWPOLYLINE, POLYLINE (2D and 3D),
// LINE, POINT, TEXT/MTEXT, 3DFACE, CIRCLE, ARC, and block INSERTs with their attributes
// (surveyors draw trees, pits and poles as blocks) in the ENTITIES section.

export type Vec3 = [number, number, number]

export type DxfEntity =
  | { kind: 'polyline'; layer: string; points: Vec3[]; closed: boolean }
  | { kind: 'point'; layer: string; p: Vec3 }
  | { kind: 'text'; layer: string; p: Vec3; text: string }
  | { kind: 'face'; layer: string; points: Vec3[] }
  | { kind: 'circle'; layer: string; p: Vec3; r: number }
  | {
      kind: 'insert'
      layer: string
      p: Vec3
      /** Name of the block drawn here, e.g. "TREE". */
      block: string
      /** Attribute values by tag, e.g. { TRUNK: '0.3', HEIGHT: '8' }. */
      attribs: Record<string, string>
      /** X scale of the insert. */
      scale: number
      /** Furthest the block's own drawing reaches from its base point, times the scale (0 if unknown). */
      radius: number
    }

export interface DxfDocument {
  entities: DxfEntity[]
  /** Multiplier that converts drawing units to metres. */
  unitScale: number
  /** Entity types we saw but don't import, with counts. */
  skipped: Record<string, number>
  /** The file has no end marker, so it probably stops part way (a few programs leave it out of whole files). */
  cutShort?: boolean
}

/**
 * A DXF the planner can't read, said plainly. The fix is a file from the surveyor in a form it does
 * read, so where this shows, a request to send them is offered beside it (src/safety/files.ts).
 */
export class DxfError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DxfError'
  }
}

/** What to say of a file with no end marker. */
export const CUT_SHORT = 'This file stops part way. Ask for it again.'

/** How a binary DXF starts: it holds the same drawing, packed in a form only CAD programs read. */
const BINARY_DXF = 'AutoCAD Binary DXF'

type Pair = [number, string]
type Group = { type: string; pairs: Pair[] }

// $INSUNITS codes -> metres
const UNIT_SCALE: Record<number, number> = {
  1: 0.0254, // inches
  2: 0.3048, // feet
  4: 0.001, // mm
  5: 0.01, // cm
  6: 1, // m
  14: 0.1, // dm
}

/** What each unit is called, where the file says one other than metres. */
const UNIT_NAME: Record<number, string> = { 1: 'inches', 2: 'feet', 4: 'millimetres', 5: 'centimetres', 14: 'decimetres' }

/** The header's unit setting: the text before its code, and the code. */
const UNIT_SETTING = /(\$INSUNITS[ \t]*(?:\r\n|\r|\n)[ \t]*70[ \t]*(?:\r\n|\r|\n)[ \t]*)(\d+)/

/** What a DXF says it's drawn in when that isn't metres ("millimetres"); null for metres, or when it doesn't say. */
export function markedUnit(text: string): string | null {
  // Looked for first as plain text: the pattern is only tried on the few characters after it.
  const at = text.indexOf('$INSUNITS')
  const m = at < 0 ? null : UNIT_SETTING.exec(text.slice(at, at + 80))
  return m ? (UNIT_NAME[Number(m[2])] ?? null) : null
}

/** The same DXF marked as drawn in metres. Only the setting changes, so it reads the same everywhere it's opened. */
export function markedMetres(text: string): string {
  const at = text.indexOf('$INSUNITS')
  return at < 0 ? text : text.slice(0, at) + text.slice(at, at + 80).replace(UNIT_SETTING, (_, before: string) => `${before}6`) + text.slice(at + 80)
}

/** The next line of `text` from `at`: its start and end (without the line break), and where the next one starts. */
function nextLine(text: string, at: number): [number, number, number] {
  let end = text.indexOf('\n', at)
  if (end < 0) end = text.length
  const stop = end > at && text.charCodeAt(end - 1) === 13 ? end - 1 : end
  return [at, stop, end + 1]
}

const isSpace = (c: number) => c === 32 || c === 9

/** The line between `a` and `b`, without the spaces round it. */
function trimmed(text: string, a: number, b: number): string {
  while (a < b && isSpace(text.charCodeAt(a))) a++
  while (b > a && isSpace(text.charCodeAt(b - 1))) b--
  return text.slice(a, b)
}

/**
 * The file as code / value pairs. Read straight along the text, line by line, without splitting
 * it into lines first: a large survey (tens of megabytes) needs a fraction of the memory.
 */
function readPairs(text: string): Pair[] {
  if (text.slice(0, 64).includes(BINARY_DXF))
    throw new DxfError('This DXF is saved in binary form, which the planner can’t read. Ask your surveyor for an ASCII DXF, or save it as one from a CAD program.')
  // Old Macs' lone \r between lines: made \n, so each line ends the same way.
  if (text.indexOf('\n') < 0 && text.indexOf('\r') >= 0) text = text.replace(/\r/g, '\n')
  const pairs: Pair[] = []
  let at = 0
  let line = 0
  while (at < text.length) {
    const [a, b, next] = nextLine(text, at)
    if (next > text.length) break // a code with no value after it
    const [c, d, after] = nextLine(text, next)
    let code = 0
    let digits = 0
    let neg = false
    let k = a
    while (k < b && isSpace(text.charCodeAt(k))) k++
    if (text.charCodeAt(k) === 45) {
      neg = true
      k++
    }
    for (; k < b; k++) {
      const ch = text.charCodeAt(k)
      if (ch < 48 || ch > 57) break
      code = code * 10 + (ch - 48)
      digits++
    }
    if (!digits) {
      // Where it went wrong is no help to the person, but is to whoever looks at the file.
      throw new DxfError(`This file doesn’t read as a DXF (it goes wrong at line ${line + 1}). It may be damaged, or saved in a form the planner can’t read. Ask your surveyor to send it again as an ASCII DXF.`)
    }
    const value = trimmed(text, c, d)
    pairs.push([neg ? -code : code, value])
    // Nothing after the end marker is read: some files end with a blank line or two.
    if (code === 0 && value === 'EOF') break
    at = after
    line += 2
  }
  return pairs
}

function num(v: string): number {
  const n = parseFloat(v)
  return Number.isFinite(n) ? n : 0
}

function first(g: Group, code: number): string | undefined {
  return g.pairs.find(p => p[0] === code)?.[1]
}

function firstNum(g: Group, code: number, fallback = 0): number {
  const v = first(g, code)
  return v === undefined ? fallback : num(v)
}

function pointAt(g: Group, xCode: number): Vec3 {
  return [firstNum(g, xCode), firstNum(g, xCode + 10), firstNum(g, xCode + 20)]
}

type Turn = (p: Vec3) => Vec3

/**
 * Flat entities (LWPOLYLINE, 2D POLYLINE, CIRCLE, ARC, TEXT, INSERT) are written in their own
 * coordinates, set by their extrusion direction (codes 210, 220, 230): the map from those to the
 * drawing's, or null for the usual straight up, where they are the same. One mirrored in CAD points
 * straight down, so its x and z change sign; any other direction uses the DXF's arbitrary axis rule.
 */
function ownToDrawing(g: Group): Turn | null {
  // One look along the entity's codes, not three: a long polyline has thousands.
  const n: Vec3 = [0, 0, 1]
  const seen = [false, false, false]
  for (const [code, v] of g.pairs) {
    const k = (code - 210) / 10
    if ((k === 0 || k === 1 || k === 2) && !seen[k]) {
      n[k] = num(v)
      seen[k] = true
    }
  }
  const len = Math.hypot(...n)
  if (!len || (n[0] === 0 && n[1] === 0 && n[2] > 0)) return null
  if (n[0] === 0 && n[1] === 0) return p => [-p[0], p[1], -p[2]]
  const unit = (v: Vec3): Vec3 => {
    const l = Math.hypot(...v)
    return [v[0] / l, v[1] / l, v[2] / l]
  }
  const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const z = unit(n)
  const x = unit(Math.abs(z[0]) < 1 / 64 && Math.abs(z[1]) < 1 / 64 ? cross([0, 1, 0], z) : cross([0, 0, 1], z))
  const y = unit(cross(z, x))
  return p => [p[0] * x[0] + p[1] * y[0] + p[2] * z[0], p[0] * x[1] + p[1] * y[1] + p[2] * z[1], p[0] * x[2] + p[1] * y[2] + p[2] * z[2]]
}

/** The entity's point at `xCode`, in the drawing's coordinates (see ownToDrawing). */
function ownPointAt(g: Group, xCode: number): Vec3 {
  const p = pointAt(g, xCode)
  return ownToDrawing(g)?.(p) ?? p
}

/** Split a section's pairs into entity groups, each starting at a code-0 pair. */
function groupEntities(pairs: Pair[]): Group[] {
  const groups: Group[] = []
  let cur: Group | null = null
  for (const p of pairs) {
    if (p[0] === 0) {
      cur = { type: p[1], pairs: [] }
      groups.push(cur)
    } else if (cur) {
      cur.pairs.push(p)
    }
  }
  return groups
}

function findSection(pairs: Pair[], name: string): Pair[] | null {
  for (let i = 0; i < pairs.length - 1; i++) {
    if (pairs[i][0] === 0 && pairs[i][1] === 'SECTION' && pairs[i + 1][0] === 2 && pairs[i + 1][1] === name) {
      let j = i + 2
      while (j < pairs.length && !(pairs[j][0] === 0 && pairs[j][1] === 'ENDSEC')) j++
      return pairs.slice(i + 2, j)
    }
  }
  return null
}

function readUnitScale(pairs: Pair[]): number {
  const header = findSection(pairs, 'HEADER')
  if (!header) return 1
  for (let i = 0; i < header.length - 1; i++) {
    if (header[i][0] === 9 && header[i][1] === '$INSUNITS') {
      const code = parseInt(header[i + 1][1], 10)
      return UNIT_SCALE[code] ?? 1
    }
  }
  return 1
}

function lwpolyline(g: Group): DxfEntity {
  const layer = first(g, 8) ?? '0'
  const elevation = firstNum(g, 38)
  const flags = firstNum(g, 70)
  const closed = (flags & 1) === 1
  const points: Vec3[] = []
  const bulges: number[] = []
  let x: number | null = null
  for (const [code, v] of g.pairs) {
    if (code === 10) x = num(v)
    else if (code === 20 && x !== null) {
      points.push([x, num(v), elevation])
      bulges.push(0)
      x = null
    } else if (code === 42 && points.length) bulges[points.length - 1] = num(v)
  }
  const turn = ownToDrawing(g)
  const drawn = withArcs(points, bulges, closed)
  return { kind: 'polyline', layer, points: turn ? drawn.map(turn) : drawn, closed }
}

/** Arc segments (a vertex's bulge: tan of a quarter of the included angle, + anticlockwise) as short chords. */
function withArcs(pts: Vec3[], bulges: number[], closed: boolean): Vec3[] {
  if (!bulges.some(b => b)) return pts
  const out: Vec3[] = []
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]
    out.push(a)
    const j = i + 1 < pts.length ? i + 1 : closed ? 0 : -1
    if (j < 0 || !bulges[i]) continue
    const b = pts[j]
    const chord = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (chord < 1e-9) continue
    const theta = 4 * Math.atan(bulges[i])
    const r = chord / (2 * Math.sin(Math.abs(theta) / 2))
    const h = chord / 2 / Math.tan(theta / 2)
    const ux = (b[0] - a[0]) / chord
    const uy = (b[1] - a[1]) / chord
    const cx = (a[0] + b[0]) / 2 - uy * h
    const cy = (a[1] + b[1]) / 2 + ux * h
    const a0 = Math.atan2(a[1] - cy, a[0] - cx)
    const steps = Math.max(2, Math.ceil((Math.abs(theta) / (2 * Math.PI)) * 32))
    for (let k = 1; k < steps; k++) {
      const t = a0 + (theta * k) / steps
      out.push([cx + r * Math.cos(t), cy + r * Math.sin(t), a[2] + ((b[2] - a[2]) * k) / steps])
    }
  }
  return out
}

/** How far each block's drawing reaches from its base point, from the BLOCKS section. */
function readBlockSizes(pairs: Pair[]): Map<string, number> {
  const out = new Map<string, number>()
  const section = findSection(pairs, 'BLOCKS')
  if (!section) return out
  let name: string | null = null
  let base: Vec3 = [0, 0, 0]
  let reach = 0
  for (const g of groupEntities(section)) {
    if (g.type === 'BLOCK') {
      name = first(g, 2) ?? null
      base = pointAt(g, 10)
      reach = 0
    } else if (g.type === 'ENDBLK') {
      if (name) out.set(name, reach)
      name = null
    } else if (name) {
      const far = (p: Vec3, extra = 0) => {
        reach = Math.max(reach, Math.hypot(p[0] - base[0], p[1] - base[1]) + extra)
      }
      if (g.type === 'CIRCLE' || g.type === 'ARC') far(pointAt(g, 10), firstNum(g, 40))
      else if (g.type === 'LINE') {
        far(pointAt(g, 10))
        far(pointAt(g, 11))
      } else {
        // Polylines and the rest: every coordinate pair in the entity.
        let x: number | null = null
        for (const [code, v] of g.pairs) {
          if (code === 10) x = num(v)
          else if (code === 20 && x !== null) {
            far([x, num(v), 0])
            x = null
          }
        }
      }
    }
  }
  return out
}

let lastRead: { text: string; doc: DxfDocument } | null = null

/**
 * The open survey's DXF, read once for both the ground (lib/builtSite.ts) and the site features
 * (site/store.ts): the same text gives the same document. Callers must not change it.
 */
export function parseDxfOnce(text: string): DxfDocument {
  if (lastRead?.text === text) return lastRead.doc
  const doc = parseDxf(text)
  lastRead = { text, doc }
  return doc
}

export function parseDxf(text: string): DxfDocument {
  const pairs = readPairs(text)
  const unitScale = readUnitScale(pairs)
  const end = pairs[pairs.length - 1]
  const cutShort = !(end && end[0] === 0 && end[1] === 'EOF')
  const section = findSection(pairs, 'ENTITIES')
  if (!section && cutShort) throw new DxfError(`${CUT_SHORT} It has nothing drawn in it yet.`)
  if (!section) throw new DxfError('This DXF has nothing drawn in it (it has no ENTITIES section). Ask your surveyor for the contour survey as an ASCII DXF.')

  const groups = groupEntities(section)
  const entities: DxfEntity[] = []
  const skipped: Record<string, number> = {}
  const blockSizes = readBlockSizes(pairs)

  for (let i = 0; i < groups.length; i++) {
    const g = groups[i]
    const layer = first(g, 8) ?? '0'
    switch (g.type) {
      case 'LWPOLYLINE':
        entities.push(lwpolyline(g))
        break
      case 'POLYLINE': {
        const flags = firstNum(g, 70)
        const is3d = (flags & 8) === 8
        // Polygon and polyface meshes (a TIN, say): keep their vertices as points, at their own
        // levels. A polyface's face records (flag 128 without 64) hold only vertex numbers.
        const mesh = (flags & (16 | 64)) !== 0
        const elevation = firstNum(g, 30)
        const points: Vec3[] = []
        const bulges: number[] = []
        while (i + 1 < groups.length && groups[i + 1].type === 'VERTEX') {
          i++
          const v = groups[i]
          const p = pointAt(v, 10)
          if (mesh) {
            if ((firstNum(v, 70) & 192) !== 128) entities.push({ kind: 'point', layer, p })
            continue
          }
          points.push(is3d ? p : [p[0], p[1], elevation])
          bulges.push(firstNum(v, 42))
        }
        if (i + 1 < groups.length && groups[i + 1].type === 'SEQEND') i++
        // A 2D polyline's vertices are in its own coordinates, a 3D one's in the drawing's.
        const turn = is3d || mesh ? null : ownToDrawing(g)
        const drawn = withArcs(points, bulges, (flags & 1) === 1)
        if (!mesh) entities.push({ kind: 'polyline', layer, points: turn ? drawn.map(turn) : drawn, closed: (flags & 1) === 1 })
        break
      }
      case 'LINE': {
        const a = pointAt(g, 10)
        const b = pointAt(g, 11)
        entities.push({ kind: 'polyline', layer, points: [a, b], closed: false })
        break
      }
      case 'POINT':
        entities.push({ kind: 'point', layer, p: pointAt(g, 10) })
        break
      case 'TEXT':
        entities.push({ kind: 'text', layer, p: ownPointAt(g, 10), text: first(g, 1) ?? '' })
        break
      case 'MTEXT':
        // Unlike TEXT, MTEXT's insertion point is in the drawing's coordinates.
        entities.push({ kind: 'text', layer, p: pointAt(g, 10), text: first(g, 1) ?? '' })
        break
      case 'CIRCLE':
        entities.push({ kind: 'circle', layer, p: ownPointAt(g, 10), r: firstNum(g, 40) })
        break
      case 'ARC': {
        // Kept as a polyline along the arc, as drawn: worked out in its own coordinates, then turned.
        const c = pointAt(g, 10)
        const r = firstNum(g, 40)
        const a0 = (firstNum(g, 50) * Math.PI) / 180
        let a1 = (firstNum(g, 51) * Math.PI) / 180
        if (a1 <= a0) a1 += 2 * Math.PI
        const n = Math.max(4, Math.ceil(((a1 - a0) / (2 * Math.PI)) * 32))
        const points: Vec3[] = []
        for (let k = 0; k <= n; k++) {
          const t = a0 + ((a1 - a0) * k) / n
          points.push([c[0] + r * Math.cos(t), c[1] + r * Math.sin(t), c[2]])
        }
        const turn = ownToDrawing(g)
        entities.push({ kind: 'polyline', layer, points: turn ? points.map(turn) : points, closed: false })
        break
      }
      case 'INSERT': {
        const attribs: Record<string, string> = {}
        // Attributes follow the insert, up to a SEQEND.
        if (firstNum(g, 66) === 1) {
          while (i + 1 < groups.length && groups[i + 1].type === 'ATTRIB') {
            i++
            const tag = first(groups[i], 2)
            const value = first(groups[i], 1)
            if (tag && value !== undefined) attribs[tag.toUpperCase()] = value
          }
          if (i + 1 < groups.length && groups[i + 1].type === 'SEQEND') i++
        }
        const block = first(g, 2) ?? ''
        const scale = Math.abs(firstNum(g, 41, 1)) || 1
        entities.push({ kind: 'insert', layer, p: ownPointAt(g, 10), block, attribs, scale, radius: (blockSizes.get(block) ?? 0) * scale })
        break
      }
      case '3DFACE': {
        const pts = [pointAt(g, 10), pointAt(g, 11), pointAt(g, 12), pointAt(g, 13)]
        const last = pts[3]
        const prev = pts[2]
        if (last[0] === prev[0] && last[1] === prev[1] && last[2] === prev[2]) pts.pop()
        entities.push({ kind: 'face', layer, points: pts })
        break
      }
      default:
        skipped[g.type] = (skipped[g.type] ?? 0) + 1
    }
  }

  if (unitScale !== 1) {
    const s = (p: Vec3): Vec3 => [p[0] * unitScale, p[1] * unitScale, p[2] * unitScale]
    for (const e of entities) {
      if (e.kind === 'polyline' || e.kind === 'face') e.points = e.points.map(s)
      else {
        e.p = s(e.p)
        if (e.kind === 'circle') e.r *= unitScale
        if (e.kind === 'insert') e.radius *= unitScale
      }
    }
  }

  return { entities, unitScale, skipped, ...(cutShort ? { cutShort } : {}) }
}
