// What the live section strip says to a screen reader: what the section shows of the ground
// (AP-14), and what its level buttons do and did (AP-13). The drawing itself is one picture.

import type { SectionDrawing } from '../sections/section'

type Pt = [number, number]

/** The height of a run of ground at a distance along the line, or null off its ends. */
function heightAt(runs: Pt[][], s: number): number | null {
  for (const run of runs)
    for (let i = 1; i < run.length; i++) {
      const [s0, z0] = run[i - 1]
      const [s1, z1] = run[i]
      if (s >= Math.min(s0, s1) && s <= Math.max(s0, s1)) return s1 === s0 ? z0 : z0 + ((z1 - z0) * (s - s0)) / (s1 - s0)
    }
  return null
}

/** The deepest cut and fill along the line (m), where the finished ground is below or above the natural. */
export function deepestAlong(d: Pick<SectionDrawing, 'natural' | 'finished'>): { cut: number; fill: number } {
  let cut = 0
  let fill = 0
  for (const run of d.finished)
    for (const [s, z] of run) {
      const n = heightAt(d.natural, s)
      if (n === null) continue
      cut = Math.max(cut, n - z)
      fill = Math.max(fill, z - n)
    }
  return { cut, fill }
}

/**
 * "Live section through the house, west to east: ground from RL 44.10 to RL 46.20, cut up to 1.52 m
 * deep and fill up to 0.80 m deep along it, 1 retaining wall."
 */
export function stripSummary(d: Pick<SectionDrawing, 'natural' | 'finished' | 'retaining' | 'ends'>): string {
  const head = `Live section through the house, ${d.ends[0]} to ${d.ends[1]}`
  const zs = d.natural.flat().map(p => p[1])
  if (!zs.length) return `${head}.`
  const parts = [`ground from RL ${Math.min(...zs).toFixed(2)} to RL ${Math.max(...zs).toFixed(2)}`]
  const { cut, fill } = deepestAlong(d)
  const deep = [cut >= 0.01 ? `cut up to ${cut.toFixed(2)} m deep` : null, fill >= 0.01 ? `fill up to ${fill.toFixed(2)} m deep` : null].filter(Boolean)
  parts.push(deep.length ? `${deep.join(' and ')} along it` : 'no cut or fill along it')
  if (d.retaining.length) parts.push(`${d.retaining.length} retaining wall${d.retaining.length === 1 ? '' : 's'}`)
  return `${head}: ${parts.join(', ')}.`
}

/** What a level's button in the strip does, for a screen reader: the hover tip said it only to a mouse (AP-13). */
export const BAND_KEYS = 'Enter draws on this level. The up and down arrow keys move its floor 10 mm, or 100 mm with Shift.'

/** What a screen reader hears after the arrow keys moved a floor: "Living level floor RL 45.84". */
export const floorSaid = (name: string, rl: number) => `${name} floor RL ${rl.toFixed(2)}`

/** A level's name on a phone's band, which covered a third of the drawing (AP-17): "Living" for "Living level", "Ground" for "Ground floor". */
export function bandName(name: string): string {
  const words = name.trim().split(/\s+/)
  return words.length > 1 && /^(level|floor|storey)$/i.test(words[words.length - 1]) ? words.slice(0, -1).join(' ') : name
}
