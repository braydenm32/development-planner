// Review › BASIX: a checklist that gets the person ready for the official BASIX tool. It reads what
// it can off the plan (orientation, glazing, floor and roof areas, the tank) and asks for the rest
// (insulation, hot water, heating, cooling, lighting, pool). No score, no stars, no certificate.

import { Num, Select, TextField } from '../components/fields'
import { saveFile } from '../lib/download'
import { navigate } from '../nav/router'
import { projectTitle } from '../share/project'
import { useLoaded, type Loaded } from '../shell/useSite'
import { Waiting } from '../shell/tabs/Waiting'
import { basixOf, setBasix, setBasixDone } from './model'
import { TankOffer } from '../drainage/TankOffer'
import { planHotWater } from '../plan/library'
import { BASIX_LINKS, basixCsv, basixFileName, basixFacts, checklistRows, COOLING, FACADE_NAMES, FACADES, HEATING, HOT_WATER, LIGHTING, readyCount, WHEN_NEEDED } from './basix'
import { todayText } from '../shell/format'

const CONFIDENCE_TEXT = { read: 'Read', secondary: 'Summary', unverified: 'Unverified' }
const CONFIDENCE_TIP = {
  read: 'Read from the official page',
  secondary: 'From an official summary or explainer, not the legal text',
  unverified: 'Not confirmed yet: check before relying on it',
}

const m2 = (n: number) => `${n.toFixed(1)} m²`

/** The pool's answer, as a list like the others: a second tick box under the item's own was easy to mix up. */
const POOL: { id: 'no' | 'yes'; label: string }[] = [
  { id: 'no', label: 'None' },
  { id: 'yes', label: 'Yes, a pool or spa' },
]

export function BasixTab() {
  const d = useLoaded()
  return d ? <Basix d={d} /> : <Waiting />
}

function Basix({ d }: { d: Loaded }) {
  const { plan } = d
  const a = basixOf(plan)
  const facts = basixFacts(plan)
  const rows = checklistRows(facts, a)
  const ready = readyCount(rows, a)
  // What the plan draws (Design › Interior › Furniture), offered as the answer.
  const hotWater = planHotWater(plan)
  const split = plan.furniture.some(f => f.kind === 'ac-outdoor')
  const pool = plan.furniture.some(f => f.kind === 'pool')
  const download = () => {
    const title = projectTitle(plan)
    const date = todayText()
    saveFile(basixFileName(title), basixCsv(plan, title, date), 'text/csv')
  }
  return (
    <div className="basix">
      <p className="basix-lede">This doesn’t calculate a BASIX score or issue a certificate: it gathers what the BASIX tool will ask for.</p>
      <p className="muted small">{WHEN_NEEDED} Tick each item when you have an answer ready, then take the list to the tool.</p>
      <p className="basix-ready" aria-live="polite">
        {ready.done} of {ready.of} ready
      </p>

      <h3>From the plan</h3>
      <ul className="basix-list">
        {rows
          .filter(r => r.fromPlan)
          .map(r => (
            <li key={r.id} className="basix-row">
              <label className="check">
                <input type="checkbox" checked={!!a.done?.[r.id]} onChange={e => setBasixDone(r.id, e.target.checked)} />
                <span className="basix-item">{r.item}</span>
              </label>
              {r.id === 'glazing' ? (
                <dl className="stats basix-facades">
                  {FACADES.map(f => (
                    <FacadeRow key={f} name={FACADE_NAMES[f]} area={facts.glass[f]} />
                  ))}
                  {/* Windows and glass doors apart, adding to the total the facades add to. */}
                  <dt className="basix-split">Windows</dt>
                  <dd className="basix-split">{m2(facts.windowTotal)}</dd>
                  <dt>Glass doors</dt>
                  <dd>{m2(facts.doorTotal)}</dd>
                  <dt className="strong">All glass</dt>
                  <dd className="strong">{m2(facts.glassTotal)}</dd>
                  {facts.glazingRatio !== null && (
                    <>
                      <dt>Glazing to floor area</dt>
                      <dd>{(facts.glazingRatio * 100).toFixed(0)}%</dd>
                    </>
                  )}
                </dl>
              ) : r.id === 'orientation' && facts.living.length ? (
                <dl className="stats">
                  {facts.living.map((l, i) => (
                    <LivingRow key={i} room={l.room} main={l.main ? FACADE_NAMES[l.main] : null} />
                  ))}
                </dl>
              ) : (
                <div className="basix-value">{r.value}</div>
              )}
              {r.id === 'roof-tank' && <TankOffer plan={plan} />}
              <p className="muted small">{r.why}</p>
            </li>
          ))}
      </ul>
      <p className="muted small">
        Windows and glass doors count where they sit on an outside wall: sliding, stacker, bifold and double doors are glass unless you untick Glass door on the door’s card, and any other door counts once you tick it. Give a room the Living, Kitchen or Dining type and its orientation shows. Roof and tank come from{' '}
        <button className="link" onClick={() => navigate({ kind: 'app', area: 'review', tab: 'stormwater', view: 'plan' })}>
          Review › Stormwater
        </button>
        .
      </p>

      <h3>Your answers</h3>
      <ul className="basix-list">
        {rows
          .filter(r => !r.fromPlan)
          .map(r => (
            <li key={r.id} className="basix-row">
              <label className="check">
                <input type="checkbox" checked={!!a.done?.[r.id]} onChange={e => setBasixDone(r.id, e.target.checked)} />
                <span className="basix-item">{r.item}</span>
              </label>
              {r.id === 'insulation' && <TextField label="Ceiling, walls, floor (R-values)" value={a.insulation ?? ''} onCommit={v => setBasix({ insulation: v })} />}
              {r.id === 'hot-water' && <Select label="System" value={a.hotWater ?? 'undecided'} options={HOT_WATER} onChange={v => setBasix({ hotWater: v })} />}
              {r.id === 'hot-water' && hotWater && a.hotWater !== hotWater && (
                <p className="small">
                  The plan draws {hotWater === 'heat-pump' ? 'a heat pump' : 'an electric storage unit'}.{' '}
                  <button className="link" onClick={() => setBasix({ hotWater })}>
                    Use it
                  </button>
                </p>
              )}
              {r.id === 'heating' && <Select label="Heating" value={a.heating ?? 'undecided'} options={HEATING} onChange={v => setBasix({ heating: v })} />}
              {r.id === 'heating' && split && (a.heating ?? 'undecided') === 'undecided' && (
                <p className="small">
                  The plan draws a split system’s outdoor unit.{' '}
                  <button className="link" onClick={() => setBasix({ heating: 'reverse-cycle' })}>
                    Use reverse-cycle
                  </button>
                </p>
              )}
              {r.id === 'cooling' && <Select label="Cooling" value={a.cooling ?? 'undecided'} options={COOLING} onChange={v => setBasix({ cooling: v })} />}
              {r.id === 'cooling' && split && (a.cooling ?? 'undecided') === 'undecided' && (
                <p className="small">
                  The plan draws a split system’s outdoor unit.{' '}
                  <button className="link" onClick={() => setBasix({ cooling: 'reverse-cycle' })}>
                    Use reverse-cycle
                  </button>
                </p>
              )}
              {r.id === 'lighting' && <Select label="Fittings" value={a.lighting ?? 'undecided'} options={LIGHTING} onChange={v => setBasix({ lighting: v })} />}
              {r.id === 'pool' && (
                <>
                  <Select label="Planned" value={a.pool ? 'yes' : 'no'} options={POOL} onChange={v => setBasix({ pool: v === 'yes' })} />
                  {pool && !a.pool && (
                    <p className="small">
                      The plan draws a pool.{' '}
                      <button className="link" onClick={() => setBasix({ pool: true })}>
                        Use it
                      </button>
                    </p>
                  )}
                  {a.pool && <Num label="Its size" value={a.poolLitres ?? 0} unit="L" decimals={0} min={0} onCommit={v => setBasix({ poolLitres: Math.round(v) })} />}
                </>
              )}
              <p className="muted small">{r.why}</p>
            </li>
          ))}
      </ul>

      <div className="row">
        <button className="secondary" onClick={download} data-view-reads>
          Download the checklist (CSV)
        </button>
      </div>

      <h3>The official tool</h3>
      <ul className="basix-links">
        {BASIX_LINKS.map(l => (
          <li key={l.url}>
            <a href={l.url} target="_blank" rel="noreferrer">
              {l.label}
            </a>{' '}
            <span className={`conf ${l.confidence}`} title={CONFIDENCE_TIP[l.confidence]}>
              {CONFIDENCE_TEXT[l.confidence]}
            </span>
            <div className="muted small">{l.note}</div>
          </li>
        ))}
      </ul>
      <p className="muted small explain">The certificate comes from the BASIX tool, usually through an energy assessor. Nothing here is a rating.</p>
    </div>
  )
}

function FacadeRow({ name, area }: { name: string; area: number }) {
  return (
    <>
      <dt>{name}</dt>
      <dd>{m2(area)}</dd>
    </>
  )
}

function LivingRow({ room, main }: { room: string; main: string | null }) {
  return (
    <>
      <dt>{room}</dt>
      <dd>{main ? `mostly ${main.toLowerCase()}` : 'no outside windows or glass doors yet'}</dd>
    </>
  )
}
