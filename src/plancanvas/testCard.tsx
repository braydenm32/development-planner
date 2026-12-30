// A card with every kind of mark on it, drawn as the plan draws a layer: as SVG, or on a canvas with
// the switch on. scripts/plan-canvas.mjs shows it both ways in a browser and compares the two.
// Nothing in the app shows it.

import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import type { Mark, Marks } from './picture'
import { PlanCanvas, PlanLayer } from './PlanLayer'

/** Each kind of mark, in the plan's own classes where it has one. */
function cardMarks(): Marks {
  const at = (x: number, y: number, ...marks: Mark[]): Mark => ({ t: 'group', transform: `translate(${x} ${y})`, marks })
  const blob = 'M10 10L90 0L110 60Q60 90 20 70Z'
  return [
    {
      t: 'defs',
      items: [
        { t: 'hatch', id: 'retaining-hatch', gap: 5, transform: 'rotate(45)', ground: '#cbbfa8', ink: '#8a7a62', width: 1.6 },
        { t: 'hatch', id: 'piers-hatch', gap: 7, transform: 'rotate(45)', ground: '#f4efe4', ink: '#ddd2bd', width: 2 },
        // (Upright, as the plan has them: turned, an SVG pattern's small marks go soft and a canvas's don't.)
        { t: 'hatch', id: 'card-cut', gap: 16, transform: 'rotate(180)', mark: 'minus', ink: '#8a4410', width: 1.2, opacity: 0.6, arm: 2.5 },
        { t: 'hatch', id: 'card-fill', gap: 16, mark: 'plus', ink: '#2c5a94', width: 1.2, opacity: 0.6, arm: 2.5 },
        { t: 'clip', id: 'card-ring', d: 'M0 0H120V80H0ZM40 20V60H80V20Z', rule: 'evenodd' },
        { t: 'clip', id: 'card-half', d: 'M0 0H60V80H0Z' },
      ],
    },
    // Fills and lines: a hole, dashes, corners, ends, a hatch the stylesheets ask for.
    at(20, 20, { t: 'path', cls: 'wall', d: blob }, { t: 'path', cls: 'wall ghost', d: 'M5 5H115V75H5Z' }),
    at(160, 20, { t: 'path', cls: 'wall retaining', d: blob }),
    at(300, 20, { t: 'path', cls: 'room-fill piers', d: blob }),
    at(440, 20, { t: 'path', paint: { fill: '#7a5fb0', fillOpacity: 0.4, fillRule: 'evenodd' }, d: 'M0 0H110V70H0ZM30 20H80V50H30Z' }),
    at(580, 20, { t: 'path', paint: { fill: 'none', stroke: '#b3261e', strokeWidth: 8 }, d: 'M5 70L30 5L55 70L62 5L69 70' }, { t: 'path', cls: 'setback-guide-wall', d: 'M90 10L110 70' }),
    at(20, 120, { t: 'line', cls: 'street-edge picked', x1: 5, y1: 5, x2: 110, y2: 60 }, { t: 'line', cls: 'guide', x1: 5, y1: 70, x2: 110, y2: 70 }),
    at(160, 120, { t: 'circle', cls: 'handle', cx: 20, cy: 20, r: 5 }, { t: 'circle', cls: 'moving-end', cx: 60, cy: 30, r: 12 }, { t: 'circle', cls: 'stair-start', cx: 95, cy: 40, r: 5 }),
    at(300, 120, { t: 'rect', cls: 'snap', x: 10, y: 10, w: 10, h: 10 }, { t: 'group', cls: 'tag', marks: [{ t: 'rect', x: 30, y: 10, w: 80, h: 34, rx: 4 }, { t: 'text', x: 36, y: 24, text: '3,250 mm  90°' }, { t: 'text', x: 36, y: 38, text: 'Total 7,100' }] }),
    // See-through things whose parts lie over one another: laid on once, not twice.
    at(440, 120, { t: 'group', paint: { opacity: 0.4 }, marks: [{ t: 'rect', x: 0, y: 0, w: 60, h: 50, paint: { fill: '#1c3f6e' } }, { t: 'rect', x: 30, y: 20, w: 70, h: 50, paint: { fill: '#b3261e' } }] }),
    at(580, 120, { t: 'path', d: blob, paint: { fill: '#6f9a4a', stroke: '#23395b', strokeWidth: 10, opacity: 0.5 } }),
    // Clips, one in another, turned and stretched, with a line that keeps its width.
    at(20, 220, { t: 'group', clip: 'card-ring', marks: [{ t: 'rect', x: 0, y: 0, w: 120, h: 80, paint: { fill: 'url(#card-cut)' } }, { t: 'group', clip: 'card-half', marks: [{ t: 'rect', x: 0, y: 0, w: 120, h: 80, paint: { fill: '#e08a3c', fillOpacity: 0.4 } }] }] }),
    at(160, 220, { t: 'path', d: blob, paint: { fill: 'url(#card-fill)', stroke: '#2c5a94' } }),
    { t: 'group', transform: 'matrix(12 2 -2 12 310 225)', marks: [{ t: 'path', cls: 'ground-meets-halo', d: 'M0 0L4 3L8 1' }, { t: 'path', cls: 'ground-meets', d: 'M0 0L4 3L8 1' }, { t: 'path', cls: 'works-edge', d: 'M0 2L8 4' }] },
    { t: 'picture', href: CARD_PHOTO, w: 40, h: 30, transform: 'matrix(2.2 0.3 -0.3 2.2 450 220)', paint: { opacity: 0.8 } },
    at(580, 220, { t: 'path', d: blob, style: { fill: 'color-mix(in srgb, var(--accent) 30%, transparent)', stroke: 'var(--accent)', strokeWidth: 3 } }),
    // Words: each anchor and baseline, a halo, a slant, two lines, a dy, faded.
    at(20, 330, { t: 'text', cls: 'contour-label', x: 5, y: 15, text: '26.5' }, { t: 'text', cls: 'dim', x: 110, y: 40, anchor: 'end', text: '12,340' }, { t: 'text', cls: 'room-name', x: 60, y: 62, anchor: 'middle', text: ['Kitchen and ', 'dining'], leading: 14 }),
    at(160, 330, { t: 'text', cls: 'stair-label', x: 60, y: 30, anchor: 'middle', baseline: 'middle', text: 'UP' }, { t: 'line', x1: 20, y1: 30, x2: 45, y2: 30, paint: { stroke: '#b3261e' } }, { t: 'circle', cls: 'handle', cx: 90, cy: 30, r: 11 }, { t: 'text', cls: 'stair-label', x: 90, y: 30, anchor: 'middle', baseline: 'central', text: 'G' }),
    at(300, 330, { t: 'path', cls: 'wall', d: 'M0 40L120 20V34L0 54Z' }, { t: 'text', cls: 'live-dim', x: 60, y: 38, anchor: 'middle', baseline: 'middle', transform: 'rotate(-9.5 60 38)', text: '4,520' }),
    { t: 'group', cls: 'setbacks', transform: 'translate(440 330)', marks: [{ t: 'group', cls: 'setback over', marks: [{ t: 'path', cls: 'setback-line', d: 'M0 40H120' }, { t: 'text', cls: 'setback-label', x: 60, y: 40, dy: -5, anchor: 'middle', text: '−1.20 m over' }] }] },
    at(580, 330, { t: 'text', x: 10, y: 20, dy: '0.35em', paint: { fill: '#23395b', opacity: 0.6 }, text: 'Faded' }, { t: 'text', cls: 'street-label', x: 60, y: 20, text: 'Capitals', style: { textTransform: 'uppercase' } }, { t: 'text', cls: 'ground-meets-label', x: 60, y: 60, anchor: 'middle', transform: 'rotate(24 60 60)', text: 'Ground meets floor' }),
  ]
}

/** A small picture with a pattern to it, so one turned or flipped shows. */
const CARD_PHOTO = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="#d9c9a8"/><rect width="20" height="15" fill="#39607a"/><circle cx="30" cy="21" r="6" fill="#a0432f"/></svg>')}`

/** What can be put wrong on the canvas's card, to see that the comparing notices. */
const FAULTS: Record<string, (marks: Marks) => Marks> = {
  'a mark left out': m => m.filter((_, i) => i !== 6),
  'a mark 2 px off': m => m.map((x, i) => (i === 2 ? { t: 'group', transform: 'translate(2 0)', marks: [x] } : x)),
  'a wrong colour': m => m.map((x, i) => (i === 4 ? { ...(x as object), paint: { opacity: 0.6 } } as Mark : x)),
  'words 2 px low': m => m.map((x, i) => (i === 19 ? { t: 'group', transform: 'translate(0 2)', marks: [x] } : x)),
}
export const cardFaults = Object.keys(FAULTS)

/** Show the card in an element of the app's own, with its canvas beside it as in the plan. Returns what changes its fault. */
export function showCard(into: Element): (fault: string | null) => void {
  const box = into.appendChild(document.createElement('div'))
  box.id = 'plan-canvas-card'
  box.className = 'plan-editor'
  Object.assign(box.style, { position: 'fixed', inset: 'auto', left: '0', top: '0', width: '720px', height: '430px', zIndex: '9999' })
  const root = createRoot(box)
  const show = (fault: string | null) =>
    flushSync(() =>
      root.render(
        <>
          <PlanCanvas sheet="ground" />
          <svg className="plan-over tool-select">
            <PlanLayer sheet="ground" marks={fault ? FAULTS[fault](cardMarks()) : cardMarks()} />
          </svg>
        </>,
      ),
    )
  show(null)
  return show
}
