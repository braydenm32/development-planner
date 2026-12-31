import type { Vec2 } from '../lib/geom'
import type { PlanContours } from '../plan/finishedContours'
import type { Mark } from '../plancanvas/picture'

/** Natural contours as they were, faint and dashed where the ground is cut or filled, and the finished ground's contours there in ink. `S`: house frame to the screen. */
export function finishedMarks(contours: PlanContours, S: (p: Vec2) => Vec2): Mark {
  const d = (lines: Vec2[][]) =>
    lines
      .map(
        l =>
          `M${l
            .map(p =>
              S(p)
                .map(n => n.toFixed(1))
                .join(' '),
            )
            .join('L')}`,
      )
      .join('')
  return {
    t: 'group',
    cls: 'fc-layer',
    marks: [
      { t: 'path', cls: 'contour-minor', d: d(contours.natural.minor) },
      { t: 'path', cls: 'contour-major', d: d(contours.natural.major) },
      { t: 'path', cls: 'contour-minor fc-existing', d: d(contours.existing.minor) },
      { t: 'path', cls: 'contour-major fc-existing', d: d(contours.existing.major) },
      { t: 'path', cls: 'fc-finished minor', d: d(contours.finished.minor) },
      { t: 'path', cls: 'fc-finished major', d: d(contours.finished.major) },
      ...contours.labels.map((l): Mark => {
        const [x, y] = S(l.p)
        return { t: 'text', felt: true, cls: `contour-label${l.finished ? ' fc-label' : ''}`, x, y, text: l.text }
      }),
    ],
  }
}

/** The toggle and its key, under "Ground vs this floor". */
export function ContoursKey({ on, onChange, interval }: { on: boolean; onChange: (on: boolean) => void; interval: number }) {
  return (
    <div className="fc-key">
      <label className="check">
        <input type="checkbox" checked={on} onChange={e => onChange(e.target.checked)} />
        Finished contours
      </label>
      {on && (
        <ul>
          <li>
            <i className="fc-swatch proposed" /> <span className="fc-wide">Finished ground, proposed</span>
            <span className="fc-narrow">Proposed</span>
          </li>
          <li>
            <i className="fc-swatch existing" /> <span className="fc-wide">Natural ground, existing</span>
            <span className="fc-narrow">Existing</span>
          </li>
          <li className="small">Every {interval < 1 ? `${Math.round(interval * 1000)} mm` : `${interval} m`}, dashed where it's cut or filled</li>
        </ul>
      )}
    </div>
  )
}
