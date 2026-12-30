// The DA document pack: one PDF to take to a town planner or designer as the start of a
// development application. A cover with the checklist of what a DA for a new house usually needs,
// then the drawings the plan set makes (src/share/plans.ts) in DA order, the cut and fill plan and
// the stormwater concept, and the table of planning controls: every control checked, grouped as
// Review › Checks groups them, with whether it complies, ready to copy into the SEE. Each sheet
// carries the pack's title block (./titleBlock.ts). It's a concept pack, never ready to lodge.
//
// The pack is a file the owner downloads; it may carry the site's address from the map placement,
// so it's never sent anywhere by the app.

import type { CheckResult, CheckStatus } from '../checks/types'
import type { Council } from '../checks/councils'
import { CLAUSE_WORD, clauseCounts, type ClauseStatus, type StormClause } from '../drainage/clauses'
import { countChecks, countsWords } from '../checks/rules'
import { groupChecks } from '../checks/topics'
import { CONFIRMED_PRINT } from '../checks/confirm'
import type { PlanningFacts } from '../map/planning'
import { areaKind } from '../plan/model'
import { PdfDocument, textWidth, wrapText, type Font, type PdfPage, type RGB } from '../share/pdfWriter'
import { northAngle, planSheets, sheetFrame, type PlanSetInput, type SheetFrame, type View } from '../share/plans'
import { checklistRows, DA_SOURCES, sourcesFor, STATUS_WORDS, type ChecklistRow, type DaSheet, type RowStatus } from './checklist'
import { drawTitleBlock, sheetNo, stripFor, titleText } from './titleBlock'

export interface DaPackInput extends PlanSetInput {
  /** The revision letter on every title block (src/da/model.ts). */
  revision: string
  /** The address and Lot/DP from the map placement (Site › Map); null when the block isn't on the map. */
  place: { address: string | null; lot: string | null } | null
  /** Who prepared it; blank on the sheets when there's no one to name. */
  preparedBy?: string | null
  /** What the NSW planning maps say about the lot, for the hazard rows; null when not read. */
  planning: PlanningFacts | null
  /** The council whose rules are on (Review › Checks), for its checklist and the DA checks. */
  council: Council | null
  /** The checks for a DA: the land's flags, then the council's rules. With no council on, the Housing Code's (see `rules`). */
  checks: CheckResult[]
  /**
   * Which rules `checks` are: the council's for a DA (the default), or, with no council switched on,
   * the Housing Code's for complying development, which the controls sheet then says in its name.
   */
  rules?: 'da' | 'cdc'
  /** What the checks don't cover. */
  notChecked: string[]
  /** The council's stormwater clauses for this design (src/drainage/clauses.ts): a sheet after the stormwater concept. None, or none given: no sheet. */
  stormwaterRules?: StormClause[]
}

export type PageKind = DaSheet | 'cover'

export interface PackPage {
  kind: PageKind
  /** "DA-03" */
  number: string
  name: string
}

interface Page {
  kind: PageKind
  name: string
  north: boolean
  draw: (pg: PdfPage) => View | null
}

const INK: RGB = [0.13, 0.15, 0.18]
const GREY: RGB = [0.45, 0.48, 0.52]
const LIGHT: RGB = [0.82, 0.84, 0.86]
const RED: RGB = [0.7, 0.15, 0.12]
const AMBER: RGB = [0.62, 0.42, 0.05]
const GREEN: RGB = [0.18, 0.44, 0.38]
const BLUE: RGB = [0.16, 0.36, 0.6]

/** The drawings' order in the pack. */
const ORDER: DaSheet[] = ['site', 'floor', 'roof', 'elevation', 'section', 'shadow', 'cutFill', 'stormwater']

const ROW_INK: Record<RowStatus, RGB> = { 'in-pack': GREEN, 'not-drawn': AMBER, others: BLUE }

/** Whether a control complies, in the table's words: what a planner writes in the SEE's table. */
const COMPLIES: Record<CheckStatus, string> = { fail: 'No', warn: 'Confirm', unknown: 'Fact needed', incomplete: 'Not drawn yet', pending: 'To remove', pass: 'Yes', info: 'For info' }
const COMPLIES_INK: Partial<Record<CheckStatus, RGB>> = { fail: RED, warn: AMBER, unknown: BLUE, incomplete: AMBER, pending: GREY, pass: GREEN, info: GREY }

// ---------------------------------------------------------------------------
// Tables of words, laid out before drawing so the pages can be counted (and numbered) first.

interface Col {
  title: string
  /** Share of the table's width. */
  w: number
  font?: Font
}

interface Cell {
  text: string
  color?: RGB
  font?: Font
}

const SIZE = 2.5
const LINE = 3.3
const PAD = 1.6

function cellLines(c: Cell, col: Col, width: number): string[] {
  return c.text ? wrapText(c.text, col.w * width - 2 * PAD, SIZE, c.font ?? col.font) : ['']
}

/** A row of one cell spans the table: a group's heading. */
const colsFor = (cells: Cell[], cols: Col[]): Col[] => (cells.length === 1 && cols.length > 1 ? [{ ...cols[0], w: 1 }] : cols)

const rowHeight = (cells: Cell[], cols: Col[], width: number) => Math.max(...cells.map((c, i) => cellLines(c, colsFor(cells, cols)[i], width).length)) * LINE + 2 * PAD

/**
 * Split rows into pages: `first` mm of room on the first page, `next` on the rest (each after the
 * header row), keeping `foot` mm under the last page's rows. A heading (`heads`) goes over with the
 * row it heads, never left as the last line of a page.
 */
export function paginate(heights: number[], first: number, next: number, { heads = [], foot = 0 }: { heads?: boolean[]; foot?: number } = {}): number[][] {
  const room = (page: number) => (page ? next : first) - LINE - 2 * PAD
  const pages: number[][] = [[]]
  let left = room(0)
  heights.forEach((h, i) => {
    const page = pages[pages.length - 1]
    // A heading needs the room for its first row too.
    const need = heads[i] && i + 1 < heights.length ? h + heights[i + 1] : h
    // The row a heading brought over with it is already on this page.
    if (need > left + 1e-6 && page.length && !(page.length === 1 && heads[page[0]])) {
      pages.push([])
      left = room(pages.length - 1)
    }
    pages[pages.length - 1].push(i)
    left -= h
  })
  // The notes go under the last row: with no room for them there, that row (and its heading) goes over with them.
  const last = pages[pages.length - 1]
  if (left + 1e-6 < foot && last.length > 1) {
    let k = last.length - 1
    if (k > 0 && heads[last[k - 1]]) k--
    if (k > 0) pages.push(last.splice(k))
  }
  return pages
}

/** A table from `top` down: a header row, then each row with a light rule under it. Returns the y under it. */
function drawTable(pg: PdfPage, x: number, top: number, width: number, cols: Col[], rows: Cell[][]): number {
  let y = top
  let cx = x
  pg.lineWidth(0.3).stroke(INK).line([x, y], [x + width, y])
  for (const c of cols) {
    pg.text(cx + PAD, y - PAD - SIZE * 0.8, c.title.toUpperCase(), { size: 2.1, font: 'bold', color: GREY })
    cx += c.w * width
  }
  y -= LINE + 2 * PAD
  pg.lineWidth(0.3).line([x, y], [x + width, y])
  for (const cells of rows) {
    const h = rowHeight(cells, cols, width)
    const cs = colsFor(cells, cols)
    cx = x
    cells.forEach((c, i) => {
      let ly = y - PAD - SIZE * 0.8
      for (const l of cellLines(c, cs[i], width)) {
        pg.text(cx + PAD, ly, l, { size: SIZE, font: c.font ?? cs[i].font, color: c.color ?? INK })
        ly -= LINE
      }
      cx += cs[i].w * width
    })
    y -= h
    pg.lineWidth(0.15).stroke(LIGHT).line([x, y], [x + width, y])
  }
  return y
}

/** Words that may hold a long web address: wrapped at spaces, and an address too long for the line broken anywhere. */
function wrapAny(s: string, width: number, size: number): string[] {
  return wrapText(s, width, size).flatMap(line => {
    if (textWidth(line, size) <= width) return [line]
    const out: string[] = []
    let cur = ''
    for (const ch of line) {
      if (cur && textWidth(cur + ch, size) > width) {
        out.push(cur)
        cur = ''
      }
      cur += ch
    }
    if (cur) out.push(cur)
    return out
  })
}

// ---------------------------------------------------------------------------

const COVER_COLS: Col[] = [
  { title: 'Document', w: 0.34, font: 'bold' },
  { title: 'Status', w: 0.17 },
  { title: 'Sheet', w: 0.13 },
  { title: 'Where it comes from', w: 0.36 },
]

const CHECK_COLS: Col[] = [
  { title: 'Control', w: 0.17, font: 'bold' },
  { title: 'Proposed', w: 0.21 },
  { title: 'Rule', w: 0.21 },
  { title: 'Complies', w: 0.09, font: 'bold' },
  { title: 'Notes and source', w: 0.32 },
]

const STORM_COLS: Col[] = [
  { title: 'Rule', w: 0.13, font: 'bold' },
  { title: 'What council asks', w: 0.31 },
  { title: 'This design', w: 0.21 },
  { title: 'Status', w: 0.09, font: 'bold' },
  { title: 'What to do, and source', w: 0.26 },
]
const STORM_INK: Record<ClauseStatus, RGB> = { do: BLUE, fact: BLUE, confirm: AMBER, draw: AMBER, unchecked: GREY, na: GREY }

/** A stormwater clause as a line of its sheet. */
export function stormCells(c: StormClause): Cell[] {
  const from = c.sources.map(s => `${s.clause} (${s.version})`).join('; ')
  return [{ text: c.title }, { text: c.asks }, { text: c.here }, { text: CLAUSE_WORD[c.status], color: STORM_INK[c.status] }, { text: [c.todo, `${from}.`].filter(Boolean).join(' '), color: GREY }]
}

function coverCells(r: ChecklistRow): Cell[] {
  return [{ text: `${r.title}${r.unverified ? ' *' : ''}` }, { text: STATUS_WORDS[r.status], color: ROW_INK[r.status], font: 'bold' }, { text: r.sheets ?? '' }, { text: r.detail, color: r.status === 'in-pack' ? GREY : INK }]
}

export function checkCells(r: CheckResult): Cell[] {
  const why = [r.note, `${r.source.clause} (${r.source.asAt})`].filter(Boolean).join(' ')
  // A row the person ticked as checked is theirs to answer for, not a pass by the app.
  const complies = r.confirmed ? { text: CONFIRMED_PRINT, color: AMBER } : { text: COMPLIES[r.status], color: COMPLIES_INK[r.status] ?? INK }
  const said = r.confirmed ? [r.confirmed.note ? `Designer’s note: ${r.confirmed.note}` : null, why].filter(Boolean).join(' ') : why
  return [{ text: r.title }, { text: r.value?.replace(/\.$/, '') ?? '' }, { text: r.limit ?? '' }, complies, { text: said, color: GREY }]
}

/** A line of the controls table: a group's heading, a control, or a group's controls not drawn yet, folded to one line. */
export type ControlLine = { kind: 'group'; title: string } | { kind: 'control'; r: CheckResult } | { kind: 'undrawn'; titles: string[] }

/**
 * The table of planning controls: every control, grouped and ordered as Review › Checks lists them,
 * so the compliant ones a planner copies into the SEE (height, setbacks, coverage) are there too.
 * The controls waiting for a part of the design fold into one line per group.
 */
export function controlLines(checks: CheckResult[]): ControlLine[] {
  return groupChecks(checks).flatMap(g => {
    const undrawn = g.rows.filter(r => r.status === 'incomplete')
    return [
      { kind: 'group' as const, title: g.title },
      ...g.rows.filter(r => r.status !== 'incomplete').map(r => ({ kind: 'control' as const, r })),
      ...(undrawn.length ? [{ kind: 'undrawn' as const, titles: undrawn.map(r => r.title) }] : []),
    ]
  })
}

function lineCells(l: ControlLine): Cell[] {
  if (l.kind === 'group') return [{ text: l.title.toUpperCase(), font: 'bold', color: GREY }]
  if (l.kind === 'undrawn') return [{ text: `Not drawn yet: ${l.titles.join(', ')}` }, { text: '' }, { text: '' }, { text: 'Not drawn yet', color: AMBER }, { text: 'Checked once that part of the design is drawn.', color: GREY }]
  return checkCells(l.r)
}

/** Every page of the pack in order, numbered, with the cover's checklist. Works for a plan with nothing drawn yet. */
export function daPackLayout(input: DaPackInput): { pages: PackPage[]; rows: ChecklistRow[] } {
  const l = layout(input)
  return { pages: l.pages.map((p, i) => ({ kind: p.kind, number: sheetNo(i + 1), name: p.name })), rows: l.rows }
}

function layout(input: DaPackInput) {
  const frame = sheetFrame(input.paper, stripFor(input.paper))
  const { area } = frame
  // A floor with nothing on it yet is a Not drawn yet row, not a blank page. Elevations go before sections, as a DA lists them.
  const drawings: Page[] = planSheets(input, frame)
    .filter(s => !s.empty)
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))
    .map(s => ({ kind: s.kind, name: s.name, north: s.north, draw: s.draw }))

  // The controls table, over as many pages as its rows need.
  const listed = controlLines(input.checks)
  const checkRows = listed.map(lineCells)
  const checkHeights = checkRows.map(r => rowHeight(r, CHECK_COLS, area.w))
  // With nothing checked there is no table to print: the sheet is left out, and the cover says what to do.
  const foot = checksFoot(input, area.w)
  const checkPages = listed.length ? paginate(checkHeights, area.h - CHECKS_HEAD - 2, area.h - 12, { heads: listed.map(l => l.kind === 'group'), foot }) : []
  const controls = controlsName(input)

  // The council's stormwater clauses, straight after the stormwater concept.
  const clauses = input.stormwaterRules ?? []
  const stormRows = clauses.map(stormCells)
  const stormPages = clauses.length
    ? paginate(
        stormRows.map(r => rowHeight(r, STORM_COLS, area.w)),
        area.h - STORM_HEAD - 2,
        area.h - 12,
        { foot: stormFoot(clauses, area.w) },
      )
    : []
  const stormName = `Stormwater rules: ${input.council?.name ?? 'council'}`
  stormPages.forEach((idx, i) =>
    drawings.push({
      kind: 'stormwater',
      name: i ? `${stormName} (continued)` : stormName,
      north: false,
      draw: pg => (stormSheet(pg, frame, input, clauses, stormRows, idx, i, i === stormPages.length - 1), null),
    }),
  )

  const driveway = input.plan.areas.some(a => areaKind(a) === 'driveway')
  // The cover's rows need the sheet numbers, which need the cover's page count: start at one page and settle.
  let coverCount = 1
  let rows: ChecklistRow[] = []
  let coverPages: number[][] = [[]]
  let side: SideItem[][] = []
  for (let tries = 0; tries < 4; tries++) {
    const numbers: Partial<Record<DaSheet, string[]>> = {}
    let n = coverCount
    for (const d of drawings) (numbers[d.kind as DaSheet] ??= []).push(sheetNo(++n))
    numbers.checks = checkPages.map(() => sheetNo(++n))
    rows = checklistRows({ council: input.council?.id ?? null, planning: input.planning, sheets: numbers, driveway, housingCode: !input.council && input.rules === 'cdc' })
    const tableW = area.w * COVER_SPLIT
    coverPages = paginate(
      rows.map(r => rowHeight(coverCells(r), COVER_COLS, tableW)),
      area.h - COVER_HEAD,
      area.h - 12,
    )
    // The right-hand column can run longer than the table: it carries on beside it, or on a cover sheet of its own.
    const sheets = Array.from({ length: coverCount }, (_, i) => coverName(i)).concat(drawings.map(d => d.name), checkPages.map((_, i) => (i ? `${controls} (continued)` : controls)))
    side = coverSide(sheets, input.council?.id ?? null, area)
    while (coverPages.length < side.length) coverPages.push([])
    if (coverPages.length === coverCount) break
    coverCount = coverPages.length
  }

  const pages: Page[] = []
  coverPages.forEach((idx, i) =>
    pages.push({ kind: 'cover', name: coverName(i), north: false, draw: pg => (coverSheet(pg, frame, input, rows, idx, i, side[i] ?? []), null) }),
  )
  pages.push(...drawings)
  checkPages.forEach((idx, i) =>
    pages.push({
      kind: 'checks',
      name: i ? `${controls} (continued)` : controls,
      north: false,
      draw: pg => (checksSheet(pg, frame, input, listed, checkRows, idx, i, i === checkPages.length - 1), null),
    }),
  )
  return { frame, pages, rows }
}

/** The controls sheet's name: a council's planning controls, or the Housing Code's when no council is switched on. */
const controlsName = (input: Pick<DaPackInput, 'council' | 'rules'>) => (!input.council && input.rules === 'cdc' ? 'Planning controls: Housing Code (CDC)' : 'Planning controls')

/** The DA pack as one PDF. */
export function daPackPdf(input: DaPackInput): Uint8Array {
  const { frame, pages } = layout(input)
  const doc = new PdfDocument(`${input.title}: DA document pack`)
  pages.forEach((p, i) => {
    const pg = doc.addPage(frame.W, frame.H)
    pg.round()
    const view = p.draw(pg)
    const text = titleText({
      project: input.title,
      address: input.place?.address ?? null,
      lot: input.place?.lot ?? null,
      sheet: p.name,
      n: i + 1,
      of: pages.length,
      scale: view?.scale ?? null,
      paper: input.paper,
      date: input.date,
      revision: input.revision,
      preparedBy: input.preparedBy ?? null,
    })
    drawTitleBlock(pg, frame, text, view, view && p.north ? northAngle(input.plan, view) : null)
  })
  return doc.output()
}

// ---------------------------------------------------------------------------
// The cover

/** The checklist table's share of the cover's width; the sheet list and sources take the rest. */
const COVER_SPLIT = 0.68
/** Room the cover's heading takes above the table (mm). */
const COVER_HEAD = 54
const CHECKS_HEAD = 26
/** Room kept under the controls table (mm), at least: more when the notes under it need it (checksFoot). */
const CHECKS_FOOT = 22
/** The notes under the controls table: their size, line spacing, the gap above them and between notes (mm). */
const NOTE_SIZE = 2.4
const NOTE_LINE = 3.2
const NOTE_GAP = 5
const NOTE_SPACE = 1

/** What the checks don't cover, under the controls table, so a short list isn't read as approval. */
function checksNotes(input: Pick<DaPackInput, 'planning' | 'notChecked'>): string[] {
  return [
    input.planning ? null : 'The land’s zone, heritage and hazards aren’t checked: the block isn’t on the map (Site › Map).',
    input.notChecked.length ? `Not checked by the app: ${input.notChecked.join('; ')}.` : null,
    'These are estimates from a concept plan. Your council, certifier and town planner have the final word.',
  ].filter((t): t is string => !!t)
}

/**
 * Room to keep under the controls table on its last page (mm), so every line of the notes fits under
 * it: the gap above them, their lines and the space between notes, down to 2 mm
 * above the drawing area, and the 2 mm the sheet starts below the area's top, which paginate
 * doesn't count; to the next whole mm.
 */
function checksFoot(input: Pick<DaPackInput, 'planning' | 'notChecked'>, width: number): number {
  const notes = checksNotes(input)
  const lines = notes.reduce((n, t) => n + wrapText(t, width, NOTE_SIZE).length, 0)
  return Math.max(CHECKS_FOOT, Math.ceil(2 + NOTE_GAP + NOTE_LINE * (lines - 1) + NOTE_SPACE * (notes.length - 1) + 2))
}

const coverName = (i: number): string => (i ? 'Cover and checklist (continued)' : 'Cover and checklist')

/** The right-hand column's left edge and width. */
const sideOf = (area: SheetFrame['area']) => ({ x: area.x + area.w * COVER_SPLIT + 8, w: area.w * (1 - COVER_SPLIT) - 8 })

/** Something in the cover's right-hand column: a heading, a sheet or a source, never split over two pages. */
interface SideItem {
  h: number
  draw: (pg: PdfPage, x: number, y: number) => void
}

/** The cover's right-hand column by page: the sheets in the pack, then the sources, each to the foot of the drawing area. */
function coverSide(sheets: string[], council: Council['id'] | null, area: SheetFrame['area']): SideItem[][] {
  const { w } = sideOf(area)
  const heading = (text: string, h: number): SideItem => ({ h, draw: (pg, x, y) => pg.text(x, y, text, { size: 2.2, font: 'bold', color: GREY }) })
  const lists: { title: string; head: number; items: SideItem[] }[] = [
    {
      title: 'SHEETS IN THIS PACK',
      head: 5,
      items: sheets.map((name, i) => {
        const lines = wrapText(name, w - 14, 2.6)
        return {
          h: lines.length * 3.6,
          draw: (pg, x, y) => {
            pg.text(x, y, sheetNo(i + 1), { size: 2.6, font: 'bold' })
            lines.forEach((l, k) => pg.text(x + 14, y - k * 3.6, l, { size: 2.6 }))
          },
        }
      }),
    },
    {
      title: 'WHERE THE CHECKLIST COMES FROM',
      head: 4.4,
      items: sourcesFor(council).map(k => {
        const s = DA_SOURCES[k]
        const name = wrapText(s.name, w, 2.3, 'bold')
        const link = wrapAny(`${s.url} (read ${s.read})`, w, 2.1)
        return {
          h: name.length * 3 + link.length * 2.8 + 1.6,
          draw: (pg, x, y) => {
            name.forEach((l, i) => pg.text(x, y - i * 3, l, { size: 2.3, font: 'bold' }))
            link.forEach((l, i) => pg.text(x, y - name.length * 3 - i * 2.8, l, { size: 2.1, color: GREY }))
          },
        }
      }),
    },
  ]
  const room = area.h - 6
  const pages: SideItem[][] = [[]]
  let left = room
  for (const list of lists) {
    list.items.forEach((item, i) => {
      const page = pages[pages.length - 1]
      const gap = page.length ? 4 : 0
      const head = i ? 0 : gap + list.head
      if (item.h + head > left && page.length) {
        pages.push([heading(i ? `${list.title} (CONTINUED)` : list.title, list.head)])
        left = room - list.head
      } else if (!i) {
        if (gap) page.push({ h: gap, draw: () => {} })
        page.push(heading(list.title, list.head))
        left -= head
      }
      pages[pages.length - 1].push(item)
      left -= item.h
    })
  }
  return pages
}

function coverSheet(pg: PdfPage, f: SheetFrame, input: DaPackInput, rows: ChecklistRow[], idx: number[], page: number, side: SideItem[]) {
  const { area } = f
  const x = area.x
  const tableW = area.w * COVER_SPLIT
  let y = area.y + area.h - 2
  if (page === 0) {
    pg.text(x, y - 7, 'DA document pack', { size: 8, font: 'bold' })
    pg.text(x, y - 14, input.title, { size: 4.2 })
    // What it is, in a box that can't be missed.
    const lead = 'A concept pack, not ready to lodge.'
    const note =
      'A starting point for your town planner or designer. Check every sheet, and have the documents marked From someone else made by the people named. Your council’s own checklist on the day has the final word.'
    const lines = wrapText(note, tableW - 8, 2.8)
    const boxH = (lines.length + 1) * 3.8 + 4
    const boxTop = y - 18
    pg.lineWidth(0.4).stroke(RED).fill([1, 0.96, 0.95]).rect(x, boxTop - boxH, tableW, boxH, 'both')
    pg.text(x + 4, boxTop - 4.6, lead, { size: 2.8, font: 'bold', color: RED })
    lines.forEach((l, i) => pg.text(x + 4, boxTop - 4.6 - (i + 1) * 3.8, l, { size: 2.8 }))
    y = boxTop - boxH - 5
    const council = input.council
    const whose = council
      ? `Checklist for ${council.lga}: its DA lodgement checklist and the NSW application requirements.`
      : 'No council is switched on under Review › Checks, so this is the NSW application requirements and what the councils in the app commonly ask for.'
    pg.text(x, y, whose, { size: 2.6, color: GREY })
    y -= 4
    const hazards = input.planning
      ? 'Bushfire, flood, landslide and heritage reports are listed only where the NSW planning maps flag the lot.'
      : 'The block isn’t on the map, so bushfire, flood, landslide and heritage aren’t known: place it under Site › Map.'
    pg.text(x, y, hazards, { size: 2.6, color: GREY })
    y -= 3
  } else y -= 4
  if (idx.length) {
    const end = drawTable(
      pg,
      x,
      y,
      tableW,
      COVER_COLS,
      idx.map(i => coverCells(rows[i])),
    )
    if (idx.some(i => rows[i].unverified)) pg.text(x, end - 4, '* The checklist names it without saying what it shows: ask council.', { size: 2.3, color: GREY })
  }
  // The sheets in the pack, then the sources, in the right-hand column.
  const at = sideOf(area)
  let ry = area.y + area.h - 6
  for (const item of side) {
    item.draw(pg, at.x, ry)
    ry -= item.h
  }
}

// ---------------------------------------------------------------------------
// The council's stormwater clauses

const STORM_HEAD = 24

/** Under the clauses: what the sheet is not, and where each document is. */
function stormNotes(clauses: StormClause[], width: number): string[] {
  const links = [...new Set(clauses.flatMap(c => c.sources.map(s => s.url)))]
  return [
    'None of these is marked as met: each depends on something the concept drawing doesn’t hold. Council and your engineer have the final word.',
    ...links,
  ].flatMap(t => wrapAny(t, width, NOTE_SIZE))
}

const stormFoot = (clauses: StormClause[], width: number) => Math.ceil(4 + NOTE_GAP + NOTE_LINE * stormNotes(clauses, width).length)

function stormSheet(pg: PdfPage, f: SheetFrame, input: DaPackInput, clauses: StormClause[], cells: Cell[][], idx: number[], page: number, last: boolean) {
  const { area } = f
  const x = area.x
  let y = area.y + area.h - 2
  if (page === 0) {
    pg.text(x, y - 7, 'Stormwater rules', { size: 6, font: 'bold' })
    pg.text(x, y - 13, `What ${input.council?.lga ?? 'council'} asks of a new house’s stormwater, and what this concept says about each.`, { size: 2.8 })
    pg.text(x, y - 18.5, clauseCounts(clauses), { size: 2.8, font: 'bold' })
    y -= STORM_HEAD
  } else y -= 4
  const end = drawTable(pg, x, y, area.w, STORM_COLS, idx.map(i => cells[i]))
  if (last) stormNotes(clauses, area.w).forEach((l, i) => pg.text(x, end - NOTE_GAP - i * NOTE_LINE, l, { size: NOTE_SIZE, color: GREY }))
}

// ---------------------------------------------------------------------------
// The checks summary

function checksSheet(pg: PdfPage, f: SheetFrame, input: DaPackInput, listed: ControlLine[], cells: Cell[][], idx: number[], page: number, last: boolean) {
  const { area } = f
  const x = area.x
  let y = area.y + area.h - 2
  if (page === 0) {
    pg.text(x, y - 7, 'Planning controls', { size: 6, font: 'bold' })
    const against = input.council
      ? `Checked against ${input.council.rules} for a development application.`
      : input.rules === 'cdc'
        ? 'No council is switched on, so these are the Housing Code checks for complying development (CDC), not a council’s DA rules. Switch on your council under Review › Checks.'
        : 'No council’s rules are switched on, so the DA rules weren’t checked: switch on your council under Review › Checks.'
    pg.text(x, y - 13, against, { size: 2.8 })
    // The rows the designer confirmed aren't the app's passes: they're counted on their own.
    const confirmed = input.checks.filter(r => r.confirmed).length
    const tally = countChecks(input.checks.filter(r => !r.confirmed))
    // Review › Checks' words, zeros too, so "0 to fix" reads as checked rather than left out.
    const counts = [...countsWords(tally, true), ...(confirmed ? [`${confirmed} ${CONFIRMED_PRINT.toLowerCase()}`] : [])].join(' · ')
    pg.text(x, y - 18.5, counts, { size: 2.8, font: 'bold', color: tally.fail ? RED : INK })
    const what =
      !input.council && input.rules === 'cdc'
        ? 'Every Housing Code control the app checks, grouped as in Review › Checks, with whether the design complies. A DA’s Statement of Environmental Effects needs your council’s controls.'
        : 'Every control the app checks, grouped as in Review › Checks, with whether the design complies: for the table in the Statement of Environmental Effects.'
    pg.text(x, y - 23, what, { size: 2.5, color: GREY })
    y -= CHECKS_HEAD
  } else y -= 4
  let end = y
  if (listed.length) end = drawTable(pg, x, y, area.w, CHECK_COLS, idx.map(i => cells[i]))
  else {
    pg.text(x, y - 4, 'There are no checks to show yet.', { size: 2.8 })
    end = y - 6
  }
  if (!last) return
  // The room for these is kept under the table (checksFoot).
  let fy = end - NOTE_GAP
  for (const n of checksNotes(input)) {
    for (const l of wrapText(n, area.w, NOTE_SIZE)) {
      if (fy < area.y + 2) return
      pg.text(x, fy, l, { size: NOTE_SIZE, color: GREY })
      fy -= NOTE_LINE
    }
    fy -= NOTE_SPACE
  }
}
