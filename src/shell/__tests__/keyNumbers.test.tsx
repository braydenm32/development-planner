// The summary strip's and the Overview's numbers, on a synthetic block whose ground is an
// exact plane, checked against hand calculations written here; and the same numbers in the
// tab panels, the strip and the Overview, which read the same store (CALM 8).

import type { ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { SelectionPanel } from '../../components/PlanSections'
import { balanceCutFill, retainedText } from '../../components/planNumbers'
import { parseDxf } from '../../lib/dxf'
import { evaluateEarthworks, prepareEarthworks, type Barrier, type EarthworksResult } from '../../lib/earthworks'
import { DEFAULT_VIEW } from '../../lib/storage'
import { analyzeLayers, buildSurvey, guessRoles, type Survey } from '../../lib/survey'
import { buildTerrain, type Terrain } from '../../lib/terrain'
import { dxf, lwpolyline, point } from '../../lib/__tests__/fixtures'
import { areaRoute } from '../../nav/route'
import { houseHeight, measure } from '../../checks/measure'
import { runChecks } from '../../checks/rules'
import { balancedRL, boundarySides, buildingHeight, crossedBoundaries, ENGINEER_HEIGHT, levelSummaries, outOfBalance, roomArea, slabBedOnly } from '../../plan/keyNumbers'
import { earthworksOf, type Plan, type Roof, type Wall } from '../../plan/model'
import { addLevelAbove } from '../../plan/ops'
import { earthworksPlatforms, retainingStrips } from '../../plan/platforms'
import { needsEngineer, retainingProfiles } from '../../plan/retaining'
import { usePlan } from '../../plan/store'
import type { Earth } from '../../plan/useEarthworks'
import { loadPrintPrefs } from '../../print/prefs'
import { floorDrawn, outlineClosed, stripWaitText } from '../drawn'
import { ShellContext, type ShellData } from '../context'
import { andList, m2, netText } from '../format'
import { OverviewSheet } from '../OverviewSheet'
import { MORE_SECTIONS, TAB_PANELS, tabTool } from '../sections'
import { CutFillTab } from '../tabs/EarthworksTabs'
import { RetainingWallsTab } from '../tabs/RetainingWallsTab'
import { whereShown } from '../format'
import { balanceFact } from '../headline'
import { resultsWords } from '../../a11y/announce'
import { SummaryStrip } from '../SummaryStrip'
import { useKeyNumbers, type KeyNumbers } from '../useKeyNumbers'
import { loadParts } from '../lazily'

// The panels arrive when first opened (src/shell/lazily.tsx): here they are all fetched first.
beforeAll(loadParts)

// ---------------------------------------------------------------------------
// The block: z = 60 + 0.04 (E − 5000) + 0.12 (N − 8000), spot levels every 2 m.

type P2 = [number, number]
const planeW = (E: number, N: number) => 60 + 0.04 * (E - 5000) + 0.12 * (N - 8000)
const BOUNDARY: P2[] = [
  [5000, 8000],
  [5031, 8003],
  [5028, 8046],
  [4997, 8042],
]

function loadSite(): { survey: Survey; terrain: Terrain } {
  const ents: string[] = []
  for (let E = 4987; E <= 5041; E += 2) for (let N = 7990; N <= 8056; N += 2) ents.push(point('SPOT_LEVELS', [E, N, planeW(E, N)]))
  ents.push(lwpolyline('LOT_BOUNDARY', [...BOUNDARY, BOUNDARY[0]]))
  const doc = parseDxf(dxf(ents))
  const survey = buildSurvey(doc, guessRoles(analyzeLayers(doc)))
  return { survey, terrain: buildTerrain(survey) }
}

const L0 = 'level_ground'
const wall = (id: string, a: P2, b: P2, thickness: number, kind: Wall['kind'] = 'external'): Wall => ({ id, level: L0, a, b, thickness, kind })

/** A 12 m × 9 m (centreline) house with 300 mm walls: its outside is 12.3 m × 9.3 m. */
function house(patch: Partial<Plan> = {}): Plan {
  return {
    version: 1,
    name: 'Strip house',
    levels: [{ id: L0, name: 'Ground floor', elevation: 0, height: 2.7 }],
    walls: [wall('s', [0, 0], [12, 0], 0.3), wall('e', [12, 0], [12, 9], 0.3), wall('n', [12, 9], [0, 9], 0.3), wall('w', [0, 9], [0, 0], 0.3)],
    openings: [],
    rooms: [{ id: 'r1', level: L0, name: 'Living', at: [6, 4.5] }],
    areas: [],
    roofs: [],
    stairs: [],
    furniture: [],
    placement: { e: 5008, n: 8016, rotation: 15, ffl: 63.2 },
    // Upright sides, so cut and fill have a closed form.
    earthworks: { margin: 0, cutBatter: 0, fillBatter: 0, subfloor: 0.4 },
    ...patch,
  }
}

/** The house frame to world coordinates, written independently of the app's toSite. */
function toWorld([x, y]: P2, pl: Plan['placement']): P2 {
  const t = (pl.rotation * Math.PI) / 180
  return [pl.e + x * Math.cos(t) - y * Math.sin(t), pl.n + x * Math.sin(t) + y * Math.cos(t)]
}

/** What useEarthworks works out: retaining walls are the lines cut and fill stops at. */
function earthOf(plan: Plan, survey: Survey, terrain: Terrain): Earth {
  const platforms = earthworksPlatforms(plan, survey.origin)
  const strips = retainingStrips(plan, survey.origin)
  const barriers = strips.map((s): Barrier => [s.a, s.b])
  const prep = prepareEarthworks(terrain.grid, survey.boundary, platforms, earthworksOf(plan), barriers)
  return { prep, result: evaluateEarthworks(prep), platforms, strips }
}

/** What the strip and the Overview get, from the hook they call. */
function numbersOf(plan: Plan, survey: Survey, terrain: Terrain, earth: Earth | null): KeyNumbers {
  const box: { n?: KeyNumbers } = {}
  function Probe() {
    box.n = useKeyNumbers(plan, survey, terrain, earth)
    return null
  }
  renderToStaticMarkup(<Probe />)
  return box.n!
}

/** Markup as the words a person reads. */
const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replaceAll('&gt;', '>')
    .replaceAll('&lt;', '<')
    .replaceAll('&amp;', '&')
    .replaceAll('&#x27;', "'")
    .replace(/\s+/g, ' ')
    .trim()

const strip = (n: KeyNumbers | null, shown: Parameters<typeof SummaryStrip>[0]['shown'] = {}) =>
  renderToStaticMarkup(<SummaryStrip route={areaRoute('design')} numbers={n} shown={shown} onBalance={() => {}} onOverview={() => {}} overviewOpen={false} />)

const site = loadSite()
const { survey, terrain } = site

// ---------------------------------------------------------------------------

describe('floor area and FFL', () => {
  it('floor area is the outside of the walls: 12.3 × 9.3 = 114.39 m²', () => {
    const plan = house()
    const n = numbersOf(plan, survey, terrain, null)
    expect(n.floorArea).toBeCloseTo(12.3 * 9.3, 6)
    expect(n.levels).toHaveLength(1)
    expect(n.levels[0]).toMatchObject({ name: 'Ground floor', rooms: 1 })
    // the same figure the Rooms & areas panel works out
    expect(n.floorArea).toBe(levelSummaries(plan)[0].gross.area)
    expect(words(strip(n))).toContain('Floor 114.39 m²')
  })

  it('adds up every level', () => {
    const { plan } = addLevelAbove(house())
    const n = numbersOf(plan, survey, terrain, null)
    expect(n.levels.map(l => l.name)).toEqual(['Ground floor', 'First floor'])
    expect(n.floorArea).toBeCloseTo(2 * 114.39, 6)
    expect(words(strip(n))).toContain('Floor, all levels 228.78 m²')
    // Each level's floor level, not the lowest alone (C33).
    expect(n.floors.map(f => f.name)).toEqual(['Ground floor', 'First floor'])
    // With RL first, as levels are written everywhere else (AX-35).
    expect(words(strip(n))).toContain(`Floor levels (FFL) RL ${n.floors.map(f => f.rl.toFixed(2)).join(' / ')}`)
    // Drawing on one level, the strip says that level's floor first.
    const html = renderToStaticMarkup(<SummaryStrip route={areaRoute('design')} numbers={n} level={n.levels[1].id} shown={{}} onBalance={() => {}} onOverview={() => {}} overviewOpen={false} />)
    expect(words(html)).toContain('Floor, First floor 114.39 m² of 228.78 m²')
  })

  it('has no floor area before walls enclose a floor, and says so quietly', () => {
    const n = numbersOf(house({ walls: [], rooms: [] }), survey, terrain, null)
    expect(n.floorArea).toBeNull()
    expect(words(strip(n))).not.toContain('m²')
    expect(words(strip(n))).not.toMatch(/Floor(, all levels)? \d/)
  })

  // LD-34: one outside wall deleted used to make Floor and Estimate vanish with nothing in their place.
  it('keeps Floor and Estimate, with the reason, when the outside walls have a gap', () => {
    const open = house()
    open.walls = open.walls.slice(1)
    const n = numbersOf(open, survey, terrain, null)
    expect(n.floorArea).toBeNull()
    expect(n.open).toEqual([L0])
    const cost = { ready: false, total: 0, low: 0, high: 0, missing: [] }
    const html = renderToStaticMarkup(<SummaryStrip route={areaRoute('design')} numbers={n} cost={cost} shown={{}} onBalance={() => {}} onOverview={() => {}} overviewOpen={false} />)
    expect(words(html)).toContain('Floor — Outline not closed')
    expect(words(html)).toContain('Estimate — outline not closed')
    expect(html).toMatch(/<button class="chip warn" title="The outside walls don’t join up all the way round[^"]*Opens Design › Plan\."/)
    // A shared view says the same, with nothing to press.
    const shared = renderToStaticMarkup(<SummaryStrip readOnly route={areaRoute('design')} numbers={n} shown={{}} onBalance={() => {}} onOverview={() => {}} overviewOpen={false} />)
    expect(words(shared)).toContain('Floor — Outline not closed')
    expect(shared).not.toContain('<button class="chip warn"')
    // Closed again, the numbers are back and the note is gone.
    expect(numbersOf(house(), survey, terrain, null).open).toEqual([])
    expect(words(strip(numbersOf(house(), survey, terrain, null)))).not.toContain('not closed')
    // Nothing drawn at all is not a gap.
    expect(numbersOf(house({ walls: [], rooms: [] }), survey, terrain, null).open).toEqual([])
  })

  it('says which level’s outline is open when the others still have a floor', () => {
    const { plan } = addLevelAbove(house())
    const upper = plan.levels.find(l => l.id !== L0)!.id
    const first = plan.walls.find(w => w.level === upper)!
    const n = numbersOf({ ...plan, walls: plan.walls.filter(w => w !== first) }, survey, terrain, null)
    expect(n.open).toEqual([upper])
    const html = renderToStaticMarkup(<SummaryStrip route={areaRoute('design')} numbers={n} level={upper} shown={{}} onBalance={() => {}} onOverview={() => {}} overviewOpen={false} />)
    expect(words(html)).toContain('Floor, First floor — outline not closed of 114.39 m²')
  })

  it('FFL is the ground floor RL, to 10 mm', () => {
    const n = numbersOf(house(), survey, terrain, null)
    expect(n.ffl).toBe(63.2)
    expect(words(strip(n))).toContain('Floor level (FFL) RL 63.20')
    // with the floor lifted half a metre
    expect(numbersOf(house({ placement: { e: 5008, n: 8016, rotation: 15, ffl: 63.705 } }), survey, terrain, null).ffl).toBe(63.705)
  })

  it('shows a waiting line until the survey and plan load', () => {
    expect(words(strip(null))).toContain('Key numbers show once the survey and plan load.')
  })

  it('has no Overview button to press while the project loads, only once there is an Overview to open (shell-10)', () => {
    // A press then did nothing, and the Overview opened by itself once the project had loaded.
    const loading = renderToStaticMarkup(<SummaryStrip route={areaRoute('design')} numbers={null} shown={{}} onBalance={() => {}} overviewOpen={false} />)
    expect(loading).not.toContain('overview-button')
    expect(strip(null)).toContain('overview-button')
  })
})

describe('cut, fill and Out of balance', () => {
  // With upright sides on a plane, cut − fill = A × (ground at the pad's centroid − pad), and
  // Balance puts the pad at the ground under the centroid: house frame (6, 4.5), turned 15°.
  const plan = house()
  const centre = toWorld([6, 4.5], plan.placement)
  const groundAtCentre = planeW(centre[0], centre[1])
  const pad = 63.2 - 0.3

  beforeEach(() => usePlan.getState().load(house()))

  it('works out the hand figures first', () => {
    // E = 5008 + 6 cos 15° − 4.5 sin 15° = 5008 + 5.7956 − 1.1647 = 5012.6309
    // N = 8016 + 6 sin 15° + 4.5 cos 15° = 8016 + 1.5529 + 4.3467 = 8021.8996
    expect(centre[0]).toBeCloseTo(5012.6309, 3)
    expect(centre[1]).toBeCloseTo(8021.8996, 3)
    // 60 + 0.04 × 12.6309 + 0.12 × 21.8996 = 60 + 0.5052 + 2.6280 = 63.1332
    expect(groundAtCentre).toBeCloseTo(63.1332, 3)
  })

  it('reads cut, fill and what is left over the way the Cut & fill panel does', () => {
    const earth = earthOf(plan, survey, terrain)
    const n = numbersOf(plan, survey, terrain, earth)
    expect(n.earth).not.toBeNull()
    const e = n.earth!
    expect(e.cut).toBe(earth.result.cut)
    expect(e.fill).toBe(earth.result.fill)
    expect(e.pad).toBeCloseTo(pad, 9)
    // 114.39 × (63.1332 − 62.9) = 26.67 m³ left over
    const handNet = 114.39 * (groundAtCentre - pad)
    expect(handNet).toBeCloseTo(26.67, 2)
    // the grid is 0.25 m, and the pad edge falls between nodes
    expect(Math.abs(e.net - handNet)).toBeLessThan(0.03 * (e.cut + e.fill))
    expect(e.net).toBeGreaterThan(0)
  })

  it('says the slab’s own bed plainly, not as Out of balance (HO-05, DB-34)', () => {
    // The floor is 0.07 m above the ground at the centre, so the 26.7 m³ left over is less than the
    // slab's own 300 mm bed: Balance would only lift the floor by 0.23 m.
    const earth = earthOf(plan, survey, terrain)
    const e = numbersOf(plan, survey, terrain, earth).earth!
    expect(e.bedOnly).toBe(true)
    expect(e.balance).toBe('bed')
    expect(e.outOfBalance).toBe(false)
    expect(outOfBalance(plan, earth.prep)).toBe(false)
    const html = strip(numbersOf(plan, survey, terrain, earth))
    expect(words(html)).not.toContain('Out of balance')
    expect(words(html)).toContain(`Cut · fill ${e.cut.toFixed(1)} · ${e.fill.toFixed(1)} m³`)
    expect(html).toContain('the slab’s own 300 mm bed (the site scrape under it)')
    expect(slabBedOnly(63.43, 63.2, 0.3, true)).toBe(true)
    expect(slabBedOnly(63.51, 63.2, 0.3, true)).toBe(false)
    // earth to bring in is never the bed, nor is anything without a slab pad
    expect(slabBedOnly(63.1, 63.2, 0.3, true)).toBe(false)
    expect(slabBedOnly(63.43, 63.2, 0.3, false)).toBe(false)
    // A shallower bed (Earthworks › More) lifts the pad: less is dug, and less is left over.
    const thin = { ...plan, earthworks: { ...plan.earthworks!, slabBed: 0.1 } }
    const thinEarth = earthOf(thin, survey, terrain)
    const t = numbersOf(thin, survey, terrain, thinEarth).earth!
    expect(t.pad).toBeCloseTo(63.1, 9)
    expect(t.cut).toBeLessThan(e.cut)
    expect(t.net).toBeLessThan(e.net)
    expect(t.slabBed).toBe(0.1)
  })

  it('flags Out of balance with Balance, and Balance sets the hand-worked floor', () => {
    // Half a metre lower, the floor is dug in well past the slab's own bed.
    const low = house({ placement: { ...plan.placement, ffl: 62.7 } })
    usePlan.getState().load(low)
    const earth = earthOf(low, survey, terrain)
    const n = numbersOf(low, survey, terrain, earth)
    const e = n.earth!
    expect(e.bedOnly).toBe(false)
    expect(e.balance).toBe('away')
    expect(e.outOfBalance).toBe(true)
    expect(outOfBalance(low, earth.prep)).toBe(true)
    expect(Math.abs(e.balancedRL! - (groundAtCentre + 0.3))).toBeLessThan(0.02)
    expect(e.balancedRL! * 100).toBeCloseTo(Math.round(e.balancedRL! * 100), 9)

    const text = words(strip(n))
    expect(text).toContain(`Out of balance · ${netText(e.net)}`)
    expect(text).toContain('Balance')
    expect(text).not.toContain('Cut · fill')
    expect(strip(n)).toContain(`Move the floor to RL ${e.balancedRL!.toFixed(2)}`)

    // Balance, as the strip's button and the panel's button both do
    expect(balanceCutFill(earth)).toBe(`Floor moved to RL ${e.balancedRL!.toFixed(2)}, where cut and fill are about equal.`)
    const after = usePlan.getState().plan!
    expect(after.placement.ffl).toBe(e.balancedRL)
    const earth2 = earthOf(after, survey, terrain)
    const n2 = numbersOf(after, survey, terrain, earth2)
    expect(n2.earth!.outOfBalance).toBe(false)
    expect(n2.earth!.balance).toBe('balanced')
    expect(Math.abs(n2.earth!.net)).toBeLessThan(0.01 * (n2.earth!.cut + n2.earth!.fill) + 0.5)
    const text2 = words(strip(n2))
    expect(text2).not.toContain('Out of balance')
    expect(text2).toContain(`Cut · fill ${n2.earth!.cut.toFixed(1)} · ${n2.earth!.fill.toFixed(1)} m³`)
  })

  it('counts a floor as balanced when Balance would leave it where it is', () => {
    expect(balancedRL(63.2, null)).toBeNull()
    expect(balancedRL(63.2, 0.2349)).toBe(63.43)
    expect(balancedRL(63.2, 0.004)).toBe(63.2)
  })

  it('says earth taken away on purpose as meant, not as in balance (shell-01)', () => {
    // The low floor again, with "I mean to take earth away" ticked: nothing to flag, but it isn't balanced either.
    const kept = house({ placement: { ...plan.placement, ffl: 62.7 }, earthworks: { ...plan.earthworks!, keepNet: true } })
    const n = numbersOf(kept, survey, terrain, earthOf(kept, survey, terrain))
    const e = n.earth!
    expect(e.balance).toBe('away')
    expect(e.outOfBalance).toBe(false)
    const overview = words(renderToStaticMarkup(<OverviewSheet numbers={n} stats={terrain.stats} onClose={() => {}} onBalance={() => {}} />))
    expect(overview).toContain(`${netText(e.net)}, as you mean to.`)
    expect(overview).not.toContain('in balance')
    expect(overview).not.toContain('Out of balance')
    // Balanced, it still says so.
    const level = house({ placement: { ...plan.placement, ffl: Math.round((groundAtCentre + 0.3) * 100) / 100 } })
    const nb = numbersOf(level, survey, terrain, earthOf(level, survey, terrain))
    expect(nb.earth!.balance).toBe('balanced')
    expect(words(renderToStaticMarkup(<OverviewSheet numbers={nb} stats={terrain.stats} onClose={() => {}} onBalance={() => {}} />))).toContain(`Cut and fill are in balance: ${netText(nb.earth!.net)}.`)
  })

  it('tells a screen reader a kept net as meant, not as back in balance (shell-V-01)', () => {
    const low = house({ placement: { ...plan.placement, ffl: 62.7 } })
    const kept = { ...low, earthworks: { ...low.earthworks!, keepNet: true } }
    const out = balanceFact(numbersOf(low, survey, terrain, earthOf(low, survey, terrain)).earth)
    const meant = balanceFact(numbersOf(kept, survey, terrain, earthOf(kept, survey, terrain)).earth)
    const e = numbersOf(kept, survey, terrain, earthOf(kept, survey, terrain)).earth!
    expect(out).toBe(`Out of balance, ${netText(e.net)}`)
    expect(meant).toBe(`${netText(e.net)}, as you mean to`)
    // Ticking "I mean to take earth away" is said as that, never as balanced.
    const facts = (balance: string | null) => ({ checks: null, balance, batters: null, site: 0 })
    expect(resultsWords(facts(out), facts(meant))).toBe(`${netText(e.net)}, as you mean to.`)
    // The slab's own bed and a balanced floor have nothing to say.
    expect(balanceFact(numbersOf(plan, survey, terrain, earthOf(plan, survey, terrain)).earth)).toBeNull()
    expect(balanceFact(null)).toBeNull()
  })

  it('names no floor level on Balance when moving the floor can’t balance it (shell-09)', () => {
    const low = house({ placement: { ...plan.placement, ffl: 62.7 } })
    const n = numbersOf(low, survey, terrain, earthOf(low, survey, terrain))
    // As with a framed floor beside an in-ground pool: nothing moving balances, but it is still out of balance.
    const stuck: KeyNumbers = { ...n, earth: { ...n.earth!, balancedRL: null } }
    const html = strip(stuck)
    expect(html).not.toContain('undefined')
    expect(html).toContain('title="Moving the floor can’t balance cut and fill here; see Levelling"')
    expect(words(html)).toContain(`Out of balance · ${netText(n.earth!.net)}`)
  })

  it('has no earthworks numbers without walls to level under', () => {
    const bare = house({ walls: [], rooms: [] })
    const n = numbersOf(bare, survey, terrain, earthOf(bare, survey, terrain))
    expect(n.earth).toBeNull()
    expect(words(strip(n))).not.toMatch(/Cut|Out of balance/)
  })
})

describe('batters crossing the boundary', () => {
  // The south side runs (5000, 8000) → (5031, 8003). Walking it anticlockwise, the outside is
  // on the right: the direction (3, −31), bearing atan2(3, −31) = 174.5°, which is south.
  it('names the south side when the house sits 1.4 m from it', () => {
    const plan = house({ placement: { e: 5010, n: 8002.5, rotation: 0, ffl: 61.75 }, earthworks: { margin: 0.5, cutBatter: 2, fillBatter: 2, subfloor: 0.4 } })
    // The south wall's outside at E 5016 is at N 8002.35; the boundary there is at N 8000 + 3 × 16 / 31 = 8001.55.
    // Ground there is 60 + 0.64 + 0.282 = 60.922, the pad 61.45: 0.53 of fill, whose 1 in 2 batter
    // and 0.5 m margin reach 1.56 m, past the boundary 0.8 m away.
    const earth = earthOf(plan, survey, terrain)
    expect(boundarySides(earth.result, survey)).toEqual(['south'])
    const n = numbersOf(plan, survey, terrain, earth)
    expect(n.batterSides).toEqual(['south'])
    expect(n.batters).toBe('the south boundary')
    const text = words(strip(n))
    expect(text).toContain('Earth slopes (batters) cross the south boundary')
    expect(strip(n)).toContain('The earthworks run past the south boundary')
  })

  // Walking the boundary anticlockwise, the outside of each side is on the right:
  // (5031, 8003) → (5028, 8046) faces (43, 3), east; (5028, 8046) → (4997, 8042) faces (−4, 31),
  // north; (4997, 8042) → (5000, 8000) faces (−42, −3), west.
  const crossing = (edges: number[]) => crossedBoundaries({ boundaryEdges: edges } as EarthworksResult, survey)

  it('words the boundaries crossed the same way everywhere', () => {
    expect(survey.boundary).toHaveLength(4)
    expect(crossing([])).toBeNull()
    expect(crossing([0])).toBe('the south boundary')
    expect(crossing([1, 2])).toBe('the east and north boundaries')
    expect(crossing([0, 1, 3])).toBe('the south, east and west boundaries')
    expect(crossing([0, 1, 2, 3])).toBe('all four boundaries')
  })

  it('names nothing when the house sits in the middle', () => {
    const plan = house({ placement: { e: 5009, n: 8018, rotation: 0, ffl: 63.15 }, earthworks: { margin: 0.5, cutBatter: 2, fillBatter: 2, subfloor: 0.4 } })
    const n = numbersOf(plan, survey, terrain, earthOf(plan, survey, terrain))
    expect(n.batterSides).toEqual([])
    expect(words(strip(n))).not.toContain('Batters')
  })

  it('lists several sides the way a person says them', () => {
    expect(andList([])).toBe('')
    expect(andList(['east'])).toBe('east')
    expect(andList(['east', 'north'])).toBe('east and north')
    expect(andList(['east', 'north', 'west'])).toBe('east, north and west')
  })
})

describe('retaining walls', () => {
  // Across the uphill (north) side, 1.5 m behind the house, with the floor cut in.
  const rw: Wall = { id: 'rw', level: L0, a: [-1, 10.8], b: [13, 10.8], thickness: 0.2, kind: 'retaining' }
  const plan = house({ walls: [...house().walls, rw], earthworks: { margin: 0.5, cutBatter: 2, fillBatter: 2, subfloor: 0.4 } })

  it('reads the walls the Retaining walls panel lists', () => {
    const earth = earthOf(plan, survey, terrain)
    const n = numbersOf(plan, survey, terrain, earth)
    const walls = retainingProfiles(plan, survey.origin, earth.result.grid)
    expect(n.retaining).not.toBeNull()
    expect(n.retaining!.count).toBe(1)
    expect(n.retaining!.length).toBeCloseTo(14, 9)
    expect(n.retaining!.maxHeight).toBe(walls[0].maxHeight)
    expect(n.retaining!.face).toBe(walls[0].faceArea)
    expect(n.retaining!.engineer).toBe(needsEngineer(walls[0].maxHeight))
    expect(words(strip(n))).toContain(`Retained ${walls[0].maxHeight.toFixed(2)} m`)
    expect(strip(n)).toContain(`Holds back up to ${retainedText(walls[0].maxHeight)}`)
  })

  const withWall = (maxHeight: number): KeyNumbers => ({
    levels: [],
    floorArea: null,
    ffl: 63.2,
    floors: [],
    earth: null,
    retaining: { count: 1, length: 10, maxHeight, face: 10 * maxHeight, engineer: needsEngineer(maxHeight) },
    roof: null,
    roofs: [],
    roofArea: 0,
    batterSides: [],
    batters: null,
    placement: null,
  })

  it('asks for an engineer over 600 mm, the figure the checks use', () => {
    expect(ENGINEER_HEIGHT).toBe(0.6)
    expect(words(strip(withWall(1.2)))).toContain('Retained 1.20 m Engineer > 600 mm')
    expect(words(strip(withWall(0.8)))).toContain('Retained 0.80 m Engineer > 600 mm')
    // "Engineer > 600 mm" means over it: a wall at exactly 0.60 m isn't flagged (DB-23).
    expect(words(strip(withWall(0.6)))).not.toContain('Engineer')
    expect(words(strip(withWall(0.61)))).toContain('Engineer > 600 mm')
    expect(words(strip(withWall(0.5)))).not.toContain('Engineer')
  })
})

describe('roof height above the ground', () => {
  // A flat roof over the walls with a 0.6 m overhang: its top is FFL + 2.7 m walls + 0.3 m
  // roof, and on a plane the lowest ground under it is at one of its four corners.
  const roof: Roof = {
    id: 'roof1',
    level: L0,
    pts: [
      [-0.15, -0.15],
      [12.15, -0.15],
      [12.15, 9.15],
      [-0.15, 9.15],
    ],
    type: 'flat',
    pitch: 2,
    overhang: 0.6,
    gables: [false, false, false, false],
    lowEdge: 0,
  }
  const plan = house({ roofs: [roof] })

  it('matches the hand figure', () => {
    const corners: P2[] = [
      [-0.75, -0.75],
      [12.75, -0.75],
      [12.75, 9.75],
      [-0.75, 9.75],
    ]
    const top = 63.2 + 2.7 + 0.3
    const lowest = Math.min(...corners.map(c => planeW(...toWorld(c, plan.placement))))
    const n = numbersOf(plan, survey, terrain, null)
    expect(n.roof).not.toBeNull()
    expect(n.roof!.top).toBeCloseTo(top, 9)
    expect(n.roof!.area).toBeCloseTo(13.5 * 10.5, 6)
    expect(Math.abs(n.roof!.height - (top - lowest))).toBeLessThan(0.01)
    expect(words(strip(n))).toContain(`Building height ${n.roof!.height.toFixed(2)} m`)
    // "above ground" is in the chip's tip, which says what the number is.
    expect(strip(n)).toContain('The highest point of the roof or walls above the natural ground under it')
    // One roof: the total roof area is its own.
    expect(n.roofs).toHaveLength(1)
    expect(n.roofArea).toBe(Math.round(n.roof!.area * 10) / 10)
  })

  it('has no roof to show without one, and gives the height of the walls', () => {
    const n = numbersOf(house(), survey, terrain, null)
    expect(n.roof).toBeNull()
    expect(words(strip(n))).not.toContain('Roof')
    expect(words(strip(n))).toContain(`Building height ${n.height!.toFixed(2)} m`)
    // Nothing drawn: no height.
    expect(numbersOf(house({ walls: [], rooms: [] }), survey, terrain, null).height).toBeNull()
  })
})

describe('one building height', () => {
  // A two-storey house, with its roof left on the ground floor (inside the upper storey) or with none:
  // the strip, the Overview and Design › Roofs give the figure Review › Checks and Sections do.
  const hip: Roof = {
    id: 'roof1',
    level: L0,
    pts: [
      [-0.15, -0.15],
      [12.15, -0.15],
      [12.15, 9.15],
      [-0.15, 9.15],
    ],
    type: 'hip',
    pitch: 22.5,
    overhang: 0.45,
    gables: [false, false, false, false],
    lowEdge: 0,
    plateLift: 0,
  }
  const twoStorey = (roofs: Roof[]): Plan => {
    const up = addLevelAbove(house()).plan
    return { ...up, roofs: roofs.map(r => ({ ...r, level: r.level === 'top' ? up.levels[1].id : r.level })) }
  }
  const cases: [string, Plan][] = [
    ['with no roof', twoStorey([])],
    ['with its roof left on the ground floor', twoStorey([hip])],
    ['with its roof on the upper floor', twoStorey([{ ...hip, level: 'top' }])],
  ]

  it.each(cases)('is the same in the strip, the Overview, Roofs, Checks and Sections %s', (_, plan) => {
    const n = numbersOf(plan, survey, terrain, null)
    const ms = measure({ plan, survey, terrain, earth: null })
    expect(n.height).toBe(ms.height)
    expect(n.height).toBe(buildingHeight(plan, survey, terrain))
    expect(n.height).toBe(houseHeight(plan, survey, terrain))
    // The walls of the upper storey stand 2 × 2.7 + 0.3 = 5.7 m over the floor: a roof-only figure would miss them.
    expect(n.height!).toBeGreaterThan(5.7)
    const figure = `${ms.height.toFixed(2)} m`
    expect(words(strip(n))).toContain(`Building height ${figure}`)
    expect(words(renderToStaticMarkup(<OverviewSheet numbers={n} stats={terrain.stats} onClose={() => {}} onBalance={() => {}} />))).toContain(figure)
    const check = runChecks(ms, 'cdc').find(r => r.id === 'hc-height')!
    expect(`${check.value} ${check.note}`).toContain(`${figure} above existing ground`)
    usePlan.getState().load(plan)
    Object.assign(usePlan.getInitialState(), usePlan.getState())
    const Roofs = TAB_PANELS['design/roofs']
    const tab = words(
      renderToStaticMarkup(
        <ShellContext.Provider value={shellData(null)}>
          <Roofs />
        </ShellContext.Provider>,
      ),
    )
    expect(tab).toContain(`Building height ${figure}`)
  })

  it('counts a roof on the top storey as the highest point', () => {
    const plan = cases[2][1]
    const n = numbersOf(plan, survey, terrain, null)
    expect(n.height).toBe(n.roof!.height)
    expect(n.height!).toBeGreaterThan(numbersOf(cases[0][1], survey, terrain, null).height!)
  })
})

describe('chips step back when the number is already in view (CALM 5)', () => {
  const plan = house()
  const earth = earthOf(plan, survey, terrain)
  const n = numbersOf(plan, survey, terrain, earth)

  it('keeps the number, dimmed, with where else it shows in its tooltip (C33)', () => {
    const html = strip(n, { 'floor-area': 'in the panel', ffl: 'on the plan' })
    // It says first how the floor area is measured (to the outside of the walls).
    expect(html).toContain('class="chip echo" title="Measured to the outside of the walls. A wall shared with a level beside it counts once.\nGround floor: 114.39 m² Also in the panel."')
    expect(words(html)).toContain('Floor 114.39 m²')
    expect(words(html)).toContain('Floor level (FFL) RL 63.20')
    expect(words(html)).not.toContain('→')
    // Echoed chips aren't buttons: there's nowhere to go for a number already in view.
    expect(html).not.toMatch(/<button class="chip[^"]*"[^>]*>.*Floor 114/)
  })

  it('says where in a word or two', () => {
    expect(whereShown('in the panel')).toBe('→ panel')
    expect(whereShown('on plan')).toBe('→ plan')
    expect(whereShown('selected')).toBe('→ selected')
  })

  it('lets the panel showing cut and fill take over Out of balance', () => {
    const html = strip(n, { 'cut-fill': 'in the panel' })
    expect(words(html)).not.toContain('Out of balance')
    expect(words(html)).toContain('Cut · fill 34.0 · 7.3 m³')
    expect(html).toContain('class="chip echo"')
  })

  it('keeps chips as buttons otherwise', () => {
    const html = strip(n)
    expect(html).not.toContain('chip ghost')
    // Floor, floor level, Building height (walls have a height before they have a roof), and cut and fill:
    // this floor's leftover is only the slab's own bed, so it's a plain chip.
    expect((html.match(/<button class="chip"/g) ?? []).length).toBe(4)
  })
})

describe('number formats shared with the panels', () => {
  it('reads as the panels read', () => {
    expect(m2(114.39)).toBe('114.39 m²')
    expect(m2(0.005)).toBe('0.01 m²')
    expect(netText(26.64)).toBe('26.6 m³ to take away')
    expect(netText(-3.04)).toBe('3.0 m³ to bring in')
    expect(netText(0)).toBe('0.0 m³ to take away')
  })
})

// ---------------------------------------------------------------------------
// The panels, the strip and the Overview render the same numbers from the same store.

function shellData(earth: Earth | null): ShellData {
  return {
    project: { fileName: 'synthetic.dxf', dxfText: '', roles: {} },
    layers: [],
    onRoleChange: () => {},
    survey,
    terrain,
    siteError: null,
    earth,
    view: DEFAULT_VIEW,
    changeView: () => {},
    changeUp: () => {},
    resetCamera: () => {},
    printPrefs: loadPrintPrefs(),
    changePrintPrefs: () => {},
    print: { model: null, busy: false, error: null },
    openProject: async () => '',
    replaceSurvey: () => {},
  }
}

describe('the panels', () => {
  const plan = house({ roofs: [] })
  const earth = earthOf(plan, survey, terrain)
  beforeEach(() => {
    usePlan.getState().load(plan)
    // A static render reads a zustand store's server snapshot, which is its initial state;
    // put the loaded plan there so the panels render it as the browser would.
    Object.assign(usePlan.getInitialState(), usePlan.getState())
  })

  it('render every tab panel and More section', () => {
    const data = shellData(earth)
    for (const [key, Panel] of [...Object.entries(TAB_PANELS), ...Object.entries(MORE_SECTIONS)]) {
      const html = renderToStaticMarkup(
        <ShellContext.Provider value={data}>
          <Panel />
        </ShellContext.Provider>,
      )
      expect(html.length, key).toBeGreaterThan(0)
      expect(words(html), key).not.toContain('Loading the plan')
    }
  })

  it('show the same cut, fill and floor numbers in the panels, the strip and the Overview', () => {
    const data = shellData(earth)
    const n = numbersOf(plan, survey, terrain, earth)
    const inShell = (C: ComponentType) =>
      words(
        renderToStaticMarkup(
          <ShellContext.Provider value={data}>
            <C />
          </ShellContext.Provider>,
        ),
      )
    const cutFill = inShell(CutFillTab)
    const rooms = inShell(MORE_SECTIONS.rooms)
    const overview = words(
      renderToStaticMarkup(
        <ShellContext.Provider value={data}>
          <OverviewSheet numbers={n} stats={terrain.stats} onClose={() => {}} onBalance={() => {}} />
        </ShellContext.Provider>,
      ),
    )
    const cut = `${n.earth!.cut.toFixed(1)} m³`
    const fill = `${n.earth!.fill.toFixed(1)} m³`
    for (const [name, text] of [
      ['Cut & fill tab', cutFill],
      ['Overview', overview],
    ]) {
      expect(text, name).toContain(cut)
      expect(text, name).toContain(fill)
    }
    expect(rooms).toContain('114.39 m²')
    expect(overview).toContain('114.39 m²')
    expect(cutFill).toContain('RL 62.90')
  })

  it('word the batters warning the same in the Cut & fill tab, the strip and the Overview', () => {
    const near = house({ placement: { e: 5010, n: 8002.5, rotation: 0, ffl: 61.75 }, earthworks: { margin: 0.5, cutBatter: 2, fillBatter: 2, subfloor: 0.4 } })
    usePlan.getState().load(near)
    Object.assign(usePlan.getInitialState(), usePlan.getState())
    const e = earthOf(near, survey, terrain)
    const n = numbersOf(near, survey, terrain, e)
    const data = shellData(e)
    const Tab = CutFillTab
    const tab = words(
      renderToStaticMarkup(
        <ShellContext.Provider value={data}>
          <Tab />
        </ShellContext.Provider>,
      ),
    )
    const overview = words(renderToStaticMarkup(<OverviewSheet numbers={n} stats={terrain.stats} onClose={() => {}} onBalance={() => {}} />))
    for (const text of [tab, words(strip(n)), overview]) expect(text).toContain('Earth slopes (batters) cross the south boundary')
    expect(tab).not.toMatch(/ and \w+ and /)
  })

  it("lead the room inspector with the room's area, as the Rooms & areas panel works it out", () => {
    // The Living room fills the inside of the walls: (12 − 0.3) × (9 − 0.3) = 11.7 × 8.7 = 101.79 m².
    const room = plan.rooms[0]
    expect(roomArea(plan, room)).toBeCloseTo(11.7 * 8.7, 6)
    usePlan.getState().select({ type: 'room', id: room.id })
    Object.assign(usePlan.getInitialState(), usePlan.getState())
    const inspector = words(renderToStaticMarkup(<SelectionPanel plan={plan} survey={survey} terrain={terrain} earth={earth} />))
    // The header (kind and name) is the inspector's own (R3): the body leads with the area.
    expect(inspector).toMatch(/^Area 101\.79 m²/)
    // And its clear size, wall face to wall face (DB-35).
    expect(inspector).toContain('Inside size 11700 × 8700 mm')
    const Rooms = MORE_SECTIONS.rooms
    const rooms = words(
      renderToStaticMarkup(
        <ShellContext.Provider value={shellData(earth)}>
          <Rooms />
        </ShellContext.Provider>,
      ),
    )
    // Each level starts folded, with its floor level and area on its heading.
    expect(rooms).toMatch(/RL \d+\.\d{2} · \d+\.\d{2} m²/)
    expect(rooms).not.toContain('Living 11700')
  })

  it("keep the list in Design › Ground › Retaining walls, with a selected wall's panel in the one inspector (R3, TI-14)", () => {
    const rw: Wall = { id: 'rw', level: L0, a: [-1, 10.8], b: [13, 10.8], thickness: 0.2, kind: 'retaining' }
    const walled = house({ walls: [...house().walls, rw], earthworks: { margin: 0.5, cutBatter: 2, fillBatter: 2, subfloor: 0.4 } })
    const e = earthOf(walled, survey, terrain)
    const Tab = RetainingWallsTab
    const render = () =>
      words(
        renderToStaticMarkup(
          <ShellContext.Provider value={shellData(e)}>
            <Tab />
          </ShellContext.Provider>,
        ),
      )
    usePlan.getState().load(walled)
    Object.assign(usePlan.getInitialState(), usePlan.getState())
    const list = render()
    // Named by where it is (north of the house, beside the Living room), with its length and height, and the engineer mark.
    // Measured at the wall's faces (CE-10): 0.99 m, not the 1.03 m read 0.35 m behind them.
    expect(list).toContain('North wall by Living · 14.0 m 0.99 m ⚠')
    // The mark is hidden from a screen reader, which hears it in words instead (AP-12).
    expect(list).toMatch(/0\.99 m ⚠ ?, needs an engineer/)
    expect(list).toContain('Draw a retaining wall')
    expect(list).not.toContain('How high is the earth behind it?')
    // The earthworks' cost has one home, Review › Estimate: the tab links to it rather than say it again (U7).
    expect(list).toContain('What the digging and walls cost is in Review › Estimate')
    expect(list).not.toContain('Earthworks cost about')
    // One list with its counts side by side, a typed way to add a wall (AP-02), and when to suggest one at the foot.
    expect(list).toContain('1 wall drawn 14.0 m')
    expect(list).toContain('Add a retaining wall by typing')
    expect(list.indexOf('When to suggest a wall')).toBeGreaterThan(list.indexOf('Draw a retaining wall'))
    // While the tool draws, the tab holds its options, so the tool's own card stays off the plan.
    expect(tabTool('design/ground', { ground: 'retaining', interior: 'furniture' })).toBe('retaining')
    usePlan.getState().setTool('retaining')
    Object.assign(usePlan.getInitialState(), usePlan.getState())
    const drawing = render()
    expect(drawing).toContain('Click its start, then each corner')
    expect(drawing).not.toContain('Draw a retaining wall')
    usePlan.getState().setTool('select')
    usePlan.getState().select({ type: 'wall', id: 'rw' })
    Object.assign(usePlan.getInitialState(), usePlan.getState())
    const panel = render()
    expect(panel).not.toContain('How high is the earth behind it?')
    expect(panel).toContain('North wall by Living')
    // its panel is the plan's inspector
    const inspector = words(renderToStaticMarkup(<SelectionPanel plan={walled} survey={survey} terrain={terrain} earth={e} />))
    expect(inspector).toContain('How high is the earth behind it?')
  })
})

describe('the strip waits for a closed outline (HO-04, CB-36)', () => {
  it('counts nothing while the first outline is still open', () => {
    const one = house({ walls: house().walls.slice(0, 1), rooms: [] })
    expect(floorDrawn(one)).toBe(true)
    expect(outlineClosed(one)).toBe(false)
    expect(stripWaitText(one)).toContain('once the outline is closed')
    const three = house({ walls: house().walls.slice(0, 3), rooms: [] })
    expect(outlineClosed(three)).toBe(false)
    expect(outlineClosed(house({ rooms: [] }))).toBe(true)
    expect(outlineClosed(house())).toBe(true)
    const none = house({ walls: [], rooms: [] })
    expect(outlineClosed(none)).toBe(false)
    expect(stripWaitText(none)).toBe('Key numbers show here once a floor is drawn.')
  })
})
