import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseDxf } from '../../lib/dxf'
import { analyzeLayers } from '../../lib/survey'
import { detectFile } from '../../safety/files'
import { guessCount } from '../layersSeen'

const guesses = (name: string, as = name) => {
  const f = detectFile(as, readFileSync(`samples/${name}`, 'utf8'))
  if (f.kind !== 'survey') throw new Error('not a survey')
  return guessCount(analyzeLayers(parseDxf(f.survey.dxfText)), f.survey)
}

describe('the "Survey layers: 2 guesses" badge (site-36)', () => {
  it('counts none for a CSV or LandXML file: the app named those layers itself', () => {
    expect(guesses('sample-block.csv')).toBe(0)
    expect(guesses('sample-block.csv', 'levels.txt')).toBe(0)
    expect(guesses('sample-block.xml')).toBe(0)
  })
  it('still counts them for a DXF, whatever it is called', () => {
    expect(guesses('sample-block.dxf')).toBeGreaterThan(0)
    expect(guesses('sample-block.dxf', 'survey.txt')).toBeGreaterThan(0)
  })
})
