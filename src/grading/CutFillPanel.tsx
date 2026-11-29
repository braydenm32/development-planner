// Earthworks › Ground, results first: the pad, cut, fill, what's left over and the deepest,
// then a pointer to Balance (in Place, with the floor level), the warnings, the slopes, and the grading brush, the
// suggested walls and how it all works folded away underneath. On a phone the peek shows the numbers.

import { useMemo, useState, type ReactNode } from 'react'
import { sourceWords, worksNearBoundary } from '../checks/earthSources'
import { Select } from '../components/fields'
import { useRetainingWalls } from '../components/planNumbers'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { DemFlag } from '../map/DemNotes'
import { useFoldFocus } from '../nav/foldFocus'
import { navigate } from '../nav/router'
import { balancedFloorRL, crossedBoundaries, slabBedOnly } from '../plan/keyNumbers'
import { earthworksOf, floorRL, slabBedOf, type Earthworks, type Plan } from '../plan/model'
import { housePadRL } from '../plan/platforms'
import { isPieceId } from '../plan/groundPieces'
import { volumesWithout } from '../lib/earthworks'
import { usePlan } from '../plan/store'
import type { Earth } from '../plan/useEarthworks'
import { askBalance } from './balanceAsk'
import { useProjects } from '../projects/session'
import { levelWords } from '../start/sketch'
import { BrushSection, ImpliedWalls, SuggestedWalls } from './GradingPanel'
import { BATTER_CHOICES, batterLabel, useSuggestions } from './words'
import { useBrush } from './store'
import './grading.css'

interface Props {
  plan: Plan
  survey: Survey
  terrain: Terrain
  earth: Earth | null
}

const setEarthworks = (patch: Partial<Earthworks>) => usePlan.getState().commit(p => ({ ...p, earthworks: { ...earthworksOf(p), ...patch } }))

export function CutFillPanel({ plan, survey, terrain, earth }: Props) {
  const walls = useRetainingWalls(plan, survey, terrain, earth)
  const suggestions = useSuggestions(plan, survey, earth)
  const brushOn = useBrush(s => s.on)
  const r = earth?.result
  const has = !!r && !!earth && earth.platforms.length > 0
  const crossed = has ? crossedBoundaries(r, survey) : null
  // What runs into the boundary: one line for each part of the design, so it's clear what to change.
  // The earth left over is only the slab's own bed (the site scrape): said plainly, not as a warning.
  // A pool's or tank's own dig is earth to take away too, so it's never just the bed.
  const bedOnly = useMemo(
    () => !!earth && has && !earth.prep.platforms.some(p => isPieceId(p.id)) && slabBedOnly(balancedFloorRL(plan, earth.prep), floorRL(plan), slabBedOf(plan), earth.platforms.some(p => p.pad)),
    [plan, earth, has],
  )
  const culprits = useMemo(() => (crossed && earth ? worksNearBoundary(plan, earth.prep, earth.result, survey.boundary, earth.prep.natural.cell * 1.5) : []), [crossed, plan, earth, survey.boundary])
  return (
    <>
      {has ? (
        <>
          <Results plan={plan} earth={earth} />
          {bedOnly && (
            <p className="muted small cf-bed">
              The earth to take away is no more than the slab’s own {Math.round(slabBedOf(plan) * 1000)} mm bed (the site scrape under the slab), so nothing is out of balance. Change that
              depth under{' '}
              <button className="link" onClick={() => navigate({ kind: 'app', area: 'earthworks', tab: 'ground', view: 'plan' }, { focus: 'under-floor' })}>
                Under the floor
              </button>
              , below.
            </p>
          )}
          <DemFlag what="these volumes" />
          {/* Balance moves the house's floor, so it lives with the floor level in Earthworks › Place. */}
          <p className="muted small cf-balance-link">
            To balance the cut and fill, move the floor in{' '}
            <button className="link" onClick={askBalance}>
              Earthworks › Place
            </button>
            .
          </p>
          {crossed && (
            <div className="notice small">
              <p>Earth slopes (batters) cross {crossed}. Add a suggested retaining wall (below), draw one there with the Retaining wall tool, or move the house.</p>
              {culprits.length > 0 && (
                <>
                  <p>What reaches the boundary:</p>
                  <ul className="cf-culprits">
                    {culprits.map(c => (
                      <li key={c.source.id}>{sourceWords(c.source).replace(/^the /, 'The ')}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
          <ImpliedWalls survey={survey} earth={earth} />
        </>
      ) : (
        <p className="muted small">Draw walls on the lowest level, or a concrete slab, or paint ground with the grading brush below, to see cut and fill.</p>
      )}
      <SlopeFields plan={plan} />
      <Fold id="brush" title="Grading brush" open={brushOn || (plan.grading?.areas.length ?? 0) > 0}>
        <BrushSection plan={plan} earth={earth} />
      </Fold>
      <Fold id="suggested" title={`Suggested walls${suggestions.length ? ` (${suggestions.length})` : ''}`}>
        <SuggestedWalls plan={plan} survey={survey} earth={earth} />
      </Fold>
      {walls.length > 0 && (
        <p className="muted small">
          {walls.length} retaining wall{walls.length > 1 ? 's hold' : ' holds'} back the batters.{' '}
          <button className="link" onClick={() => navigate({ kind: 'app', area: 'earthworks', tab: 'walls', view: 'plan' })}>
            See retaining walls
          </button>
        </p>
      )}
      <Fold id="how" title="How this works">
        <HowItWorks />
      </Fold>
    </>
  )
}

/** The numbers: the pad, cut, fill, what's left over, and the deepest cut and fill. */
function Results({ plan, earth }: { plan: Plan; earth: Earth }) {
  const r = earth.result
  const net = r.cut - r.fill
  // A sketch block's RLs are made up: the pad is said against the street (NU-11).
  const sketch = !!useProjects().opened?.survey?.sketch
  return (
    <dl className="stats cf-results">
      <Row label="House pad (under the slab)" value={levelWords(housePadRL(plan), sketch)} />
      <Row label="Cut" value={`${r.cut.toFixed(1)} m³`} strong />
      <Row label="Fill" value={`${r.fill.toFixed(1)} m³`} strong />
      <Row label={net >= 0 ? 'Left over to take away' : 'Extra fill to bring in'} value={`${Math.abs(net).toFixed(1)} m³`} />
      <Row label="Deepest cut · fill" value={`${r.maxCut.toFixed(2)} · ${r.maxFill.toFixed(2)} m`} />
      <PiecesRow earth={earth} />
    </dl>
  )
}

/** How much of the cut and fill is the pools' and tanks' own (in the totals above), when there are any in or on the ground. */
function PiecesRow({ earth }: { earth: Earth }) {
  const own = useMemo(() => {
    if (!earth.prep.platforms.some(p => isPieceId(p.id))) return null
    const rest = volumesWithout(earth.prep, p => isPieceId(p.id))
    return { cut: Math.max(0, earth.result.cut - rest.cut), fill: Math.max(0, earth.result.fill - rest.fill) }
  }, [earth])
  if (!own) return null
  return <Row label="Of that, pools and tanks" value={`${own.cut.toFixed(1)} cut · ${own.fill.toFixed(1)} fill m³`} />
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <>
      <dt className={strong ? 'strong' : undefined}>{label}</dt>
      <dd className={strong ? 'strong' : undefined}>{value}</dd>
    </>
  )
}

/** The cut and fill slopes, with what a batter is said once. */
function SlopeFields({ plan }: { plan: Plan }) {
  const ew = earthworksOf(plan)
  const options = BATTER_CHOICES.map(b => ({ id: b, label: batterLabel(b) }))
  return (
    <div className="cf-slopes">
      <Select label="Cut slope" value={ew.cutBatter} options={options} onChange={cutBatter => setEarthworks({ cutBatter })} />
      <Select label="Fill slope" value={ew.fillBatter} options={options} onChange={fillBatter => setEarthworks({ fillBatter })} />
      <p className="muted small">
        A batter is the slope the levelled ground is trimmed back at to meet the natural ground: 1 in 2 is 2 m across for every 1 m up. Retaining wall leaves a
        vertical edge, a wall someone has to build.
      </p>
    </div>
  )
}

function HowItWorks() {
  return (
    <div className="cf-how">
      <p className="muted small">
        The ground is levelled under slab floors and concrete slabs, cut back under floors on piers to leave room underneath, and brought to a level where you paint it
        with the grading brush. Batters slope from there back to the natural ground. A pool or tank set in the ground is dug straight down to its floor; one above the
        ground stands on a level base of its own.
      </p>
      <p className="muted small">
        Volumes are in the ground; dug soil bulks up by roughly a quarter once it is loose. Retaining walls stop the batters, so the ground behind them stays as it is,
        unless a wall is given a level for that side; then it’s levelled beside the wall and battered back.
      </p>
      <p className="muted small">On the plan, orange is cut and blue is fill, darker where it’s deeper, only where earth is moved.</p>
    </div>
  )
}

const folds = new Map<string, boolean>()

/** A folded section; it remembers being opened or closed for the visit. `open` opens it while true. */
function Fold({ id, title, open, children }: { id: string; title: string; open?: boolean; children: ReactNode }) {
  const [shown, setShown] = useState(() => folds.get(id) ?? false)
  const isOpen = shown || !!open
  // A link or ⌘K result that names the fold opens it (FL-11, ../nav/menu.ts TAB_FOLDS).
  const ref = useFoldFocus(id, () => {
    folds.set(id, true)
    setShown(true)
  })
  return (
    <details
      ref={ref}
      className="cf-fold"
      open={isOpen}
      onToggle={e => {
        const now = (e.target as HTMLDetailsElement).open
        if (now !== isOpen) {
          folds.set(id, now)
          setShown(now)
        }
      }}
    >
      <summary>{title}</summary>
      {isOpen && children}
    </details>
  )
}
