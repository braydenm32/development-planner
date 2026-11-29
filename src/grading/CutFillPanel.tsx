// Earthworks › Ground (was Cut & fill): every levelled thing with its own cut and fill and its
// edge choice (Slope, Walls, Walls where needed), the totals and whether they balance at the foot,
// then Balance's preview, the boundary notice (only what the checks count), the slopes, and the
// grading brush and how it all works folded away underneath. On a phone the peek shows the numbers.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useCheckTrees } from '../checks/siteTrees'
import { checksFor } from '../checks/useChecks'
import { Select } from '../components/fields'
import { useRetainingWalls } from '../components/planNumbers'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { DemFlag } from '../map/DemNotes'
import { useMap } from '../map/store'
import { navigate } from '../nav/router'
import { earthworksOf, type Earthworks, type Plan } from '../plan/model'
import { usePlan } from '../plan/store'
import type { Earth } from '../plan/useEarthworks'
import { useProjects } from '../projects/session'
import { showToast } from '../safety/store'
import { useSunFacts } from '../sun/useSun'
import { balancePreview, balanceRows, type BalancePreview, type CountFails } from './balance'
import { closeBalance, useBalanceAsk } from './balanceAsk'
import { BrushSection } from './GradingPanel'
import { BoundaryNotice, GroundThings, HouseEarthNotice } from './GroundThings'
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
  const has = !!earth && earth.platforms.length > 0
  return (
    <>
      {has ? (
        <>
          <GroundThings plan={plan} survey={survey} earth={earth} />
          <DemFlag what="these volumes" />
          <BalanceBlock plan={plan} survey={survey} terrain={terrain} earth={earth} />
          <BoundaryNotice plan={plan} survey={survey} earth={earth} />
          <HouseEarthNotice plan={plan} survey={survey} earth={earth} />
        </>
      ) : (
        <p className="muted small">Draw walls on the lowest level, or a concrete slab, or paint ground with the grading brush below, to see cut and fill.</p>
      )}
      <SlopeFields plan={plan} />
      <Fold id="brush" title="Grading brush" open={brushOn || (plan.grading?.areas.length ?? 0) > 0}>
        <BrushSection plan={plan} earth={earth} />
      </Fold>
      {(suggestions.length > 0 || walls.length > 0) && (
        <p className="muted small">
          {suggestions.length > 0 && `${suggestions.length === 1 ? 'One retaining wall is' : `${suggestions.length} retaining walls are`} suggested, dashed on the plan. `}
          {walls.length > 0 && `${walls.length} retaining wall${walls.length > 1 ? 's hold' : ' holds'} back the batters. `}
          <button className="link" onClick={() => navigate({ kind: 'app', area: 'earthworks', tab: 'retaining-walls', view: 'plan' })}>
            See them under Earthworks › Walls
          </button>
        </p>
      )}
      <Fold id="how" title="How this works">
        <HowItWorks />
      </Fold>
    </>
  )
}

/** Counts the checks that fail as Design › Checks does: the same trees, planning facts and sun. */
function useCountFails(plan: Plan, survey: Survey, terrain: Terrain, earth: Earth | null): CountFails {
  const trees = useCheckTrees()
  const planning = useMap(s => s.place?.planning ?? null)
  const dem = !!useProjects().opened?.survey?.dem
  const sun = useSunFacts(plan, survey, terrain, earth)
  return useMemo(() => (p: Plan, e: Earth) => checksFor({ plan: p, survey, terrain, earth: e, trees, sun, dem, planning }).counts.fail, [survey, terrain, trees, sun, dem, planning])
}

/**
 * Balance, which asks first: what moving the floor would change (the floor, cut and fill, the
 * tallest wall, the roof, the batters and the checks), before and after, and only then moves it.
 * A design that cuts or fills on purpose can say so, and the strip's "Out of balance" goes quiet.
 */
function BalanceBlock({ plan, survey, terrain, earth }: Props) {
  const open = useBalanceAsk(s => s.open)
  const fails = useCountFails(plan, survey, terrain, earth)
  const [preview, setPreview] = useState<BalancePreview | null | 'none' | 'working'>(null)
  useEffect(() => {
    if (!open) {
      setPreview(null)
      return
    }
    setPreview('working')
    // A moment after the box draws, so it opens at once while the ground is worked out again.
    const t = setTimeout(() => setPreview(balancePreview(plan, survey, terrain, earth, fails) ?? 'none'), 30)
    return () => clearTimeout(t)
    // Worked out once each time it opens; a change to the plan closes it (./balanceAsk.ts).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  // The card takes focus as it opens, and its button takes it back as it closes: never the page body.
  const box = useRef<HTMLDivElement>(null)
  const wasOpen = useRef(false)
  useEffect(() => {
    const at = document.activeElement
    if ((open || wasOpen.current) && (!at || at === document.body || box.current?.contains(at))) box.current?.querySelector<HTMLElement>('button')?.focus()
    wasOpen.current = open
  }, [open])
  const apply = (p: BalancePreview) => {
    closeBalance()
    const st = usePlan.getState()
    st.commit(() => p.plan)
    const after = usePlan.getState().plan
    const by = p.after.ffl - p.before.ffl
    showToast({
      text: `Floor moved ${by > 0 ? 'up' : 'down'} ${Math.abs(by).toFixed(2)} m, to RL ${p.to.toFixed(2)}, where cut and fill are about equal.`,
      undo: () => {
        if (usePlan.getState().plan === after) usePlan.getState().undo()
      },
    })
  }
  return (
    <div ref={box} className="cf-balance">
      {!open ? (
        <div className="row">
          <button className="secondary" onClick={() => useBalanceAsk.setState({ open: true })}>
            Balance cut and fill…
          </button>
        </div>
      ) : (
        <section className="cf-balance-card" role="dialog" aria-label="Balance cut and fill">
          {preview === 'working' || preview === null ? (
            <p className="muted small">Working out what would move…</p>
          ) : preview === 'none' ? (
            <p className="small">Cut and fill can’t be balanced by moving the floor up or down within 6 m.</p>
          ) : (
            <BalanceTable p={preview} />
          )}
          <div className="row">
            {preview && typeof preview === 'object' && (
              <button className="primary" onClick={() => apply(preview)}>
                Move the floor
              </button>
            )}
            <button className="secondary" onClick={closeBalance}>
              Cancel
            </button>
          </div>
        </section>
      )}
    </div>
  )
}

function BalanceTable({ p }: { p: BalancePreview }) {
  const rows = balanceRows(p)
  const by = p.after.ffl - p.before.ffl
  const worse = rows.filter(r => r.worse)
  return (
    <>
      <p className="small">
        <b>
          Moves the floor {by > 0 ? 'up' : 'down'} {Math.abs(by).toFixed(2)} m
        </b>
        , to RL {p.to.toFixed(2)}, and every level with it.
      </p>
      <table className="cf-delta">
        <thead>
          <tr>
            <th scope="col" />
            <th scope="col">Now</th>
            <th scope="col">After</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.label} className={r.worse ? 'worse' : r.changed ? 'changed' : undefined}>
              <th scope="row">{r.label}</th>
              <td>{r.before}</td>
              <td>{r.after}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {worse.length > 0 && <p className="notice small">Worse after: {worse.map(r => r.label.toLowerCase()).join(', ')}.</p>}
    </>
  )
}

/** The cut and fill slopes, with what a batter is said once. */
function SlopeFields({ plan }: { plan: Plan }) {
  const ew = earthworksOf(plan)
  // Slopes only: a vertical edge is each thing's edge choice, Walls, in the list above.
  const options = BATTER_CHOICES.map(b => ({ id: b, label: batterLabel(b) }))
  return (
    <div className="cf-slopes">
      <Select label="Cut slope" value={ew.cutBatter} options={options} onChange={cutBatter => setEarthworks({ cutBatter })} />
      <Select label="Fill slope" value={ew.fillBatter} options={options} onChange={fillBatter => setEarthworks({ fillBatter })} />
      <p className="muted small">
        A batter is the slope the levelled ground is trimmed back at to meet the natural ground: 1 in 2 is 2 m across for every 1 m up. For a wall instead,
        set that thing’s edges to Walls in the list above.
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

/** A folded section; it remembers being opened or closed for the visit. `open` opens it, and it stays open until folded by hand. */
function Fold({ id, title, open, children }: { id: string; title: string; open?: boolean; children: ReactNode }) {
  const [shown, setShown] = useState(() => folds.get(id) ?? false)
  // Opened for you (the brush picked up, say), it stays open after: Esc doesn't fold away the painted ground.
  useEffect(() => {
    if (open && !shown) {
      folds.set(id, true)
      setShown(true)
    }
  }, [open, shown, id])
  const isOpen = shown || !!open
  return (
    <details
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
