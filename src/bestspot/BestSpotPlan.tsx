// Best spot on the plan: the heat map (the block tinted by the best score the house gets with its
// middle on each spot, at any turn tried; green good to red poor, blank where it doesn't fit),
// the top three marked by number, and the one being shown drawn as a dashed outline. The plan
// key's switch turns the heat map on and off, and starts a search when there's none for the
// house as drawn.

import { useMemo } from 'react'
import { useCheckTrees } from '../checks/siteTrees'
import { houseOutline } from '../components/planNumbers'
import type { Vec2 } from '../lib/geom'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { toSite, type Plan } from '../plan/model'
import type { Mark } from '../plancanvas/picture'
import { PlanLayer } from '../plancanvas/PlanLayer'
import { useProjectsState } from '../projects/session'
import { useMapNorth } from '../sun/mapNorth'
import { heatColour, heatShade, HEAT_SHADES } from './heat'
import type { Heat } from './search'
import { freshResult, setHeat, startSearch, useBestSpot } from './store'

/** One path per shade: a square round each spot, in screen pixels. */
function heatPaths(heat: Heat, toScreen: (p: Vec2) => Vec2): string[] {
  const out: string[][] = Array.from({ length: HEAT_SHADES }, () => [])
  const h = heat.step / 2
  for (const c of heat.cells) {
    if (c.score === null) continue
    const k = heatShade(c.score, heat.min, heat.max)
    const corners: Vec2[] = [
      [c.at[0] - h, c.at[1] - h],
      [c.at[0] + h, c.at[1] - h],
      [c.at[0] + h, c.at[1] + h],
      [c.at[0] - h, c.at[1] + h],
    ]
    out[k].push(
      corners
        .map(toScreen)
        .map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`)
        .join('') + 'Z',
    )
  }
  return out.map(d => d.join(''))
}

interface Props {
  plan: Plan
  survey: Survey
  /** The survey's frame to the screen. */
  toScreen: (p: Vec2) => Vec2
}

export function BestSpotLayer({ plan, survey, toScreen }: Props) {
  const st = useBestSpot()
  // The results are for true north as it was: placing or re-fitting the block on the map changes it.
  useMapNorth(s => s.north)
  const result = freshResult(st, plan, survey)
  const rings = useMemo(() => houseOutline(plan).rings, [plan])
  if (!result || (!st.heat && st.preview === null)) return null
  const shown = st.preview !== null ? result.top[st.preview] : null
  const ring = (r: Vec2[], placement: Plan['placement']) =>
    r
      .map(p => toScreen(toSite(p, placement, survey.origin)))
      .map(([x, y], j) => `${j ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`)
      .join('') + 'Z'
  return (
    <PlanLayer
      sheet="ground"
      marks={[
        {
          t: 'group',
          cls: 'best-spot-layer',
          label: 'Best spot on the block',
          marks: [
            ...(st.heat ? heatPaths(result.heat, toScreen).map((d, k): Mark | null => (d ? { t: 'path', cls: 'best-spot-heat', d, paint: { fill: heatColour(k) } } : null)) : []),
            ...(shown ? rings.map((r): Mark => ({ t: 'path', cls: 'best-spot-ghost', d: ring(r, shown.placement) })) : []),
            ...(st.heat || shown ? result.top : []).map((s, i): Mark => {
              const [x, y] = toScreen(s.at)
              return {
                t: 'group',
                cls: `best-spot-pin${st.preview === i ? ' on' : ''}`,
                marks: [
                  { t: 'circle', cx: x, cy: y, r: 9 },
                  { t: 'text', x, y, dy: 4, anchor: 'middle', text: `${i + 1}` },
                ],
              }
            }),
          ],
        },
      ]}
    />
  )
}

/** The plan key's switch for the heat map, with what its colours mean. */
export function BestSpotKey({ plan, survey, terrain }: { plan: Plan; survey: Survey; terrain: Terrain }) {
  const st = useBestSpot()
  useMapNorth(s => s.north)
  const trees = useCheckTrees()
  const dem = useProjectsState(s => !!s.opened?.survey?.dem)
  const result = freshResult(st, plan, survey)
  const change = (on: boolean) => {
    setHeat(on)
    if (on && !result && !st.running) void startSearch({ plan, survey, terrain, trees, dem })
  }
  return (
    <div className="best-spot-key">
      <label className="check">
        <input type="checkbox" checked={st.heat} onChange={e => change(e.target.checked)} />
        Best spot heat map
      </label>
      {st.heat && (
        <ul>
          {st.running ? (
            <li className="small">Searching the block… {Math.round(st.progress * 100)}%</li>
          ) : result ? (
            <>
              <li>
                <svg width="66" height="10" aria-hidden="true">
                  {Array.from({ length: HEAT_SHADES }, (_, k) => (
                    <rect key={k} x={1 + k * 8} y={1} width={8} height={8} fill={heatColour(k)} fillOpacity={0.55} />
                  ))}
                </svg>
                Poorer to better
              </li>
              <li className="small">
                {result.heat.max > 0 ? `Scores ${Math.round(result.heat.min)} to ${Math.round(result.heat.max)} out of 100, the house’s middle on each spot. Blank where it doesn’t fit.` : 'The house doesn’t fit anywhere clear of the setbacks.'}
              </li>
            </>
          ) : (
            <li className="small">
              <button className="link" onClick={() => void startSearch({ plan, survey, terrain, trees, dem })}>
                Find the best spot
              </button>{' '}
              to see it{st.result ? ' for the house as drawn now' : ''}.
            </li>
          )}
        </ul>
      )}
    </div>
  )
}
