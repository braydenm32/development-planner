// A picked roof's newer fields: whether it follows the walls under it (with Fit to walls again
// when it doesn't), a Dutch gable's gablet, and its dormers (added in the middle of a free side, or
// placed by a click on a side of the roof on the plan; each with its own front wall and setback).

import { useEffect } from 'react'
import { DEFAULT_GABLET, DORMER_FRONT, DORMER_SETBACK, fallText, MAX_FALL, MAX_GABLET, slopeAsDegrees, MIN_GABLET, type RoofGeometry } from '../plan/roof'
import type { Dormer, Plan, Roof } from '../plan/model'
import { dormerFit, dormerMisfitText, dormerSides, newDormer, placeDormer, useDormerPlace } from '../plan/dormers'
import { roofFollowsWalls } from '../plan/roofFollow'
import { forTouch } from '../phone/words'
import { Num, Select } from './fields'

/** Follows the walls, or was reshaped by hand: then a way back. */
export function RoofWallsNote({ plan, roof, onFit }: { plan: Plan; roof: Roof; onFit: () => void }) {
  if (roofFollowsWalls(plan, roof)) return <p className="muted small explain">It follows the walls under it: move, add or delete an outside wall and the roof moves with it.</p>
  // Made by Roof one building over the part of a level no storey covers: made again, not fitted.
  if (roof.auto) return <p className="muted small explain">Roof one building made it over the part of the level with nothing built over it. If the walls change, click inside them again with the Roof tool to remake it.</p>
  return (
    <>
      <p className="notice small" role="note">
        Its outline was drawn or changed by hand, so it doesn’t follow the walls under it.
      </p>
      <div className="row">
        <button className="secondary" onClick={onFit}>
          Fit to walls again
        </button>
      </div>
    </>
  )
}

export function GabletField({ roof, set }: { roof: Roof; set: (patch: Partial<Roof>) => void }) {
  return (
    <>
      <Num label="Gablet height" unit="mm" value={roof.gablet ?? DEFAULT_GABLET} min={MIN_GABLET} max={MAX_GABLET} onCommit={gablet => set({ gablet })} />
      <p className="muted small">{forTouch('Click')} the G and H markers on the plan to choose which ends have a gablet (G) and which are hipped (H).</p>
    </>
  )
}

const TYPES: { id: Dormer['type']; label: string }[] = [
  { id: 'gable', label: 'Gable' },
  { id: 'shed', label: 'Shed (one slope)' },
]

export function DormerFields({ plan, roof, g, set }: { plan: Plan; roof: Roof; g: RoofGeometry; set: (patch: Partial<Roof>) => void }) {
  const placing = useDormerPlace(s => s.roof === roof.id)
  // Placing stops when the card goes (another thing picked, the roof deleted) or shows another roof.
  useEffect(() => () => placeDormer(null), [roof.id])
  if (roof.type !== 'hip' && roof.type !== 'gable' && roof.type !== 'dutch') return null
  const dormers = roof.dormers ?? []
  const sides = dormerSides(plan, roof)
  const change = (id: string, patch: Partial<Dormer>) => set({ dormers: dormers.map(d => (d.id === id ? { ...d, ...patch } : d)) })
  const add = newDormer(plan, roof)
  return (
    <div className="dormers">
      <h3>Dormers</h3>
      {dormers.map((d, k) => {
        const side = sides.find(s => s.id === d.edge)
        const options = side ? sides : [{ id: d.edge, label: 'A gable end (move it to a side)', length: 0 }, ...sides]
        const length = side?.length ?? 0
        // Only asked when the roof leaves one out, so a roof whose dormers fit builds nothing more.
        const fit = g.issues?.length ? dormerFit(roof, d) : null
        return (
          <fieldset key={d.id} className="dormer">
            <legend>Dormer {k + 1}</legend>
            {fit && !fit.fits && (
              <>
                <p className="notice small" role="note">
                  {dormerMisfitText(roof, fit, `Dormer ${k + 1}`)}
                </p>
                {fit.pitch !== null && (
                  <div className="row">
                    <button className="secondary" onClick={() => set({ pitch: fit.pitch! })}>
                      Make the roof {fit.pitch}°
                    </button>
                  </div>
                )}
              </>
            )}
            <Select<number> label="On the" value={d.edge} options={options} onChange={edge => change(d.id, { edge })} />
            <Select<Dormer['type']> label="Type" value={d.type} options={TYPES} onChange={type => change(d.id, { type, ...(type === 'shed' && d.pitch >= roof.pitch ? { pitch: Math.max(3, Math.min(5, roof.pitch - 5)) } : {}) })} />
            <Num label="Width" unit="mm" value={d.width} min={0.6} max={Math.max(0.6, length)} onCommit={width => change(d.id, { width })} />
            {length > 0 && <Num label="Middle, from the left corner" unit="mm" value={d.at * length} min={0} max={length} onCommit={v => change(d.id, { at: v / length })} />}
            <Num label="Pitch" unit="°" value={d.pitch} min={1} max={75} onCommit={pitch => change(d.id, { pitch })} />
            <Num label="Front wall height" unit="mm" value={d.front ?? DORMER_FRONT} min={0.3} max={3} onCommit={front => change(d.id, { front })} />
            <Num label="Set back from the wall" unit="mm" value={d.setback ?? DORMER_SETBACK} min={0} max={3} onCommit={setback => change(d.id, { setback })} />
            <div className="row">
              <button className="secondary" onClick={() => set({ dormers: dormers.filter(x => x.id !== d.id) })}>
                Remove dormer
              </button>
            </div>
          </fieldset>
        )
      })}
      {dormers.length > 0 && <p className="muted small explain">The left corner is on your left looking at that side from outside. A dormer’s own roof counts in the roof area, less the roof it stands on.</p>}
      {add && (
        <div className="row">
          <button className="secondary" onClick={() => set({ dormers: [...dormers, add] })}>
            Add a dormer
          </button>
          {/* Or put it where it goes: a click on one of the roof's sides, along it where the click is. */}
          <button className="secondary" aria-pressed={placing} onClick={() => placeDormer(placing ? null : roof.id)}>
            {placing ? 'Stop placing' : forTouch('Click to place')}
          </button>
        </div>
      )}
      {placing && <p className="notice small" role="status">{forTouch('Click one of the roof’s sides on the plan, where along it the dormer goes.')}</p>}
    </div>
  )
}

/** Where the roof meets a storey instead of open eaves: said once, beside its fields. */
export function RoofSidesNote({ roof }: { roof: Roof }) {
  const walls = roof.sides?.filter(sd => sd === 'wall').length ?? 0
  const gutters = roof.sides?.filter(sd => sd === 'gutter').length ?? 0
  if (!walls && !gutters) return null
  return (
    <p className="muted small explain">
      {walls > 0 && `It rises to the wall of the storey above on ${walls === 1 ? 'one side' : `${walls} sides`} and stops there, with no overhang. `}
      {gutters > 0 && `It meets the wall of a higher level beside it on ${gutters === 1 ? 'one side' : `${gutters} sides`}, with no overhang there.`}
    </p>
  )
}

/** A flat roof's fall, in degrees or typed as 1 in N, and which way it falls. */
export function FallField({ value, onCommit, picked }: { value: number; onCommit: (fall: number) => void; picked?: boolean }) {
  return (
    <>
      <Num label="Fall" unit="°" decimals={2} value={value} min={0} max={MAX_FALL} tidy={slopeAsDegrees} onCommit={onCommit} />
      <p className="muted small explain">
        {value > 0 ? `${fallText(value)}. ` : 'Dead level. '}Type degrees, or a slope such as 1 in 60.
        {picked && value > 0 && ` ${forTouch('Click')} a marker on the plan to choose the low side. The roof falls towards it.`}
      </p>
    </>
  )
}
