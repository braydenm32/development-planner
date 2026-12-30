// The marks of a layer (picture.ts) as SVG elements, one for one: what is exported and tested, and
// what the screen shows while the canvas is off.

import type { ReactNode } from 'react'
import { anyFelt, banded, copyOf, isFelt, type Clip, type Faded, type Hatch, type Look, type Mark, type Marks } from './picture'

export function PictureSvg({ marks }: { marks: Marks }) {
  return <>{marks.map((m, i) => m && (m.t === 'faded' ? <PictureSvg key={i} marks={banded(m)} /> : <Piece key={(m.t !== 'defs' && m.key) || i} m={m} />))}</>
}

/**
 * The marks of a layer on a canvas that the page must still find (Look's `felt`), in their groups: laid
 * out where they are drawn, but not seen (PlanLayer.tsx hides what they are in). They take the pointer,
 * show their tips and cursors, and are measured, as the drawn ones would. `words`: only the words are found.
 */
export function Unseen({ marks, words }: { marks: Marks; words: boolean }) {
  return marks.map((m, i) => {
    if (!m || m.t === 'defs' || m.t === 'faded') return null
    if (isFelt(m, words)) return <Piece key={m.key || i} m={m} copy />
    if (m.t !== 'group' || !anyFelt(m.marks, words)) return null
    return (
      <g key={m.key || i} className={m.cls} transform={m.transform}>
        <Unseen marks={m.marks} words={words} />
      </g>
    )
  })
}

/** What every mark can carry. */
const look = (m: Look) => ({ className: m.cls, 'aria-label': m.label, 'aria-hidden': m.unread, 'data-lift': m.lift, onPointerDown: m.press })
const own = (m: Look) => ({ transform: m.transform, ...m.paint, style: m.style })
const tip = (m: Look): ReactNode => m.title && <title>{m.title}</title>

function Piece({ m, copy }: { m: Exclude<Mark, Faded>; copy?: boolean }) {
  // Told apart by what they are a copy of: only a copy is looked up.
  const ref = copy ? (el: Element | null) => void (el && copyOf.set(el, m)) : undefined
  switch (m.t) {
    case 'path':
      return <path ref={ref} {...look(m)} d={m.d} {...own(m)}>{tip(m)}</path>
    case 'line':
      return <line ref={ref} {...look(m)} x1={m.x1} y1={m.y1} x2={m.x2} y2={m.y2} {...own(m)}>{tip(m)}</line>
    case 'circle':
      return <circle ref={ref} {...look(m)} cx={m.cx} cy={m.cy} r={m.r} {...own(m)}>{tip(m)}</circle>
    case 'rect':
      return <rect ref={ref} {...look(m)} x={m.x} y={m.y} width={m.w} height={m.h} rx={m.rx} {...own(m)}>{tip(m)}</rect>
    case 'text':
      return (
        <text ref={ref} {...look(m)} x={m.x} y={m.y} dy={m.dy} {...own(m)} textAnchor={m.anchor} dominantBaseline={m.baseline}>
          {tip(m)}
          {typeof m.text === 'string'
            ? m.text
            : m.text.map((line, i) => (
                <tspan key={i} x={m.x} dy={i ? m.leading : 0}>
                  {line}
                </tspan>
              ))}
        </text>
      )
    case 'picture':
      return <image {...look(m)} href={m.href} x={m.x} y={m.y} width={m.w} height={m.h} preserveAspectRatio="none" {...own(m)} />
    case 'group':
      return (
        <g {...look(m)} {...own(m)} clipPath={m.clip && `url(#${m.clip})`}>
          {tip(m)}
          <PictureSvg marks={m.marks} />
        </g>
      )
    case 'defs':
      return m.bare ? named(m.items) : <defs>{named(m.items)}</defs>
  }
}

const named = (items: (Clip | Hatch)[]) => items.map(d => (d.t === 'clip' ? <ClipDef key={d.id} c={d} /> : <HatchDef key={d.id} h={d} />))

const ClipDef = ({ c }: { c: Clip }) => (
  <clipPath id={c.id}>
    <path d={c.d} clipRule={c.rule} />
  </clipPath>
)

function HatchDef({ h }: { h: Hatch }) {
  const c = h.gap / 2
  const arm = h.arm ?? 0
  const ink = { stroke: h.ink, strokeWidth: h.width, strokeOpacity: h.opacity }
  return (
    <pattern id={h.id} patternUnits="userSpaceOnUse" width={h.gap} height={h.gap} patternTransform={h.transform}>
      {h.ground && <rect width={h.gap} height={h.gap} fill={h.ground} />}
      {h.mark === 'squares' ? (
        // Each line is drawn on both edges of the square, half of it inside each.
        <path className={h.cls} d={`M0 0V${h.gap}M${h.gap} 0V${h.gap}M0 0H${h.gap}M0 ${h.gap}H${h.gap}`} strokeWidth={h.width} />
      ) : !h.mark || h.mark === 'lines' ? (
        <line x1="0" y1="0" x2="0" y2={h.gap} {...ink} />
      ) : (
        <>
          <line x1={c - arm} y1={c} x2={c + arm} y2={c} {...ink} strokeLinecap="round" />
          {h.mark === 'plus' && <line x1={c} y1={c - arm} x2={c} y2={c + arm} {...ink} strokeLinecap="round" />}
        </>
      )}
    </pattern>
  )
}
