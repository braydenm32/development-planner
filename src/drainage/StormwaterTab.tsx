// Review › Stormwater: the roof's catchment, the tank the person is planning and what it holds,
// which way the block falls and where the water would have to go. A concept for the DA's
// stormwater sketch; the plan draws the path as a dashed line while this tab is open.

import { useSettledPlan } from '../plan/settled'
import { Num } from '../components/fields'
import { StreetSidePick } from '../components/StreetSidePick'
import { isLevel } from '../components/siteWords'
import { navigate } from '../nav/router'
import { bearingName } from '../lib/terrain'
import { levelById } from '../plan/model'
import { pickTool, useLoaded, type Loaded } from '../shell/useSite'
import { Waiting } from '../shell/tabs/Waiting'
import { useMemo } from 'react'
import { activeCouncil, checkSettingsOf, type Council } from '../checks/councils'
import { useMap } from '../map/store'
import { useSiteFeatures } from '../site/store'
import { useSiteWarnings } from '../site/sync'
import { CLAUSE_WORD, clauseCounts, stormClauses, stormFacts, type ClauseStatus } from './clauses'
import { setStormwater, stormwaterOf } from './model'
import { TankOffer } from './TankOffer'
import {
  destinationText,
  fallReport,
  litresFromRain,
  noPumpClause,
  rainHeldByTank,
  roofCatchments,
  SOURCES,
  streetEdgeOf,
  tankRoofs,
  totalCatchment,
  verdictText,
  type FallReport,
} from './stormwater'

const ROOF_NAMES = { hip: 'Hip roof', gable: 'Gable roof', skillion: 'Skillion roof', flat: 'Flat roof', dutch: 'Dutch gable roof' }
const CONFIDENCE_TEXT = { read: 'Read', secondary: 'Summary', unverified: 'Unverified' }
const CONFIDENCE_TIP = {
  read: 'Read from the official text',
  secondary: 'From an official summary or explainer, not the legal text',
  unverified: 'Not confirmed yet: check before relying on it',
}

/** The Checks tab's badge colours: blue for something to do or add, amber to confirm, grey for the rest. */
const BADGE: Record<ClauseStatus, string> = { do: 'fact', fact: 'fact', confirm: 'confirm', draw: '', unchecked: '', na: '' }

const fmt = (n: number, d = 1) => n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d })
const litres = (n: number) => `${Math.round(n).toLocaleString()} L`

export function StormwaterTab() {
  const d = useLoaded()
  return d ? <Stormwater d={d} /> : <Waiting />
}

/** The fall report for the plan as it stands, with the street side the app knows. */
function useFallReport(d: Loaded): FallReport {
  const street = streetEdgeOf(d.plan, d.survey)
  return fallReport(d.plan, d.survey, d.terrain, street)
}

function Stormwater({ d }: { d: Loaded }) {
  const { plan } = d
  const roofs = roofCatchments(plan)
  const total = totalCatchment(roofs)
  const sw = stormwaterOf(plan)
  const toTank = tankRoofs(plan, roofs)
  const tankArea = totalCatchment(toTank)
  const held = rainHeldByTank(sw.tankLitres, tankArea)
  const report = useFallReport(d)
  const stats = d.terrain.stats
  const level = isLevel(stats)
  return (
    <div className="stormwater">
      {/* The answer first: where the water goes. The how and why are folded under each part. */}
      <p className={report.verdict === 'away' ? 'notice small' : 'small'}>{verdictText(report, noPumpClause(plan))}</p>
      <p className="muted small explain">A concept for the DA, dashed on the plan. A hydraulic engineer designs the real pipes and pits.</p>

      <h3>Roof catchment</h3>
      {roofs.length ? (
        <>
          <ul className="pick-list">
            {roofs.map(r => (
              <li key={r.id}>
                <button data-view-reads onClick={() => navigate({ kind: 'app', area: 'design', tab: 'roofs', view: 'plan', level: r.level, sel: r.id })}>
                  <span>
                    {ROOF_NAMES[r.type]} <span className="muted">· {levelById(plan, r.level)?.name}</span>
                  </span>
                  <span className="muted">{fmt(r.planArea)} m²</span>
                </button>
              </li>
            ))}
          </ul>
          {roofs.map(
            r =>
              r.under && (
                <p key={r.id} className="muted small">
                  {ROOF_NAMES[r.type]} · {levelById(plan, r.level)?.name}: another {fmt(r.under)} m² is under a higher roof, so its rain isn’t counted twice.
                </p>
              ),
          )}
          <dl className="stats">
            <dt className="strong">Roof area, seen from above</dt>
            <dd className="strong">{fmt(total)} m²</dd>
            <dt>Rain of 10 mm on it</dt>
            <dd>about {litres(litresFromRain(total, 10))}</dd>
          </dl>
          <details className="checks-more">
            <summary>How the roof is measured</summary>
            <p className="muted small explain">The plan area of each roof with its eaves: what the rain lands on. Design › Roofs shows the sloping surface, which is larger.</p>
          </details>
        </>
      ) : (
        <p className="muted small">
          No roofs yet, so nothing catches rain.{' '}
          <button className="link" onClick={() => pickTool('roof')}>
            Draw a roof
          </button>{' '}
          and its catchment shows here.
        </p>
      )}

      <h3>Rainwater tank</h3>
      <Num label="Tank size you’re planning" value={sw.tankLitres} unit="L" decimals={0} min={0} onCommit={v => setStormwater({ tankLitres: Math.round(v) })} />
      <TankOffer plan={plan} />
      {roofs.length > 1 && (
        <>
          <div className="muted small">Roofs that drain to the tank</div>
          {roofs.map(r => {
            const on = toTank.some(t => t.id === r.id)
            return (
              <label key={r.id} className="check">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={e => {
                    const ids = roofs.filter(x => (x.id === r.id ? e.target.checked : toTank.some(t => t.id === x.id))).map(x => x.id)
                    setStormwater({ tankRoofs: ids.length === roofs.length ? undefined : ids })
                  }}
                />
                {/* One piece of text, so the name and its level sit on one line. */}
                <span>
                  {ROOF_NAMES[r.type]} <span className="muted small">· {levelById(plan, r.level)?.name}</span>
                </span>
              </label>
            )
          })}
        </>
      )}
      {roofs.length > 0 && (
        <dl className="stats">
          <dt>Roof draining to the tank</dt>
          <dd>
            {fmt(tankArea)} m²{roofs.length > 1 ? ` (${toTank.length} of ${roofs.length} roofs)` : ''}
          </dd>
          {sw.tankLitres > 0 && held !== null && (
            <>
              <dt>Rain that fills it</dt>
              <dd>about {fmt(held, held < 10 ? 1 : 0)} mm</dd>
            </>
          )}
        </dl>
      )}
      <details className="checks-more">
        <summary>How the tank is worked out</summary>
        <p className="muted small explain">Your BASIX certificate and the council’s stormwater rules set the size; this only shows what a tank that size holds from your roof.</p>
        <p className="muted small explain">
          Plain arithmetic: 1 mm of rain on 1 m² of roof is 1 litre. Water lost to first-flush, splash and overflow isn’t counted, and a tank is rarely empty
          when it rains, so the real catch is less.
        </p>
      </details>

      <CouncilRules d={d} />

      <h3>Fall of the block</h3>
      <dl className="stats">
        <dt>Falls towards</dt>
        <dd>{level ? 'Level (no fall)' : `${bearingName(stats.fallBearing)} (${fmt(stats.fallBearing, 0)}°)`}</dd>
        {report.street && (
          <>
            <dt>Street side</dt>
            <dd>{report.street.name}</dd>
          </>
        )}
        {report.low && (
          <>
            <dt>Low point of the block</dt>
            <dd>
              RL {report.low.rl.toFixed(2)}, {report.low.name}
            </dd>
          </>
        )}
        {report.house && (
          <>
            <dt>Water leaves the house at</dt>
            <dd>RL {report.house.rl.toFixed(2)} (ground)</dd>
          </>
        )}
        {report.fall !== null && report.run !== null && report.run > 0.05 && (
          <>
            <dt>Fall to {report.verdict === 'street' ? 'the street' : 'the low point'}</dt>
            <dd>
              {fmt(report.fall, 2)} m over {fmt(report.run)} m{report.fall > 0.005 ? ` (1 in ${fmt(report.run / report.fall, 0)})` : ''}
            </dd>
          </>
        )}
      </dl>
      {report.street && (
        <p className="muted small">Street side as set for the plan (Site › Block, or Review › Checks › Lot facts): the driveway’s crossing uses the same side.</p>
      )}
      {/* Not assumed to be the low side: the driveway's crossing and the setbacks wait for the same answer. */}
      <StreetSidePick survey={d.survey} terrain={d.terrain} why="Until the street side is picked, the water is shown heading for the low point of the block. The driveway’s crossing and the setbacks use the same side." />

      <h3>On the plan</h3>
      <ul className="drainage-legend small">
        <li>
          <span className="swatch path" aria-hidden /> Concept path from the house to {destinationText(report)}. Not a pipe design.
        </li>
        <li>
          <span className="swatch dp" aria-hidden /> Likely downpipe spots: the corners of each roof.
        </li>
        <li>
          <span className="swatch arrow" aria-hidden /> Which way the ground falls (overland flow).
        </li>
      </ul>
      <details className="checks-more">
        <summary>Levels and sources</summary>
        <p className="muted small explain">
          Levels are the natural ground from the survey; the kerb and any pit are usually lower than the boundary. Council may also ask for on-site detention,
          which the engineer sizes.
        </p>
        <ul className="drainage-sources">
          {SOURCES.map(s => (
            <li key={`${s.instrument} ${s.clause ?? ''}`}>
              <div>
                <span className={`conf ${s.confidence}`} title={CONFIDENCE_TIP[s.confidence]}>
                  {CONFIDENCE_TEXT[s.confidence]}
                </span>{' '}
                {s.url ? (
                  <a href={s.url} target="_blank" rel="noreferrer">
                    {s.instrument}
                  </a>
                ) : (
                  s.instrument
                )}
                {s.clause ? `, ${s.clause}` : ''}
              </div>
              <div className="muted small">
                {s.gives} ({s.asAt})
              </div>
            </li>
          ))}
        </ul>
      </details>
    </div>
  )
}

/** The picked council's stormwater rules for this design, or that they aren't checked: one council's clauses are never shown for another. */
function CouncilRules({ d }: { d: Loaded }) {
  const council = activeCouncil(checkSettingsOf(d.plan.checks))
  return council?.stormwater ? <Clauses d={d} council={council} /> : <NoRules council={council} />
}

function NoRules({ council }: { council: Council | null }) {
  return (
    <>
      <h3>Council stormwater rules</h3>
      <p className="small">
        <span className="check-badge">Not checked</span>{' '}
        {council ? (
          `${council.name}’s stormwater rules aren’t in the app yet.`
        ) : (
          <>
            Each council has its own.{' '}
            <button className="link" data-view-reads onClick={() => navigate({ kind: 'app', area: 'review', tab: 'checks', view: 'plan' })}>
              Pick your council
            </button>{' '}
            to see its rules, where the app has them.
          </>
        )}
      </p>
      <p className="muted small explain">
        Ask {council ? council.lga : 'your council'} whether a new house needs on-site detention (storage that holds storm water back), how roof water may leave the
        block, and what the application has to show.
      </p>
    </>
  )
}

function Clauses({ d, council }: { d: Loaded; council: Council }) {
  const planning = useMap(s => s.place?.planning ?? null)
  const features = useSiteFeatures({ includeHidden: true })
  const warnings = useSiteWarnings()
  const { survey, terrain, earth } = d
  const plan = useSettledPlan(d.plan)
  const clauses = useMemo(() => stormClauses(stormFacts({ plan, survey, terrain, earth, planning, features, warnings })), [plan, survey, terrain, earth, planning, features, warnings])
  const osd = clauses[0]
  return (
    <>
      <h3>On-site detention</h3>
      <p className={osd.status === 'do' ? 'notice small' : 'small'}>
        {osd.here} <span className="muted">({osd.sources[0].clause})</span>
      </p>

      <h3>{council.name}’s stormwater rules</h3>
      <p className="small storm-counts">{clauseCounts(clauses)}</p>
      {checkSettingsOf(plan.checks).pathway === 'cdc' && (
        <p className="muted small">These are the council’s rules for a DA. On the fast-track (CDC) route, ask your certifier which apply.</p>
      )}
      <div className="storm-clauses">
        {clauses.map(c => (
          <details key={c.id} data-clause={c.id}>
            <summary>
              <span className="cg-chev" aria-hidden />
              <span className="check-title">{c.title}</span>
              <span className={`check-badge ${BADGE[c.status]}`}>{CLAUSE_WORD[c.status]}</span>
            </summary>
            <dl>
              <dt>What council asks</dt>
              <dd>{c.asks}</dd>
              <dt>This design</dt>
              <dd>{c.here}</dd>
              {c.todo && (
                <>
                  <dt>What to do</dt>
                  <dd>{c.todo}</dd>
                </>
              )}
            </dl>
            <ul>
              {c.sources.map(s => (
                <li key={s.clause}>
                  <span className={`conf ${s.confidence}`} title={CONFIDENCE_TIP[s.confidence]}>
                    {CONFIDENCE_TEXT[s.confidence]}
                  </span>{' '}
                  <a href={s.url} target="_blank" rel="noreferrer">
                    {s.clause}
                  </a>{' '}
                  <span className="muted">({s.version})</span>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>
      <p className="muted small explain">None of these is marked as met: each depends on something the drawing doesn’t hold. Council has the final word.</p>
    </>
  )
}
