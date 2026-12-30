// The button by the house's floor level (Design › Ground › Place) that looks for a floor where the
// checks pass (./floorSearch.ts), says what it found with the cut and fill there, and moves the floor
// only when asked, in one undo step. The levels are tried on the earthworks worker; where there's
// none, on the page, one at a time with a rest between.

import { useEffect, useRef, useState } from 'react'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { workAside } from '../plan/earthAway'
import type { Plan } from '../plan/model'
import type { Earth } from '../plan/useEarthworks'
import { useProjects } from '../projects/session'
import { levelWords } from '../start/sketch'
import { winterDay } from '../sun/facts'
import { mapNorthNow } from '../sun/mapNorth'
import { useFailsContext } from './countFails'
import { moveFloorTo } from './floorMove'
import { tryFloors, type FloorFound } from './floorSearch'

interface Props {
  plan: Plan
  survey: Survey
  terrain: Terrain
  earth: Earth | null
}

const m3 = (v: number) => `${v.toFixed(1)} m³`
const list = (names: string[]) => names.map((n, i) => (i ? n.charAt(0).toLowerCase() + n.slice(1) : n)).join(', ')

export function FloorFind({ plan, survey, terrain, earth }: Props) {
  const { trees, dem, planning } = useFailsContext(plan, survey, terrain, earth)
  const [got, setGot] = useState<FloorFound | 'working' | null>(null)
  const off = useRef<(() => void) | null>(null)
  const stop = () => {
    off.current?.()
    off.current = null
    setGot(null)
  }
  // What it found is for the plan it was asked about: a change (or an undo) puts it away.
  useEffect(() => stop, [plan, survey, terrain, trees, dem, planning])
  const sketch = !!useProjects().opened?.survey?.sketch
  if (!earth?.platforms.length) return null

  const find = () => {
    stop()
    setGot('working')
    const ask = { plan, fails: { trees, dem, planning }, date: winterDay() }
    const done = (f: FloorFound) => {
      off.current = null
      setGot(f)
    }
    const here = () => {
      const tries = tryFloors(ask, survey, terrain, earth)
      let t: ReturnType<typeof setTimeout>
      const next = () => {
        const r = tries.next()
        if (r.done) done(r.value)
        else t = setTimeout(next, 0)
      }
      t = setTimeout(next, 30)
      off.current = () => clearTimeout(t)
    }
    off.current = workAside({ kind: 'floor', ask, north: mapNorthNow() }, f => (f ? done(f) : here()))
    if (!off.current) here()
  }
  if (!got)
    return (
      <div className="row floor-find">
        <button className="secondary" onClick={find}>
          Find a floor that passes the checks
        </button>
      </div>
    )
  if (got === 'working')
    return (
      <div className="floor-find cf-balance-card">
        <p className="muted small" role="status">
          Trying about 40 floor levels…
        </p>
        <div className="row">
          <button className="secondary" onClick={stop}>
            Cancel
          </button>
        </div>
      </div>
    )
  return <FloorFindResult f={got} sketch={sketch} close={stop} />
}

/** What the levels tried came to, and the button to use the one that passes. */
export function FloorFindResult({ f, sketch, close }: { f: FloorFound; sketch: boolean; close: () => void }) {
  const { now, best, closest, other } = f
  const rl = (v: number) => levelWords(v, sketch)
  const passes = other.length ? 'passes everything a floor level can change' : 'passes everything'
  return (
    <section className="floor-find cf-balance-card" aria-label="A floor that passes the checks">
      <p className="small" role="status">
        <b>{f.fine ? `${rl(now.rl)}, the floor now, ${passes}.` : best ? `${rl(best.rl)} ${passes}.` : 'No floor level passes here: move the house or add walls.'}</b>
      </p>
      {best && (
        <table className="cf-delta">
          <thead>
            <tr>
              <th scope="col" />
              <th scope="col">Now</th>
              <th scope="col">After</th>
            </tr>
          </thead>
          <tbody>
            {[
              ['Floor', rl(now.rl), rl(best.rl)],
              ['Cut', m3(now.cut), m3(best.cut)],
              ['Fill', m3(now.fill), m3(best.fill)],
            ].map(([name, a, b]) => (
              <tr key={name} className={a !== b ? 'changed' : undefined}>
                <th scope="row">{name}</th>
                <td>{a}</td>
                <td>{b}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {closest && (
        <p className="muted small">
          Tried {rl(f.from)} to {rl(f.to)}. {rl(closest.rl)} comes closest, and still fails: {list(closest.fails)}.
        </p>
      )}
      {other.length > 0 && <p className="muted small">Fails at every floor level tried: {list(other)}.</p>}
      <div className="row">
        {best && (
          <button className="primary" onClick={() => moveFloorTo(best.rl, rl(best.rl))}>
            Use {rl(best.rl)}
          </button>
        )}
        <button className="secondary" onClick={close}>
          {best ? 'Cancel' : 'Close'}
        </button>
      </div>
    </section>
  )
}
