// A Painter (paint.ts) that collects SVG elements, styled by sections.css: the drawings in
// Design › Sections (DrawingSvg.tsx), and the live section strip under the plan (src/sectionStrip).

import type { ReactNode } from 'react'
import { textWidth } from '../share/pdfWriter'
import type { Pt } from './common'
import type { Painter } from './paint'

/** IBM Plex Sans runs a little wider than the Helvetica the PDF writer measures. */
const PLEX = 1.07

const d = (pts: Pt[], close: boolean) => `M${pts.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}${close ? 'Z' : ''}`

/** Each drawing's own pattern ids: two drawings on one page never share one (a hidden drawing's pattern draws nothing). */
let drawings = 0

/** The gap between marks and half a mark's length, in px: as the plan's works marks (src/components/GroundOverlay.tsx). */
const GAP = 12
const ARM = 2.5

/**
 * Cut and fill carry marks as well as colour, so they read apart without it (AP-09): − on cut, as
 * the plan has, and + on fill. Darker than the tint, so they show on it.
 */
function marks(id: string): ReactNode {
  const c = GAP / 2
  return (
    <defs key="marks">
      <pattern id={`${id}-cut`} patternUnits="userSpaceOnUse" width={GAP} height={GAP}>
        <path className="sec-mark-cut" d={`M${c - ARM} ${c}H${c + ARM}`} />
      </pattern>
      <pattern id={`${id}-fill`} patternUnits="userSpaceOnUse" width={GAP} height={GAP}>
        <path className="sec-mark-fill" d={`M${c - ARM} ${c}H${c + ARM}M${c} ${c - ARM}V${c + ARM}`} />
      </pattern>
    </defs>
  )
}

/** A Painter that collects SVG elements; `compact` has smaller type, and `'phone'` keeps it at 12 px or more (PH-27: a phone can't be pinched larger). */
export function svgPainter(compact: boolean | 'phone'): Painter & { els: ReactNode[] } {
  const els: ReactNode[] = []
  const id = `sec-marks-${++drawings}`
  let defs = false
  return {
    els,
    size: compact === 'phone' ? { title: 13, label: 12, small: 12 } : compact ? { title: 12, label: 10.5, small: 9.5 } : { title: 14, label: 11.5, small: 10.5 },
    unit: 1,
    shape(pts, style) {
      if (pts.length <= 2) return
      els.push(<path key={els.length} className={`sec-s sec-${style}`} d={d(pts, true)} />)
      if (style !== 'cut' && style !== 'fill') return
      if (!defs) {
        defs = true
        els.push(marks(id))
      }
      els.push(<path key={els.length} className="sec-marks" d={d(pts, true)} fill={`url(#${id}-${style})`} />)
    },
    line(pts, style) {
      if (pts.length > 1) els.push(<path key={els.length} className={`sec-l sec-l-${style}`} d={d(pts, false)} />)
    },
    text(x, y, s, o) {
      els.push(
        <text
          key={els.length}
          className={`sec-t sec-t-${o.ink ?? 'ink'}${o.bold ? ' bold' : ''}`}
          x={x.toFixed(1)}
          y={y.toFixed(1)}
          fontSize={o.size}
          textAnchor={o.anchor ?? 'start'}
          dominantBaseline={o.middle ? 'central' : undefined}
          transform={o.angle ? `rotate(${-o.angle} ${x.toFixed(1)} ${y.toFixed(1)})` : undefined}
        >
          {s}
        </text>,
      )
    },
    measure: (s, size, bold) => textWidth(s, size, bold ? 'bold' : 'regular') * PLEX,
  }
}
