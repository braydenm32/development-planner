// Design › Ground › Place: Find the best spot. Tries the house all over the block at the turns
// worth trying, then lists the top three with what each part of the score found; each can be
// shown on the plan, moved to, or saved as a design option to compare.

import { useState } from 'react'
import { useCheckTrees } from '../checks/siteTrees'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import type { Plan } from '../plan/model'
import { useProjectsState } from '../projects/session'
import { useMapNorth } from '../sun/mapNorth'
import { clockwiseOf } from '../components/placeActions'
import { cancelSearch, freshResult, moveToSpot, saveSpots, setHeat, setPreview, spotName, startSearch, useBestSpot } from './store'
import type { SpotScore } from './score'
import { HereRow } from './HereRow'

/** Where a spot is, against the middle of the block, in words. */
function whereWords(spot: SpotScore, centre: [number, number]): string {
  const dx = spot.at[0] - centre[0]
  const dy = spot.at[1] - centre[1]
  const d = Math.hypot(dx, dy)
  const turn = `turned ${clockwiseOf(spot.rotation)}° clockwise`
  if (d < 0.75) return `In the middle of the block, ${turn}`
  // Not bearingName: this counts from east, anticlockwise (atan2(dy, dx)), so a half-way angle rounds the other way.
  const names = ['east', 'north-east', 'north', 'north-west', 'west', 'south-west', 'south', 'south-east']
  const way = names[Math.round(((Math.atan2(dy, dx) * 180) / Math.PI + 360) / 45) % 8]
  return `${d.toFixed(1)} m ${way} of the middle of the block, ${turn}`
}

function centreOf(boundary: [number, number][]): [number, number] {
  const n = boundary.length || 1
  return [boundary.reduce((t, p) => t + p[0], 0) / n, boundary.reduce((t, p) => t + p[1], 0) / n]
}

export function BestSpot({ plan, survey, terrain, hasHouse }: { plan: Plan; survey: Survey; terrain: Terrain; hasHouse: boolean }) {
  const st = useBestSpot()
  // The results are for true north as it was: placing or re-fitting the block on the map changes it.
  useMapNorth(s => s.north)
  const trees = useCheckTrees()
  const dem = useProjectsState(s => !!s.opened?.survey?.dem)
  const result = freshResult(st, plan, survey)
  const stale = !!st.result && !result
  const [saving, setSaving] = useState(false)
  // How it picks and what it found fold shut beneath the button (GROUND-9); a search opens the fold to show its results.
  const [open, setOpen] = useState(false)
  const find = () => {
    setOpen(true)
    void startSearch({ plan, survey, terrain, trees, dem })
  }
  const save = async (spots: { spot: SpotScore; index: number }[]) => {
    setSaving(true)
    try {
      await saveSpots(plan, spots, survey)
    } finally {
      setSaving(false)
    }
  }
  const centre = centreOf(survey.boundary)
  return (
    <section className="best-spot" aria-label="Best spot on the block">
      <h3>Best spot on the block</h3>
      <div className="row">
        {st.running ? (
          <>
            <progress max={1} value={st.progress} aria-label="Searching the block" />
            <button className="secondary" onClick={cancelSearch}>
              Cancel
            </button>
          </>
        ) : (
          <button className="secondary" onClick={find} disabled={!hasHouse} title={hasHouse ? undefined : 'Draw the house’s walls first'}>
            {result ? 'Find again' : 'Find the best spot'}
          </button>
        )}
        <label className="check">
          <input type="checkbox" checked={st.heat} onChange={e => setHeat(e.target.checked)} />
          Heat map on the plan
        </label>
      </div>
      <details className="cf-fold best-spot-fold" open={open} onToggle={e => setOpen((e.target as HTMLDetailsElement).open)}>
        <summary>{result && !st.running ? (result.top.length ? `What it found: the best ${result.top.length}` : 'What it found') : 'How it picks a spot'}</summary>
        <p className="muted small explain">
          Tries the house all over the block, square to it, 15° either way and each quarter turn, and scores each spot on its cut and fill (at the floor where they balance), retaining walls, living areas to the north, the backyard
          left, room to the boundaries and the checks. Spots outside the lot or inside a setback don’t count.
        </p>
        {stale && !st.running && <p className="muted small">The house has changed since the last search. Find again to see its best spots.</p>}
        {result && !st.running && (
          <>
            <p className="muted small">
              {result.top.length
                ? `${result.fitted} of ${result.tried} spots and turns fit${result.stopped ? ' (it ran out of time, so these are the best of those tried)' : ''}. Scores are out of 100.`
                : `The house doesn’t fit anywhere on the block clear of the setbacks (${result.tried} spots and turns tried).`}
            </p>
            {result.here && <HereRow here={{ spot: result.here }} spots={result.top.map((spot, i) => ({ spot, name: spotName(i) }))} now={plan.placement} />}
            <ol className="best-spot-list">
              {result.top.map((s, i) => (
                <li key={i} className={st.preview === i ? 'on' : undefined}>
                  <div className="best-spot-head">
                    <b>{spotName(i)}</b>
                    <span className="best-spot-score">{Math.round(s.total)}</span>
                  </div>
                  <p className="small">
                    {whereWords(s, centre)}, floor at RL {s.floor.toFixed(2)}.
                  </p>
                  <dl className="best-spot-parts">
                    {s.parts.map(p => (
                      <div key={p.key}>
                        <dt>
                          {p.name} <span className="muted">{Math.round(p.score)}</span>
                        </dt>
                        <dd>
                          <span className="best-spot-bar" aria-hidden="true">
                            <i style={{ width: `${p.score}%` }} />
                          </span>
                          <span className="small">{p.words}</span>
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <div className="row">
                    <button className={`secondary${st.preview === i ? ' on' : ''}`} aria-pressed={st.preview === i} onClick={() => setPreview(st.preview === i ? null : i)}>
                      {st.preview === i ? 'Showing on the plan' : 'Show on the plan'}
                    </button>
                    <button className="secondary" onClick={() => moveToSpot(s, survey)}>
                      Move the house here
                    </button>
                    <button className="secondary" disabled={saving} onClick={() => void save([{ spot: s, index: i }])}>
                      Save as a version
                    </button>
                  </div>
                </li>
              ))}
            </ol>
            {result.top.length > 1 && (
              <div className="row">
                <button className="primary" disabled={saving} onClick={() => void save(result.top.map((spot, index) => ({ spot, index })))}>
                  Save all {result.top.length} as versions
                </button>
              </div>
            )}
            <p className="muted small explain">
              The cut and fill and the checks are for your whole plan with the house there, its driveway and drawn retaining walls included. The heat map is quicker and counts the house only. Saving leaves the design open now as it is: each saved version has the house at its spot, to open and compare in Design › Versions.
            </p>
          </>
        )}
      </details>
    </section>
  )
}
