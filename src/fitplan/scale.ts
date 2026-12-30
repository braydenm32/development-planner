// The scale of a builder's plan: read from its title block ("Scale: 1:100", "Paper size: A3"),
// or from two points the person clicks and the distance between them they type (a dimension
// written on the drawing). A plan printed to a different paper than it says (an A3 sheet saved
// as A4) is scaled by its page's size against the paper it names.

import type { Vec2 } from '../lib/geom'
import { statedScale } from '../site/pdfLoad'

export type PaperName = 'A0' | 'A1' | 'A2' | 'A3' | 'A4'

/** Paper sizes, long side by short side (mm). */
const PAPERS: Record<PaperName, [number, number]> = { A0: [1189, 841], A1: [841, 594], A2: [594, 420], A3: [420, 297], A4: [297, 210] }

/** Millimetres in a PDF point. */
export const MM_PER_POINT = 25.4 / 72

/** The paper a title block names: "Paper size: A3", "1:100 @ A3", "at A1". */
export function statedPaper(words: string[]): PaperName | null {
  const text = words.join(' ')
  const m = /paper(?:\s*size)?\s*[:-]?\s*(A[0-4])\b/i.exec(text) ?? /(?:@|\bat)\s*(A[0-4])\b/i.exec(text) ?? /\bsheet(?:\s*size)?\s*[:-]?\s*(A[0-4])\b/i.exec(text)
  return m ? (m[1].toUpperCase() as PaperName) : null
}

export interface TitleScale {
  /** 1:n, or null when it doesn't say. */
  scale: number | null
  paper: PaperName | null
}

/** What a title block says about the drawing's scale. */
export const readTitle = (words: string[]): TitleScale => ({ scale: statedScale(words), paper: statedPaper(words) })

/** How the scale was found, for the one line that shows it. */
export type ScaleSource = 'title' | 'points'

export interface PlanScale {
  /** Metres on the ground per page point. */
  metresPerPoint: number
  source: ScaleSource
  /** 1:n as stated or measured. */
  ratio: number
  paper: PaperName | null
  /** The page is a different size to the paper named, and was allowed for. */
  resized?: boolean
}

/**
 * The scale from the title block, allowing for a page that isn't the paper it names: an A3 sheet
 * printed onto A4 is at 1:141, not 1:100. Null when it doesn't state a scale.
 */
export function titleScale(title: TitleScale, page: { width: number; height: number }): PlanScale | null {
  if (!title.scale) return null
  let mmPerPoint = MM_PER_POINT
  let resized = false
  if (title.paper) {
    const long = Math.max(page.width, page.height) * MM_PER_POINT
    const paperLong = PAPERS[title.paper][0]
    // Within 3% is the paper it says (margins and rounding); beyond, the page was resized.
    if (Math.abs(long - paperLong) > paperLong * 0.03) {
      mmPerPoint = paperLong / Math.max(page.width, page.height)
      resized = true
    }
  }
  return { metresPerPoint: (title.scale * mmPerPoint) / 1000, source: 'title', ratio: title.scale, paper: title.paper, ...(resized ? { resized } : {}) }
}

/** The scale from two points on the page and the distance between them on the ground (m). Null when they're the same point or the distance isn't a length. */
export function pointsScale(a: Vec2, b: Vec2, metres: number): PlanScale | null {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1])
  if (!(d > 1e-6) || !(metres > 0) || !Number.isFinite(metres)) return null
  const metresPerPoint = metres / d
  return { metresPerPoint, source: 'points', ratio: Math.round((metresPerPoint * 1000) / MM_PER_POINT), paper: null }
}

/** A distance typed as written on a drawing: "12.5 m", "12500" (millimetres, as dimensions are), "12 500", "12,500 mm". */
export function parseLength(s: string): number | null {
  const t = s.trim().toLowerCase().replace(/,/g, '').replace(/(\d)\s(?=\d{3}(?!\d))/g, '$1')
  const m = /^(\d+(?:\.\d+)?)\s*(mm|m|cm)?$/.exec(t)
  if (!m) return null
  const v = Number(m[1])
  if (!(v > 0)) return null
  // A bare number of 100 or more is millimetres, as a builder's dimensions are written.
  const unit = m[2] ?? (v >= 100 ? 'mm' : 'm')
  return unit === 'mm' ? v / 1000 : unit === 'cm' ? v / 100 : v
}

/** The scale in one line: "1:100 on A3, from the title block". */
export function scaleLine(s: PlanScale): string {
  if (s.source === 'points') return `1:${s.ratio}, from the distance you typed`
  return `1:${s.ratio}${s.paper ? ` on ${s.paper}` : ''}, from the title block${s.resized ? ' (the page is printed at another size, allowed for)' : ''}`
}
