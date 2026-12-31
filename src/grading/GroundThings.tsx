// Design › Ground › Cut and fill's table: every levelled thing with its own cut and fill and its edge choice
// (Slope, Walls, Walls where needed), the totals and whether they're in balance at the foot; and
// the edge choice on its own, for a slab's card on the plan. The boundary notice says only what
// the checks count, and what only a driveway or a pool reaches is said apart, plainly.

import { useMemo } from 'react'
import { sourceWords, worksNearBoundary } from '../checks/earthSources'
import { checkSettingsOf } from '../checks/councils'
import { ENGINEER_TEXT, needsEngineer } from '../checks/engineer'
import { Num, Select } from '../components/fields'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { EdgeChooser, PaintedLevel } from './ChangePreview'
import { deepestCutFill } from './deepest'
import { navigate } from '../nav/router'
import { EDGE_CHOICES, EDGE_LABELS, EDGE_WHY, edgeOf, withEdge } from '../plan/edges'
import { boundarySides, crossedBoundaries } from '../plan/keyNumbers'
import { earthworksOf, type EdgeChoice, type Earthworks, type Plan } from '../plan/model'
import { usePlan } from '../plan/store'
import { useProjectsState } from '../projects/session'
import { levelWords } from '../start/sketch'
import type { Earth } from '../plan/useEarthworks'
import { balanceStatus, balanceWords, takeAwayText, truckloads } from './balanceStatus'
import { offSite, topsoilDepth, topsoilStrip } from '../plan/topsoil'
import { boundaryCrossings, leftOutOfChecks } from './counted'
import { impliedWalls } from './implied'
import { earthAgainstHouse, levelledThings, removePainted, type LevelledThing } from './things'
import { setBrushLevel, setBrushMode, beginBrush } from './store'
import { landTotals, useLandFacts } from '../landscape/facts'

const m3 = (v: number) => (v < 0.05 ? '–' : v.toFixed(1))
const volume = (v: number) => (v < 0.05 ? 'none' : `${v.toFixed(1)} m³`)
const commit = (f: (p: Plan) => Plan) => usePlan.getState().commit(f)
const setEarthworks = (patch: Partial<Earthworks>) => commit(p => ({ ...p, earthworks: { ...earthworksOf(p), ...patch } }))

/** The walls a thing's edge choice makes, in a few words: "2 walls, up to 1.56 m". */
function edgeWallsText(survey: Pick<Survey, 'boundary'>, earth: Earth | null, id: string): string | null {
  const walls = impliedWalls(survey, earth).filter(w => w.source === id && w.edge)
  if (!walls.length) return null
  const top = Math.max(...walls.map(w => w.height))
  return `${walls.length === 1 ? 'One wall' : `${walls.length} walls`}, up to ${top.toFixed(2)} m${needsEngineer(top) ? ` (over ${ENGINEER_TEXT}: an engineer’s design)` : ''}. Listed under Design › Ground › Retaining walls.`
}

/** A levelled thing's edge choice, with what it does and the walls it makes. */
export function EdgeChoiceField({ plan, id, survey, earth, label = 'Edges' }: { plan: Plan; id: string; survey?: Pick<Survey, 'boundary'>; earth?: Earth | null; label?: string }) {
  const now = edgeOf(plan, id)
  const options = EDGE_CHOICES.some(c => c.id === now) ? EDGE_CHOICES : [...EDGE_CHOICES, { id: now, label: EDGE_LABELS[now] }]
  const walls = survey && earth !== undefined ? edgeWallsText(survey, earth, id) : null
  return (
    <div className="edge-choice">
      <Select<EdgeChoice> label={label} value={now} options={options} onChange={c => commit(p => withEdge(p, id, c))} />
      <p className="muted small">
        {EDGE_WHY[now]}
        {walls ? ` ${walls}` : ''}
      </p>
    </div>
  )
}

/** What a thing without a choice does at its edges. */
const FIXED: Partial<Record<LevelledThing['kind'], string>> = {
  piers: 'Dug down under the floor only',
  driveway: 'Built to its own levels',
  piece: 'Dug straight down',
  surround: 'Level with the pool’s top edge, then sloping back to the natural ground',
  bench: 'Held by its retaining wall (Design › Ground › Retaining walls)',
}

function ThingRow({ plan, live, survey, terrain, earth, t }: { plan: Plan; live: Plan; survey: Survey; terrain?: Terrain; earth: Earth; t: LevelledThing }) {
  // A sketch block's RLs are made up: levels are said against the street (NU-11).
  const sketch = useProjectsState(s => !!s.opened?.survey?.sketch)
  const painted = t.kind === 'painted' ? plan.grading?.areas.find(a => a.id === t.of) : undefined
  return (
    <li className="cf-thing">
      <div className="cf-thing-head">
        {painted ? (
          <button className="link" onClick={() => usePlan.getState().select({ type: 'grade', id: painted.id })} title="Pick it on the plan (Delete takes it away)">
            <strong>{t.name}</strong>
          </button>
        ) : (
          <strong>{t.name}</strong>
        )}
        {/* A painted area's name gives its level already, except against the street on a sketch block. */}
        {t.rl !== null && (!painted || sketch) && <span className="muted"> · {levelWords(t.rl, sketch)}</span>}
      </div>
      <div className="cf-thing-vol">
        <span>Cut {m3(t.cut)}</span>
        <span>Fill {m3(t.fill)}</span>
        <span className="muted">m³</span>
      </div>
      {t.choice && terrain ? (
        <EdgeChooser g={{ plan, survey, terrain, earth }} live={live} id={t.id} walls={edgeWallsText(survey, earth, t.id)} />
      ) : t.choice ? (
        <EdgeChoiceField plan={live} id={t.id} survey={survey} earth={earth} />
      ) : (
        <p className="muted small">
          {FIXED[t.kind]}
          {t.kind === 'driveway' && (
            <>
              {' '}
              (
              <button className="link" onClick={() => navigate({ kind: 'app', area: 'design', tab: 'driveway', view: 'plan' })}>
                Design › Driveway
              </button>
              ). Not counted in the checks.
            </>
          )}
          {(t.kind === 'piece' || t.kind === 'surround') && '. Not counted in the earthworks checks: a pool is assessed under its own rules.'}
        </p>
      )}
      {painted && (
        <div className="cf-thing-edit">
          {terrain ? (
            <PaintedLevel g={{ plan, survey, terrain, earth }} live={live} areaId={painted.id} />
          ) : (
            <Num
              label={painted.mode === 'cut' ? 'Cut down to' : 'Fill up to'}
              unit="RL"
              value={live.grading?.areas.find(a => a.id === painted.id)?.rl ?? painted.rl}
              onCommit={rl => commit(p => (p.grading ? { ...p, grading: { ...p.grading, areas: p.grading.areas.map(a => (a.id === painted.id ? { ...a, rl: Math.round(rl * 1000) / 1000 } : a)) } } : p))}
            />
          )}
          <div className="row">
            <button
              className="link"
              onClick={() => {
                setBrushMode(painted.mode)
                setBrushLevel(painted.rl)
                beginBrush()
              }}
            >
              Paint more
            </button>
            <button className="link" onClick={() => commit(p => removePainted(p, painted.id))}>
              Remove
            </button>
          </div>
        </div>
      )}
    </li>
  )
}

/**
 * Every levelled thing, with its own cut and fill and its edges, then the totals and whether they
 * balance. `plan` is the one the earthworks belong to, for the numbers; `live`, the plan as it is
 * now, for the fields and choices (the same but for the moment new earthworks take to arrive, when
 * the numbers are marked `updating`).
 */
export function GroundThings({ plan, live = plan, survey, terrain, earth, updating = false }: { plan: Plan; live?: Plan; survey: Survey; terrain?: Terrain; earth: Earth; updating?: boolean }) {
  const things = useMemo(() => levelledThings(plan, earth), [plan, earth])
  const r = earth.result
  // Paths, steps, beds and fences move earth of their own (src/landscape), listed under this: in the totals too.
  const landFacts = useLandFacts(plan, survey, terrain ?? null, earth)
  const land = useMemo(() => landTotals(landFacts), [landFacts])
  const cut = r.cut + land.cut
  const fill = r.fill + land.fill
  const net = cut - fill
  const status = useMemo(() => balanceStatus(plan, earth.prep, r), [plan, earth, r])
  const ew = earthworksOf(live)
  const soil = useMemo(() => topsoilStrip(plan, r), [plan, r])
  const deepest = useMemo(() => deepestCutFill(plan, survey, earth), [plan, survey, earth])
  // Carted away, the topsoil takes the place of as much spare earth (../plan/topsoil.ts offSite).
  const { away, leftOver, bringIn } = offSite(net, soil)
  return (
    <section className={`cf-things${updating ? ' updating' : ''}`} aria-label="What’s levelled" aria-busy={updating || undefined}>
      <ul className="cf-thing-list">
        {things.map(t => (
          <ThingRow key={t.id} plan={plan} live={live} survey={survey} terrain={terrain} earth={earth} t={t} />
        ))}
      </ul>
      <dl className="stats cf-results">
        <dt className="strong">Cut</dt>
        <dd className="strong">{cut.toFixed(1)} m³</dd>
        <dt className="strong">Fill</dt>
        <dd className="strong">{fill.toFixed(1)} m³</dd>
        {soil && (
          <>
            <dt>Topsoil stripped first</dt>
            <dd>
              {soil.volume.toFixed(1)} m³ off {soil.area.toFixed(0)} m², {soil.away ? 'carted away' : 'kept on site'}
            </dd>
          </>
        )}
        {bringIn > 0 && (
          <>
            <dt>Extra fill to bring in</dt>
            <dd>
              {bringIn.toFixed(1)} m³, {truckloads(bringIn)}
            </dd>
          </>
        )}
        <dt>Take away</dt>
        {/* Dug earth bulks up once it's loose: the trucks carry about a quarter more (../plan/builderDefaults.ts). */}
        <dd>{away >= 0.05 ? takeAwayText(away, leftOver, soil) : 'none'}</dd>
        <dt>Deepest cut · fill</dt>
        <dd>
          {deepest.cut.toFixed(2)} · {deepest.fill.toFixed(2)} m
        </dd>
      </dl>
      <p className={`small cf-status${status.out ? ' warn-text' : ' muted'}`}>
        {/* The balance is the house's earthworks alone; the lines above have the landscaping's earth in them too. */}
        {land.cut + land.fill >= 0.05 && 'The house alone, without paths, steps and beds. '}
        {balanceWords(status)}
      </p>
      {(status.kind === 'away' || status.kind === 'in') && (
        <label className="check cf-keep">
          <input type="checkbox" checked={!!ew.keepNet} onChange={e => setEarthworks({ keepNet: e.target.checked || undefined })} />
          <span>
            I mean to {net > 0 ? 'take earth away' : 'bring fill in'}
            <span className="muted small"> · the strip stops saying “Out of balance”</span>
          </span>
        </label>
      )}
      <TopsoilFields plan={live} />
    </section>
  )
}

const TOPSOIL_GOES: { id: 'kept' | 'away'; label: string }[] = [
  { id: 'kept', label: 'Kept on site, spread back' },
  { id: 'away', label: 'Carted away' },
]

/** How deep the topsoil is stripped, and whether it stays on site or goes on the trucks (CE-14). */
function TopsoilFields({ plan }: { plan: Plan }) {
  const ew = earthworksOf(plan)
  return (
    <div className="cf-topsoil">
      <Num label="Strip topsoil" unit="mm" value={topsoilDepth(plan)} min={0} max={0.5} onCommit={v => setEarthworks({ topsoil: Math.round(v * 1000) / 1000 })} />
      <Select<'kept' | 'away'> label="Topsoil" value={ew.topsoilAway ? 'away' : 'kept'} options={TOPSOIL_GOES} onChange={v => setEarthworks({ topsoilAway: v === 'away' || undefined })} />
      <p className="muted small">
        Topsoil can’t go back as fill under a house, so it’s stripped off the ground the works disturb first. Kept on site, it’s stockpiled and spread back on the
        garden; carted away, it goes on the trucks with any spare earth. Set 0 for none.
      </p>
    </div>
  )
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * The boundary notice: the batters the checks count that cross a boundary, what makes them and the
 * fix that works for each; then, apart and calmly, a driveway or pool that reaches one.
 */
export function BoundaryNotice({ plan, survey, earth }: { plan: Plan; survey: Survey; earth: Earth }) {
  const x = useMemo(() => boundaryCrossings(plan, earth, survey), [plan, earth, survey])
  const crossed = crossedBoundaries(x.counted, survey)
  const out = leftOutOfChecks(plan)
  const culprits = useMemo(
    () => (crossed ? worksNearBoundary(plan, earth.prep, earth.result, survey.boundary, earth.prep.natural.cell * 1.5, x.counted.boundaryEdges).filter(c => !out(c.source.id)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [crossed, plan, earth, survey.boundary, x],
  )
  const front = checkSettingsOf(plan.checks).frontEdge
  const sideOf = (edge: number) => boundarySides({ boundaryEdges: [edge] }, survey)[0] ?? ''
  const walls = culprits.some(c => c.source.kind === 'bench')
  const held = culprits.some(c => c.source.kind !== 'bench')
  return (
    <>
      {crossed && (
        <div className="notice small">
          <p>
            Earth slopes (batters) reach {crossed}.{' '}
            {held && 'Set the edges of what reaches it (below) to Walls where needed, in the list above, or move the house under Design › Ground › Place.'}
            {walls && ' A retaining wall’s level ground reaches it: move that wall, or change its level, under Design › Ground › Retaining walls.'}
          </p>
          {culprits.length > 0 && (
            <>
              <p>What reaches the boundary:</p>
              <ul className="cf-culprits">
                {culprits.map(c => (
                  <li key={c.source.id}>{cap(sourceWords(c.source))}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      {x.leftOut.works.map(w => {
        const side = sideOf(w.edge)
        const street = front !== undefined && w.edge === front
        return (
          <p key={w.source.id} className="muted small cf-left-out">
            {w.source.kind === 'driveway'
              ? street
                ? `${cap(sourceWords(w.source))} meets the ${side} boundary, at the street: usual for a driveway, and not counted in the checks.`
                : `${cap(sourceWords(w.source))} reaches the ${side} boundary. Driveways aren’t counted in the checks, but earth over that boundary is on the neighbour’s side: change the driveway’s levels under Design › Driveway.`
              : `${cap(sourceWords(w.source))} comes up to the ${side} boundary: not counted in the earthworks checks, as a pool or tank is assessed under its own rules.`}
          </p>
        )
      })}
    </>
  )
}

/** A driveway's own share of the cut and fill (Design › Driveway), as Ground lists it. */
export function DriveVolumes({ plan, earth, areaId }: { plan: Plan; earth: Earth | null; areaId: string }) {
  const t = useMemo(() => levelledThings(plan, earth).find(x => x.id === areaId), [plan, earth, areaId])
  if (!t) return null
  return (
    <p className="small cf-drive-volumes">
      Its own cut {volume(t.cut)}, fill {volume(t.fill)}: in the totals and Review › Costs, not counted in the checks.
    </p>
  )
}

/**
 * Earth standing above the floor against the house (CE-02): a wall drawn hard against it holds the
 * ground outside at its natural level, so the house's own wall holds earth. Said wherever it is.
 */
export function HouseEarthNotice({ plan, survey, earth }: { plan: Plan; survey: Survey; earth: Earth | null }) {
  const hits = useMemo(() => earthAgainstHouse(plan, survey.origin, earth), [plan, survey.origin, earth])
  if (!hits.length) return null
  const most = hits[0].above
  return (
    <p className="notice small">
      Earth stands up to {most.toFixed(2)} m above the floor against {hits.length === 1 ? 'one outside wall' : `${hits.length} outside walls`} of the house. A
      brick-veneer or clad wall can’t hold earth: that wall must be built as a tanked retaining wall (an engineer’s design), or the ground kept back from it. Setting
      the house pad’s edges to Walls keeps a level gap between the house and its walls; a wall drawn hard against the house doesn’t.
    </p>
  )
}
