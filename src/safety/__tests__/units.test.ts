import 'fake-indexeddb/auto'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { dxf, lwpolyline, planeSurvey, point } from '../../lib/__tests__/fixtures'
import { CUT_SHORT, markedMetres, markedUnit, parseDxf } from '../../lib/dxf'
import { analyzeLayers, buildSurvey, guessRoles } from '../../lib/survey'
import { ensureProjects, projectsNow } from '../../projects/session'
import { readFile, readSite } from '../files'
import { openFile } from '../flows'
import { readBackLine } from '../readBack'
import { surveyReview } from '../review'
import { useSafety, type UnitsAsk } from '../store'
import { unitsDoubt } from '../units'
import { UnitsSheet } from '../UnitsSheet'

const marked = (code: number, text = planeSurvey()) => text.replace('$INSUNITS\n70\n6', `$INSUNITS\n70\n${code}`)
const file = (name: string, text: string) => new File([text], name)
const survey = (text: string) => {
  const doc = parseDxf(text)
  return buildSurvey(doc, guessRoles(analyzeLayers(doc)))
}

async function asked(): Promise<UnitsAsk> {
  for (let i = 0; i < 400; i++) {
    const a = useSafety.getState().units
    if (a) return a
    await new Promise(res => setTimeout(res, 1))
  }
  throw new Error('Nothing was asked.')
}

beforeAll(() => ensureProjects())
beforeEach(() => useSafety.setState({ review: null, layers: null, units: null, toast: null, busy: false }))

describe('a survey marked with the wrong unit (site-08)', () => {
  it('is only doubted when metres make a sensible block and its own unit doesn’t', () => {
    expect(markedUnit(planeSurvey())).toBeNull()
    expect(unitsDoubt(planeSurvey())).toBeNull()
    const d = unitsDoubt(marked(4))!
    expect(d.unit).toBe('millimetres')
    expect(d.asMarked).toBeLessThan(0.01)
    expect(d.inMetres).toBeGreaterThan(500)
    // Windows line ends and padded codes, as CAD programs write them.
    expect(unitsDoubt(marked(4).replace('$INSUNITS\n70\n4', '$INSUNITS\n 70\n     4').replace(/\n/g, '\r\n'))?.unit).toBe('millimetres')
    // Feet: 600 square feet is 56 m², small but possible land, so it's left alone.
    expect(unitsDoubt(marked(2))).toBeNull()
    // Really drawn in millimetres: a block of a sensible size as marked.
    const mm = dxf([lwpolyline('LOT', [[0, 0], [20000, 0], [20000, 30000], [0, 30000]], 0, true), ...[[0, 0], [20000, 0], [0, 30000]].map(([x, y]) => point('SPOTS', [x, y, 80000]))], 4)
    expect(survey(mm).boundary[2]).toEqual([20, 30])
    expect(unitsDoubt(mm)).toBeNull()
  })

  it('changes only the unit in the file', () => {
    const text = marked(4)
    expect(markedMetres(text)).toBe(planeSurvey())
    expect(markedMetres(planeSurvey())).toBe(planeSurvey())
  })

  it('asks before it opens, and opens in metres on Yes', async () => {
    const done = openFile(file('mm.dxf', marked(4)), { into: 'new' })
    const ask = await asked()
    expect(ask.fileName).toBe('mm.dxf')
    ask.answer('metres')
    await done
    expect(useSafety.getState().units).toBeNull()
    expect(readSite(projectsNow().opened!.survey!).terrain.stats.area).toBeGreaterThan(500)
  })

  it('opens it as marked on No, nothing on Cancel, and never asks of a file in metres', async () => {
    const no = readFile(file('mm.dxf', marked(4)))
    ;(await asked()).answer('marked')
    expect(await no).toMatchObject({ kind: 'survey', survey: { dxfText: marked(4) } })
    const before = projectsNow().list.length
    const cancel = openFile(file('mm.dxf', marked(4)), { into: 'new' })
    ;(await asked()).answer(null)
    await cancel
    expect(projectsNow().list.length).toBe(before)
    expect(await readFile(file('plane.dxf', planeSurvey()))).toMatchObject({ kind: 'survey' })
    expect(useSafety.getState().units).toBeNull()
  })

  it('draws nothing until it asks', () => {
    expect(renderToStaticMarkup(createElement(UnitsSheet))).toBe('')
  })
})

describe('a survey file that stops part way (site-18)', () => {
  it('is said first among its warnings, and a whole file isn’t', () => {
    const cut = planeSurvey().replace(/\n0\nEOF$/, '')
    expect(survey(cut).warnings[0]).toBe('This file stops part way. Ask for it again.')
    expect(survey(planeSurvey()).warnings).not.toContain(CUT_SHORT)
    // A blank line after the marker is still a whole file.
    expect(survey(`${planeSurvey()}\n\n`).warnings).not.toContain(CUT_SHORT)
    expect(() => parseDxf('0\nSECTION\n2\nHEADER\n9')).toThrow(/^This file stops part way/)
  })

  it('is said in the line after it opens, and before it replaces a survey', () => {
    const savedAs = (dxfText: string) => ({ fileName: 'a.dxf', dxfText, roles: guessRoles(analyzeLayers(parseDxf(dxfText))) })
    const whole = savedAs(planeSurvey())
    const cut = savedAs(planeSurvey().replace(/\n0\nEOF$/, ''))
    expect(readBackLine(readSite(cut))).toMatch(/^Survey loaded, but the file stops part way · /)
    expect(readBackLine(readSite(whole))).not.toContain('stops part way')
    const review = (next: typeof whole) => surveyReview({ old: whole, next, plan: null, from: readSite(whole), to: readSite(next), kept: null, moved: null })
    expect(review(cut).warning).toBe(CUT_SHORT)
    expect(review(whole).warning).toBeNull()
  })
})

describe('a survey with more than one lot (site-20)', () => {
  const spots = [[0, 0], [90, 0], [90, 90], [0, 90]].map(([x, y]) => point('SPOTS', [x, y, 80 + x / 10]))
  const lot = (x: number, y: number, w: number, d: number) => lwpolyline('LOT_BOUNDARY', [[x, y], [x + w, y], [x + w, y + d], [x, y + d]], 0, true)
  it('says which was used', () => {
    expect(survey(dxf([lot(0, 0, 18, 45), lot(20, 0, 70, 70), ...spots])).warnings).toEqual(['This survey shows 2 lots. The largest, 4,900 m², is used.'])
  })
  it('counts a lot drawn twice once, and leaves out marks too small to be one', () => {
    expect(survey(dxf([lot(0, 0, 18, 45), lot(0, 0, 18, 45), lot(3, 3, 0.5, 0.5), ...spots])).warnings).toEqual([])
  })
})
