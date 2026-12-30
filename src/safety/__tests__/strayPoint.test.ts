import { describe, expect, it } from 'vitest'
import { MAX_GRID_NODES } from '../../lib/terrain'
import { detectFile, readSite } from '../files'

// Made-up spot levels with no boundary, so the outline of the points is the block. One stray row
// makes that outline a sliver kilometres long, which once asked for tens of millions of grid cells.

function csv(e0: number, n0: number, extra: string[] = []): string {
  const rows = ['Point,Easting,Northing,RL']
  let id = 1
  for (let i = 0; i <= 6; i++) for (let j = 0; j <= 9; j++) rows.push(`${id++},${e0 + i * 3},${n0 + j * 4},${(47 - i * 0.4 - j * 0.1).toFixed(2)}`)
  return [...rows, ...extra].join('\n')
}
const open = (text: string) => {
  const f = detectFile('levels.csv', text)
  if (f.kind !== 'survey') throw new Error('not a survey')
  return readSite(f.survey)
}
const far = (w: string[]) => w.filter(t => /a long way from the rest/.test(t))

describe('a survey with a point nowhere near the others', () => {
  it('builds its ground on a grid of a bounded size, and says which point is out', () => {
    for (const [e, n] of [[5000, 8000], [305000, 6208000]]) {
      const t = performance.now()
      const site = open(csv(e, n, ['999,0,0,0']))
      expect(performance.now() - t).toBeLessThan(15_000)
      expect(site.terrain.grid.z.length).toBeLessThan(MAX_GRID_NODES * 1.6)
      expect(site.terrain.stats.maxRL).toBeGreaterThan(40)
      expect(far(site.survey.warnings)).toHaveLength(1)
      expect(far(site.survey.warnings)[0]).toMatch(/^1 point .*easting 0\.00, northing 0\.00/)
    }
  })

  it('leaves a survey without one as it was: a 0.25 m grid and no such warning', () => {
    const site = open(csv(5000, 8000))
    expect(site.terrain.grid.cell).toBe(0.25)
    expect(far(site.survey.warnings)).toHaveLength(0)
  })

  it('stands up to coordinates no survey has', () => {
    expect(open('E,N,RL\n1e15,1e15,10\n2e15,2e15,11\n3e15,1e15,12\n').terrain.grid.z.length).toBeLessThan(MAX_GRID_NODES * 1.6)
  })
})

it('does not open points that are all in one line, as they make no ground', () => {
  expect(() => detectFile('line.csv', 'E,N,RL\n1,1,10\n2,2,11\n3,3,12\n4,4,13\n')).toThrow(/line\.csv can’t be opened.*all in a line/)
})
