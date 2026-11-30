// The faint aerial photo under the PDF site plan: off unless given, placed over the survey's
// ground, and credited. A stand-in JPEG; the made-up tilted-plane test block.

import { describe, expect, it } from 'vitest'
import { planeSurvey } from '../../lib/__tests__/fixtures'
import { parseDxf } from '../../lib/dxf'
import { analyzeLayers, guessRoles } from '../../lib/survey'
import { emptyPlan } from '../../plan/model'
import { readSite } from '../../safety/files'
import { PdfDocument } from '../pdfWriter'
import { AERIAL_CREDIT, planSetPdf, type PlanSetInput } from '../plans'

const text = (b: Uint8Array) => new TextDecoder('latin1').decode(b)
// Not a real picture: the writer passes the bytes through untouched.
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9])

describe('an image on a PDF page', () => {
  it('goes in as a JPEG the page draws, turned and stretched by its corners', () => {
    const doc = new PdfDocument('t')
    doc.addPage(100, 100).image({ jpeg, width: 4, height: 2 }, [10, 20], [40, 0], [0, 20])
    const pdf = text(doc.output())
    expect(pdf).toContain('/Subtype /Image /Width 4 /Height 2')
    expect(pdf).toContain('/Filter [/ASCIIHexDecode /DCTDecode]')
    expect(pdf).toContain('ffd8ffe00010ffd9>')
    expect(pdf).toMatch(/\/XObject << \/Im1 \d+ 0 R >>/)
    expect(pdf).toContain('113.39 0 0 56.69 28.35 56.69 cm\n/Im1 Do')
  })

  it('leaves pages without one as they were', () => {
    const doc = new PdfDocument('t')
    doc.addPage(100, 100).line([0, 0], [1, 1])
    expect(text(doc.output())).not.toContain('XObject')
  })
})

describe('the aerial photo under the site plan', () => {
  const dxfText = planeSurvey()
  const { survey, terrain } = readSite({ fileName: 'plane.dxf', dxfText, roles: guessRoles(analyzeLayers(parseDxf(dxfText))) })
  const g = terrain.grid
  const input: PlanSetInput = {
    plan: emptyPlan({ e: 1010, n: 1009, rotation: 0, ffl: 83 }),
    survey,
    siteArea: terrain.stats.area,
    earthworks: null,
    up: 'house',
    paper: 'A3',
    title: 'Aerial',
    date: '30 November 2026',
    leaveOut: ['floor:level_ground'],
  }
  const aerial = { jpeg, width: 4, height: 2, box: { x0: g.x0, y0: g.y0, x1: g.x0 + (g.nx - 1) * g.cell, y1: g.y0 + (g.ny - 1) * g.cell } }

  it('is left off unless given', () => {
    const pdf = text(planSetPdf(input))
    expect(pdf).not.toContain('/Subtype /Image')
    expect(pdf).not.toContain('Spatial Services')
  })

  it('goes under the site plan, clipped to the drawing, with its credit', () => {
    const pdf = text(planSetPdf({ ...input, aerial }))
    expect(pdf.match(/\/Subtype \/Image/g)).toHaveLength(1)
    expect(pdf).toContain(`(${AERIAL_CREDIT.replace('©', '\\251').replace(/[()]/g, c => `\\${c}`)}) Tj`)
    // Clipped, then drawn, before the boundary's heavy line.
    const page = pdf.slice(pdf.indexOf('stream'))
    expect(page.indexOf('W n')).toBeLessThan(page.indexOf('/Im1 Do'))
  })
})
