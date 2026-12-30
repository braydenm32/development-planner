// The PDF someone with a share link gets is the one the owner chose (share-11).
import { describe, expect, it } from 'vitest'
import { plansPdfFile } from '../../components/printFiles'
import { planeSurvey } from '../../lib/__tests__/fixtures'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { defaultPlacement } from '../../plan/placement'
import { DEFAULT_PRINT } from '../../print/settings'
import { printFor } from '../../projects/prefs'
import { readSite, readSurvey } from '../../safety/files'
import { planPages } from '../../share/pages'
import { sharedPdfInput } from '../sharedPdf'

const { survey, terrain } = readSite(readSurvey('plane.dxf', planeSurvey()))
const plan = { ...garageFloor(), placement: defaultPlacement(survey, terrain) }
const base = { plan, survey, terrain, earth: null, up: 'house' as const }
const defaults = { settings: DEFAULT_PRINT, paper: 'A3' as const, pdfFurniture: true }
const text = (d: Uint8Array | string) => (typeof d === 'string' ? d : new TextDecoder('latin1').decode(d))
const pages = (d: Uint8Array | string) => text(d).match(/\/Type\s*\/Page\b/g)?.length ?? 0

describe('the PDF plans on a share link', () => {
  it('has the owner’s pages, floor plan scale, sketch and paper', () => {
    const print = printFor({ print: { leaveOut: ['roof', 'shadow', 'elevation'], floorScale: 200, pdfSketch: true, paper: 'A4', pdfFurniture: false } }, defaults)
    const input = sharedPdfInput(base, print)
    expect(input).toMatchObject({ leaveOut: ['roof', 'shadow', 'elevation'], floorScale: 200, pdfSketch: true, paper: 'A4', pdfFurniture: false })
    const all = plansPdfFile(sharedPdfInput(base, printFor({}, defaults)))
    expect(pages(plansPdfFile(input).data)).toBeLessThan(pages(all.data))
  })

  it('says so when the owner left every page out', () => {
    const print = printFor({ print: { leaveOut: planPages(plan).map(p => p.key) } }, defaults)
    expect(() => sharedPdfInput(base, print)).toThrow(/owner has left every page out/)
  })
})
