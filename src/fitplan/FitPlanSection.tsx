// Design › More › Fit a builder's plan: the way in to the steps (./FitPlanSheet.tsx) and, once a
// plan is on the block, its card: Flip and Rotate 90° where it stands, its floor level the usual
// way (Design › Ground › Place), the best spot as drawn and mirrored with the top three to save
// as options, and the one-page siting report.

import { useState } from 'react'
import { useCheckTrees } from '../checks/siteTrees'
import { checksFor } from '../checks/useChecks'
import { planSetInput, toastDownloaded } from '../components/printFiles'
import { saveFile } from '../lib/download'
import { fileSafe } from '../print/export'
import { useProjects } from '../projects/session'
import { goGround } from '../shell/parts'
import { useLoaded } from '../shell/useSite'
import { Waiting } from '../shell/tabs/Waiting'
import { hasHouse } from '../starters/place'
import { clockwiseOf } from '../components/placeActions'
import { sitingFacts, sitingReportPdf, type FitInfo } from './report'
import { fitSpotName } from './spots'
import { HereRow } from '../bestspot/HereRow'
import { cancelFitSearch, fitBlockKey, fittedFor, flipFitted, freshFitSearch, moveToFitSpot, openFitSheet, saveFitSpots, searchFitted, turnFitted, useFit } from './store'
import { FitPlanSheet } from './FitPlanSheet'

export function FitPlanSection() {
  const d = useLoaded()
  const project = useProjects().currentId
  // Read the store so the card shows as soon as a plan goes in.
  useFit(s => s.fitted)
  const info = fittedFor(project)
  return (
    <>
      <p className="muted small explain">
        Drop in a project home’s or a published floor plan PDF. The app reads its scale and the house’s outline (or you trace it), puts it on your block, then you can flip it, turn it, find its best spot and
        print a one-page siting report.
      </p>
      <div className="row fp-start">
        <button className={info ? 'secondary' : 'primary'} onClick={openFitSheet}>
          {info ? 'Fit another plan…' : 'Choose a builder’s plan PDF…'}
        </button>
      </div>
      <FitPlanSheet />
      {info && (d ? <FitCard info={info} d={d} /> : <Waiting />)}
    </>
  )
}

function FitCard({ info, d }: { info: FitInfo; d: NonNullable<ReturnType<typeof useLoaded>> }) {
  const search = useFit(s => s.search)
  const trees = useCheckTrees()
  const { currentId, opened } = useProjects()
  const dem = !!opened?.survey?.dem
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const house = hasHouse(d.plan)
  // Only this project's search, on its block as it is now (not another project's, or before Replace survey).
  const spots = freshFitSearch(search, currentId, d.plan, d.survey)
  const fresh = !!spots
  const report = () => {
    setError(null)
    try {
      const input = planSetInput({ plan: d.plan, survey: d.survey, terrain: d.terrain, earth: d.earth, up: d.view.up, paper: 'A3', pdfFurniture: false })
      const checks = checksFor({ plan: d.plan, survey: d.survey, terrain: d.terrain, earth: d.earth, trees, dem }).results
      const e = d.earth?.result
      const facts = sitingFacts(input, checks, e ? { cut: e.cut, fill: e.fill, maxCut: e.maxCut, maxFill: e.maxFill } : null)
      const name = `${fileSafe(info.name || 'builders-plan')}-siting-report.pdf`
      saveFile(name, sitingReportPdf(input, info, facts), 'application/pdf')
      toastDownloaded(name)
    } catch (err) {
      setError((err as Error)?.message || 'The siting report could not be drawn.')
    }
  }
  return (
    <section className="fp-card" aria-label="The builder’s plan on your block">
      <h3>{info.name || 'Builder’s plan'}</h3>
      <p className="small">
        Plan from: {info.source || 'not said'}. Outline {info.area.toFixed(0)} m², read at {info.scale}.
      </p>
      {!house && <p className="small muted">There’s no house on the plan now (Undo brings it back, or fit it again).</p>}
      <div className="row">
        <button className="secondary" disabled={!house} onClick={flipFitted}>
          Flip
        </button>
        <button className="secondary" disabled={!house} onClick={() => turnFitted(d.survey)}>
          Rotate 90°
        </button>
        <button className="secondary" disabled={!house} onClick={() => goGround('place')}>
          Floor level…
        </button>
      </div>

      <h4>Best spot</h4>
      <p className="muted small explain">Tries the house all over the block as drawn and flipped, square to the block, 15° either way and each quarter turn, scored as Design › Ground › Place scores it.</p>
      <div className="row">
        {search.running ? (
          <>
            <progress max={1} value={search.progress} aria-label="Searching the block" />
            <button className="secondary" onClick={cancelFitSearch}>
              Cancel
            </button>
          </>
        ) : (
          <button className="secondary" disabled={!house} onClick={() => void searchFitted({ plan: d.plan, survey: d.survey, terrain: d.terrain, trees, dem })}>
            {fresh ? 'Find again' : 'Find the best spot'}
          </button>
        )}
      </div>
      {!!search.result && !fresh && !search.running && search.project === currentId && (
        <p className="muted small">The {search.block === fitBlockKey(d.survey) ? 'house' : 'block'} has changed since the last search. Find again to see its best spots.</p>
      )}
      {spots && !search.running && (
        <>
          <p className="muted small">
            {spots.top.length
              ? `${spots.fitted} of ${spots.tried} spots and turns fit${spots.stopped ? ' (it ran out of time, so these are the best of those tried)' : ''}. Scores are out of 100.`
              : 'The house doesn’t fit anywhere on the block clear of the setbacks, either way round.'}
          </p>
          {spots.here && <HereRow here={spots.here} spots={spots.top.map((s, i) => ({ ...s, name: fitSpotName(i, s) }))} now={d.plan.placement} />}
          <ol className="fp-spots">
            {spots.top.map((s, i) => (
              <li key={i}>
                <b>{fitSpotName(i, s)}</b> <span className="muted">score {Math.round(s.spot.total)}</span>
                <span className="small">
                  {' '}
                  turned {clockwiseOf(s.spot.rotation)}° clockwise, floor at RL {s.spot.floor.toFixed(2)}, cut {Math.round(s.spot.cut)} m³ and fill {Math.round(s.spot.fill)} m³, {s.spot.fails ? `${s.spot.fails} check${s.spot.fails === 1 ? '' : 's'} to fix` : 'no checks to fix'}.
                </span>{' '}
                <button className="link" onClick={() => moveToFitSpot(s, d.survey)}>
                  Move the house here
                </button>
              </li>
            ))}
          </ol>
          {spots.top.length > 0 && (
            <div className="row">
              <button
                className="primary"
                disabled={saving}
                onClick={async () => {
                  setSaving(true)
                  try {
                    await saveFitSpots(d.plan, spots.top, d.survey)
                  } finally {
                    setSaving(false)
                  }
                }}
              >
                Save {spots.top.length === 1 ? 'it as a version' : `all ${spots.top.length} as versions`}
              </button>
            </div>
          )}
        </>
      )}

      <h4>Siting report</h4>
      <p className="muted small explain">One A3 page: the block with the house as placed, its setbacks, cut and fill, wall heights, the checks that pass and fail, the driveway grade and where the plan came from.</p>
      <div className="row">
        <button className="secondary" disabled={!house} onClick={report}>
          Download the siting report (PDF)
        </button>
      </div>
      {error && (
        <p className="small fp-error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
