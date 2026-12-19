// Landscaping's cards: the tool card's settings for the next path, steps, bed or fence; the
// inspector's card for the one picked (its settings, what it does on the ground and its own cut and
// fill); and the list in Design › Ground › Cut and fill with each piece's volumes.

import { Num, Select, TextField } from '../components/fields'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { usePlan } from '../plan/store'
import type { Plan } from '../plan/model'
import type { Earth } from '../plan/useEarthworks'
import {
  BOUNDARY_FENCE_MAX,
  fenceNotes,
  FLIGHT_MAX,
  gradeWords,
  LANDING,
  PATH_STEEP,
  PATH_STEPS,
  POOL_BARRIER,
  STEP_GOING,
  STEP_RISE,
  stepsWords,
  type LandFacts,
  type Volumes,
} from './calc'
import {
  BED_EDGES,
  FENCE_HEIGHT,
  FENCE_TYPES,
  landById,
  landName,
  LAND_NAMES,
  PAVINGS,
  STEP_MATERIALS,
  updateLand,
  type LandPiece,
  type LandTool,
} from './model'
import { useLandDefaults } from './store'
import { landTotals, useLandFacts } from './facts'
import { mmText } from '../shell/format'

const commit = (f: (p: Plan) => Plan) => usePlan.getState().commit(f)
const set = (id: string, patch: Partial<LandPiece>) => commit(p => updateLand(p, id, patch))
const m3 = (v: number) => (v < 0.05 ? '–' : v.toFixed(1))

const FALLS = [100, 80, 60, 40, 30, 20, 14, 12, 10, 8]

// ---------------------------------------------------------------------------
// The tool card

export function LandToolOptions({ tool }: { tool: LandTool }) {
  const d = useLandDefaults()
  if (tool === 'path')
    return (
      <div className="tool-options">
        <Num label="Width" unit="mm" value={d.path.width} min={0.3} max={10} onCommit={width => d.set('path', { width })} />
        <Select label="Paving" value={d.path.paving} options={PAVINGS} onChange={paving => d.set('path', { paving })} />
      </div>
    )
  if (tool === 'steps')
    return (
      <div className="tool-options">
        <Num label="Width" unit="mm" value={d.steps.width} min={0.5} max={10} onCommit={width => d.set('steps', { width })} />
        <Select label="Built of" value={d.steps.material} options={STEP_MATERIALS} onChange={material => d.set('steps', { material })} />
      </div>
    )
  if (tool === 'bed')
    return (
      <div className="tool-options">
        <Select
          label="Bed"
          value={d.bed.sunk ? 'sunk' : 'raised'}
          options={[
            { id: 'raised', label: 'Raised' },
            { id: 'sunk', label: 'Sunk' },
          ]}
          onChange={v => d.set('bed', { sunk: v === 'sunk', ...(v === 'sunk' && d.bed.edge === 'sleeper' ? { edge: 'steel' as const } : {}) })}
        />
        <Num label={d.bed.sunk ? 'Depth' : 'Edge height'} unit="mm" value={d.bed.height} min={0.05} max={2} onCommit={height => d.set('bed', { height })} />
        <Select label="Edge" value={d.bed.edge} options={BED_EDGES} onChange={edge => d.set('bed', { edge })} />
      </div>
    )
  return (
    <div className="tool-options">
      <Select label="Type" value={d.fence.type} options={FENCE_TYPES} onChange={type => d.set('fence', { type, height: FENCE_HEIGHT[type] })} />
      <Num label="Height" unit="mm" value={d.fence.height} min={0.3} max={4} onCommit={height => d.set('fence', { height })} />
      <Select
        label="On a slope"
        value={d.fence.raked ? 'raked' : 'stepped'}
        options={[
          { id: 'stepped', label: 'Stepped panels' },
          { id: 'raked', label: 'Raked with the ground' },
        ]}
        onChange={v => d.set('fence', { raked: v === 'raked' })}
      />
    </div>
  )
}

// ---------------------------------------------------------------------------
// The inspector's card

function VolumeLine({ v, soil }: { v: Volumes; soil?: boolean }) {
  return (
    <p className="small land-volumes" aria-label="Its own cut and fill">
      <span>Cut {m3(v.cut)} m³</span>
      {soil ? <span>Soil {m3(v.soil)} m³</span> : <span>Fill {m3(v.fill)} m³</span>}
      <span className="muted">in Design › Ground › Cut and fill and Review › Estimate</span>
    </p>
  )
}

export function LandSelection({ plan, survey, terrain, earth, id }: { plan: Plan; survey: Survey; terrain: Terrain; earth: Earth | null | undefined; id: string }) {
  const all = useLandFacts(plan, survey, terrain, earth)
  const f = all.find(x => x.piece.id === id)
  const piece = landById(plan, id)
  if (!piece || !f) return null
  return (
    <section className="selection land-card">
      <TextField label="Name" value={piece.name ?? ''} onCommit={name => set(id, { name: name.trim() || undefined })} />
      {f.kind === 'path' && <PathFields f={f} />}
      {f.kind === 'steps' && <StepsFields f={f} />}
      {f.kind === 'bed' && <BedFields f={f} />}
      {f.kind === 'fence' && <FenceFields f={f} />}
      <VolumeLine v={f.facts.volumes} soil={f.kind === 'bed' && !f.piece.sunk} />
      <p className="muted small">Drag it to move it, or a corner’s handle to reshape it. Delete takes it away.</p>
    </section>
  )
}

function PathFields({ f }: { f: Extract<LandFacts, { kind: 'path' }> }) {
  const p = f.piece
  const x = f.facts
  const falls = FALLS.includes(p.fall ?? 0) || !p.fall ? FALLS : [...FALLS, p.fall].sort((a, b) => b - a)
  const options = [{ id: 0, label: 'Follows the ground' }, ...falls.map(n => ({ id: n, label: `A set fall of 1 in ${n}` }))]
  return (
    <>
      <Num label="Width" unit="mm" value={p.width} min={0.3} max={10} onCommit={width => set(p.id, { width })} />
      <Select label="Paving" value={p.paving} options={PAVINGS} onChange={paving => set(p.id, { paving })} />
      <Select<number> label="Levels" value={p.fall ?? 0} options={options} onChange={n => set(p.id, n ? { fall: n } : { fall: undefined, rises: undefined, from: undefined })} />
      {p.fall && (
        <>
          <Select
            label="From its first point"
            value={p.rises ? 'up' : 'down'}
            options={[
              { id: 'down', label: 'It falls' },
              { id: 'up', label: 'It rises' },
            ]}
            onChange={v => set(p.id, { rises: v === 'up' ? true : undefined })}
          />
          <Num label="Level at its first point" unit="RL" value={x.start} onCommit={from => set(p.id, { from: Math.round(from * 1000) / 1000 })} />
        </>
      )}
      <dl className="stats land-facts">
        <dt>Length · area</dt>
        <dd>
          {x.length.toFixed(1)} m · {x.area.toFixed(1)} m²
        </dd>
        <dt>Levels, start to end</dt>
        <dd>
          RL {x.start.toFixed(2)} to {x.end.toFixed(2)}
        </dd>
        <dt>{p.fall ? 'Fall' : 'Steepest'}</dt>
        <dd>{gradeWords(x.steepest)}</dd>
      </dl>
      {x.verdict === 'steps' ? (
        <p className="notice small">
          Steeper than 1 in {Math.round(1 / PATH_STEPS)} somewhere along it: too steep to walk safely in the wet. Make that part outdoor steps (the Steps tool), or give the path a set
          fall and let the ground be cut and filled to it.
        </p>
      ) : x.verdict === 'steep' ? (
        <p className="notice small">
          Steeper than 1 in {Math.round(1 / PATH_STEEP)}: steep for a pram, a wheelchair or a wheelie bin (AS 1428.1’s steepest ramp). Fine to walk; for access, give it a set fall
          of 1 in 14 or flatter.
        </p>
      ) : null}
      <p className="muted small">The paving’s base is dug out under it; with a set fall the ground is cut and filled to its level too.</p>
    </>
  )
}

function StepsFields({ f }: { f: Extract<LandFacts, { kind: 'steps' }> }) {
  const p = f.piece
  const x = f.facts
  return (
    <>
      <Num label="Width" unit="mm" value={p.width} min={0.5} max={10} onCommit={width => set(p.id, { width })} />
      <Select label="Built of" value={p.material} options={STEP_MATERIALS} onChange={material => set(p.id, { material })} />
      <Num label="Level at its start" unit="RL" value={p.at?.a ?? (x.bottom === 'a' ? x.zBottom : x.zTop)} onCommit={a => set(p.id, { at: { ...p.at, a: Math.round(a * 1000) / 1000 } })} />
      <Num label="Level at its end" unit="RL" value={p.at?.b ?? (x.bottom === 'b' ? x.zBottom : x.zTop)} onCommit={b => set(p.id, { at: { ...p.at, b: Math.round(b * 1000) / 1000 } })} />
      {p.at && (
        <button className="link small" onClick={() => set(p.id, { at: undefined })}>
          Follow the ground at both ends
        </button>
      )}
      <dl className="stats land-facts">
        <dt>Rise</dt>
        <dd>{mmText(x.rise)}</dd>
        <dt>Steps</dt>
        <dd>{stepsWords(x)}</dd>
        {x.risers > 1 && (
          <>
            <dt>2R + G</dt>
            <dd>{mmText(x.twoRG)}</dd>
            <dt>Run · drawn</dt>
            <dd>
              {x.run.toFixed(2)} m · {x.length.toFixed(2)} m
            </dd>
          </>
        )}
      </dl>
      {x.risers > 1 && x.length - x.run > 0.3 && (
        <p className="muted small">The other {(x.length - x.run).toFixed(2)} m is level ground at the foot of the steps, cut and filled to it. Shorten the steps to leave the ground as it is.</p>
      )}
      {x.short && (
        <p className="notice small">
          Too short for comfortable steps: {x.risers} risers need at least {x.needs.toFixed(2)} m at {mmText(STEP_GOING.min)} goings
          {x.landings ? ` with ${x.landings === 1 ? 'a landing' : `${x.landings} landings`}` : ''}, and it’s drawn {x.length.toFixed(2)} m. Drag an end out.
        </p>
      )}
      {x.rules.some(r => !r.ok) && (
        <p className="notice small">
          Outside the NCC’s limits for a stair (Housing Provisions 11.2.2):{' '}
          {x.rules
            .filter(r => !r.ok)
            .map(r => `${r.id === 'twoRG' ? r.label : r.label.toLowerCase()} ${mmText(r.value)}, allowed ${mmText(r.range[0])}–${mmText(r.range[1])}`)
            .join('; ')}
          .
        </p>
      )}
      {x.risers === 1 && x.riser < 0.115 && <p className="notice small">A single step under 115 mm is easily missed and tripped on: a short ramp or a gentle slope is safer.</p>}
      <p className="muted small">
        Worked out for comfort outside: risers {mmText(STEP_RISE.comfort[0])}–{mmText(STEP_RISE.comfort[1])} and goings of {mmText(STEP_GOING.min)} or more, inside the NCC’s limits, with a{' '}
        {mmText(LANDING)} landing at least every {FLIGHT_MAX} risers. More than one riser wants a handrail; a drop over 1 m beside them, a balustrade.
      </p>
    </>
  )
}

function BedFields({ f }: { f: Extract<LandFacts, { kind: 'bed' }> }) {
  const p = f.piece
  const x = f.facts
  return (
    <>
      <Select
        label="Bed"
        value={p.sunk ? 'sunk' : 'raised'}
        options={[
          { id: 'raised', label: 'Raised, filled with soil' },
          { id: 'sunk', label: 'Sunk into the ground' },
        ]}
        onChange={v => set(p.id, { sunk: v === 'sunk' ? true : undefined })}
      />
      <Num label={p.sunk ? 'Depth' : 'Edge height'} unit="mm" value={p.height} min={0.05} max={2} onCommit={height => set(p.id, { height })} />
      <Select label="Edge" value={p.edge} options={BED_EDGES} onChange={edge => set(p.id, { edge })} />
      <dl className="stats land-facts">
        <dt>Area · edge</dt>
        <dd>
          {x.area.toFixed(1)} m² · {x.perimeter.toFixed(1)} m
        </dd>
        {x.face > 0 && (
          <>
            <dt>Edge face</dt>
            <dd>{x.face.toFixed(1)} m²</dd>
          </>
        )}
        <dt>{p.sunk ? 'Dug out' : 'Soil to fill it'}</dt>
        <dd>{(p.sunk ? x.volumes.cut : x.volumes.soil).toFixed(2)} m³</dd>
      </dl>
      {!p.sunk && p.height > 0.6 && <p className="notice small">An edge over 600 mm holds back soil like a retaining wall: build it as one, to an engineer’s design if it’s over 1 m.</p>}
    </>
  )
}

function FenceFields({ f }: { f: Extract<LandFacts, { kind: 'fence' }> }) {
  const p = f.piece
  const x = f.facts
  const notes = fenceNotes(p, x)
  return (
    <>
      <Select label="Type" value={p.type} options={FENCE_TYPES} onChange={type => set(p.id, { type, ...(type === 'pool' && p.height < POOL_BARRIER.height ? { height: POOL_BARRIER.height } : {}) })} />
      <Num label="Height" unit="mm" value={p.height} min={0.3} max={4} onCommit={height => set(p.id, { height })} />
      <Select
        label="On a slope"
        value={p.raked ? 'raked' : 'stepped'}
        options={[
          { id: 'stepped', label: 'Stepped panels' },
          { id: 'raked', label: 'Raked with the ground' },
        ]}
        onChange={v => set(p.id, { raked: v === 'raked' ? true : undefined })}
      />
      <dl className="stats land-facts">
        <dt>Length · posts</dt>
        <dd>
          {x.length.toFixed(1)} m · {x.posts}
        </dd>
        <dt>Tallest above the ground</dt>
        <dd>{mmText(x.tallest)}</dd>
        <dt>Along</dt>
        <dd>{x.onBoundary ? 'the boundary' : 'inside the block'}</dd>
      </dl>
      {notes.map(n => (
        <p key={n.text} className={n.warn ? 'notice small' : 'muted small'}>
          {n.text}
        </p>
      ))}
      {!x.onBoundary && p.type !== 'pool' && p.height > BOUNDARY_FENCE_MAX + 0.005 && (
        <p className="muted small">Over {BOUNDARY_FENCE_MAX} m: check whether it needs approval where it stands.</p>
      )}
    </>
  )
}

// ---------------------------------------------------------------------------
// Design › Ground › Cut and fill's list

/** Each piece of landscaping with its own cut and fill, a button that picks it, and the landscaping's totals. */
export function LandscapeList({ plan, survey, terrain, earth, inTotals = true }: { plan: Plan; survey: Survey; terrain: Terrain; earth: Earth | null; inTotals?: boolean }) {
  const facts = useLandFacts(plan, survey, terrain, earth)
  if (!facts.length) return null
  const t = landTotals(facts)
  return (
    <section className="cf-things land-levelling" aria-label="Landscaping">
      <h4>Landscaping</h4>
      <ul className="cf-thing-list land-list">
        {facts.map(f => (
          <li key={f.piece.id} className="cf-thing">
            <button className="link" onClick={() => usePlan.getState().select({ type: 'land', id: f.piece.id })} title="Pick it on the plan (its card opens)">
              <strong>{landName(f.piece)}</strong>
            </button>
            <span className="muted small">{f.piece.name ? LAND_NAMES[f.piece.kind] : ''}</span>
            <span className="cf-thing-vol">
              <span>Cut {m3(f.facts.volumes.cut)}</span>
              {f.kind === 'bed' && !f.piece.sunk ? <span>Soil {m3(f.facts.volumes.soil)}</span> : <span>Fill {m3(f.facts.volumes.fill)}</span>}
              <span className="muted">m³</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="muted small">
        {inTotals ? 'In the totals above: ' : 'Its own: '}cut {t.cut.toFixed(1)} m³, fill {t.fill.toFixed(1)} m³{inTotals ? ' of them are the landscaping’s' : ''}
        {t.soil >= 0.05 ? `; the ${t.soil.toFixed(1)} m³ of soil for raised beds is bought in, not the site’s fill` : ''}.
      </p>
    </section>
  )
}
