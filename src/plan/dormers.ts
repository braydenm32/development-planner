// Where a dormer can go on a roof, and a new one's settings (the roof builds it: ./roof.ts).

import { newId, type Dormer, type Plan, type Roof } from './model'
import { simplifyRing } from './roof'

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']

/** The roof's sides a dormer can stand on: every edge but a gable end, named by its length and the way it faces. */
export function dormerSides(plan: Plan, roof: Roof): { id: number; label: string; length: number }[] {
  const n = roof.pts.length
  const gableEnd = (i: number) => (roof.type === 'gable' || roof.type === 'dutch') && !!roof.gables[i]
  const kept = new Set(simplifyRing(roof.pts).edges)
  return roof.pts.flatMap((a, i) => {
    if (gableEnd(i) || !kept.has(i)) return []
    const b = roof.pts[(i + 1) % n]
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (length < 1) return []
    // Outward from the outline (it runs anticlockwise), turned into the site's frame by the house's rotation.
    const t = ((plan.placement?.rotation ?? 0) * Math.PI) / 180
    const ox = (b[1] - a[1]) / length
    const oy = -(b[0] - a[0]) / length
    const ex = ox * Math.cos(t) - oy * Math.sin(t)
    const ny = ox * Math.sin(t) + oy * Math.cos(t)
    const bearing = ((Math.atan2(ex, ny) * 180) / Math.PI + 360) % 360
    return [{ id: i, label: `${length.toFixed(1)} m side, facing ${COMPASS[Math.round(bearing / 45) % 8]}`, length }]
  })
}

/** A new dormer: in the middle of the longest side that has none yet, or of the longest side when every side has one. */
export function newDormer(plan: Plan, roof: Roof): Dormer | null {
  const sides = dormerSides(plan, roof)
  if (!sides.length) return null
  const used = new Set((roof.dormers ?? []).map(d => d.edge))
  const free = sides.filter(s => !used.has(s.id))
  const side = (free.length ? free : sides).reduce((a, b) => (b.length > a.length + 1e-9 ? b : a))
  return { id: newId('dormer'), edge: side.id, at: 0.5, width: 1.8, type: 'gable', pitch: roof.pitch }
}
