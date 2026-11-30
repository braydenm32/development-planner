// The LEP's mapped controls (height of buildings, floor space ratio, minimum lot size) read from
// recorded planning map replies, no network: fed into the DA checks in place of the council's
// default, shown beside the Housing Code where stricter, and a fallback when the lot isn't placed.

import { describe, expect, it } from 'vitest'
import { mapChecks } from '../../map/checks'
import { factsFrom, type PlanningFacts } from '../../map/planning'
import type { Attrs } from '../../map/services'
import { FSR_ROW, HEIGHT_ROW, LEP_ROW, LOT_SIZE_ROW, ZONE_ROWS } from '../../map/__tests__/replies'
import { checksOf } from '../useChecks'
import { lepValue, lotSizeM2 } from '../lep'
import { fixOf } from '../targets'
import type { Measures } from '../measure'
import type { CheckResult, CheckSettings } from '../types'
import { measureSample, site } from './sample'

const AT = '2026-11-09T05:00:00Z'

/** The planning maps' replies for a made-up R2 lot, with the height, floor space ratio and lot size rows changed as asked. */
function facts(o: { height?: number | null; fsr?: number | null; lotSize?: number | null; zone?: Attrs[]; failed?: ('height' | 'fsr' | 'lotSize')[] } = {}): PlanningFacts {
  const one = (k: 'height' | 'fsr' | 'lotSize', row: Attrs | null) => (o.failed?.includes(k) ? null : { middle: row ? [row] : [], inside: [] })
  return factsFrom(
    {
      lep: { middle: [LEP_ROW], inside: [] },
      zone: { middle: o.zone ?? ZONE_ROWS.mangerton, inside: o.zone ?? ZONE_ROWS.mangerton },
      height: one('height', o.height === null ? null : { ...HEIGHT_ROW, MAX_B_H: o.height ?? 9, MAX_B_H_M: o.height ?? 9 }),
      fsr: one('fsr', o.fsr === null ? null : { ...FSR_ROW, FSR: o.fsr ?? 0.5 }),
      lotSize: one('lotSize', o.lotSize === null ? null : { ...LOT_SIZE_ROW, LOT_SIZE: o.lotSize ?? 449 }),
      heritage: { middle: [], inside: [] },
      bushfire: { middle: [], inside: [] },
      flood: { middle: [], inside: [] },
      landslide: { middle: [], inside: [] },
    },
    AT,
  )
}

const s = site()
const plain = measureSample({ checks: { frontEdge: 0 } }, s)

/** The sample house's measures with its height, floor area and settings set by hand, so the limits are what's tested. */
function ms(patch: Partial<Measures> = {}, checks: Partial<CheckSettings> = {}): Measures {
  return { ...plain, hasRoof: true, ...patch, settings: { ...plain.settings, ...checks } }
}

const rows = (m: Measures, planning: PlanningFacts | null, pathway: 'cdc' | 'da' = 'da') => Object.fromEntries(checksOf(m, planning, pathway).results.map(r => [r.id, r])) as Record<string, CheckResult>

describe('LEP height of buildings from the map', () => {
  it('passes a house under the mapped height on a DA, citing the map', () => {
    const r = rows(ms({ height: 8.2 }), facts({ height: 9 }))['da-height']
    expect(r.status).toBe('pass')
    expect(r.limit).toBe('9.00 m (NSW planning map)')
    expect(r.note).toMatch(/NSW planning map: LEP height of buildings, 9 m, in place of B1’s figure for R2/)
    expect(r.source.clause).toBe('Wollongong LEP 2009 cl 4.3(2), Height of Buildings Map')
    expect(r.source.asAt).toMatch(/NSW planning map: LEP height of buildings, 9 m, read 9 Nov 2026/)
    expect(r.source.confidence).toBe('read')
  })

  it('fails a house over a lower mapped height that the council’s default would pass', () => {
    const r = rows(ms({ height: 8.2 }), facts({ height: 7.5 }))['da-height']
    expect(r.status).toBe('fail')
    expect(r.limit).toBe('7.50 m (NSW planning map)')
    expect(fixOf(r)).toMatchObject({ area: 'design', tab: 'roofs' })
  })

  it('keeps the Housing Code’s 8.5 m on a CDC, with the stricter LEP beside it', () => {
    const r = rows(ms({ height: 8.2 }), facts({ height: 7.5 }), 'cdc')['hc-height']
    expect(r.status).toBe('pass')
    expect(r.limit).toBe('8.5 m; the LEP’s 7.5 m is for a DA')
    expect(r.note).toMatch(/A DA would be held to 7.5 m, which this house is over by 0.70 m/)
    // A taller map value than the Housing Code's isn't shown.
    expect(rows(ms({ height: 8.2 }), facts({ height: 9 }), 'cdc')['hc-height'].limit).toBe('8.5 m')
  })

  it('lets a value typed under Lot facts override the map, and says what the map has', () => {
    const r = rows(ms({ height: 8.2 }, { lepHeight: 8 }), facts({ height: 9 }))['da-height']
    expect(r.status).toBe('fail')
    expect(r.note).toMatch(/Entered under Lot facts: 8 m. The NSW planning map says 9 m/)
    // The same number as the map's (from the old "Use the map's value" button) reads as the map's.
    expect(lepValue({ ...ms({}, { lepHeight: 9 }), planning: facts() }, 'height')!.from).toBe('map')
  })
})

describe('LEP floor space ratio from the map', () => {
  const area = plain.lotArea
  it('passes and fails the gross floor area over the site area against the mapped ratio', () => {
    const under = rows(ms({ gfa: 0.4 * area }), facts({ fsr: 0.5 }))['da-fsr']
    expect(under.status).toBe('pass')
    expect(under.limit).toBe('0.50:1 (NSW planning map)')
    expect(under.note).toMatch(/^From the NSW planning map: LEP floor space ratio, 0.5:1/)
    expect(under.source.clause).toMatch(/Floor Space Ratio Map$/)
    const over = rows(ms({ gfa: 0.6 * area }), facts({ fsr: 0.5 }))['da-fsr']
    expect(over.status).toBe('fail')
    expect(over.value).toMatch(/^0.60:1/)
    expect(fixOf(over)).toMatchObject({ area: 'design' })
  })

  it('shows a stricter LEP ratio beside the Housing Code’s floor area table on a CDC', () => {
    const r = rows(ms({ gfa: 200 }), facts({ fsr: 0.2 }), 'cdc')['hc-gfa']
    expect(r.limit).toMatch(/the LEP’s 0.2:1 \(\d+\.\d m²\) is for a DA/)
    expect(r.note).toMatch(/a CDC goes by the Housing Code’s own table/)
  })
})

describe('minimum lot size', () => {
  const m = ms()
  const lot = (min: number) => mapChecks(facts({ lotSize: min }), 'da', m).find(r => r.id === 'map:lot-size')!

  it('is a fact about the lot, never a fail', () => {
    for (const min of [100, m.lotArea * 0.8, m.lotArea * 2]) expect(lot(min).status).toBe('info')
    expect(lot(100).note).toMatch(/at least twice the minimum/)
    expect(lot(m.lotArea * 0.8).note).toMatch(/under twice it/)
    expect(lot(m.lotArea * 2).note).toMatch(/smaller than the minimum.*doesn’t stop a house/)
    expect(lot(449).note).toMatch(/dual occupancy/)
    expect(lot(449).source.clause).toBe('Wollongong Local Environmental Plan 2009 cl 4.1, Lot Size Map')
    expect(lot(449).value).toBe(`449 m² on the map; this lot is ${Math.round(m.lotArea)} m²`)
  })

  it('reads the map’s units', () => {
    expect(lotSizeM2('449 m²')).toBe(449)
    expect(lotSizeM2('40 ha')).toBe(400000)
    expect(lotSizeM2('Varies')).toBeNull()
  })
})

describe('when the maps haven’t been read', () => {
  it('falls back to the council’s default and says it’s not looked up yet', () => {
    const r = rows(ms({ height: 8.2 }), null)
    expect(r['da-height'].status).toBe('pass')
    expect(r['da-height'].limit).toBe('9.00 m (B1’s figure for R2; look up this lot’s map value)')
    expect(r['da-height'].note).toMatch(/^Not looked up yet: place the block under Site › Map/)
    expect(r['da-fsr'].status).toBe('unknown')
    expect(r['da-fsr'].note).toMatch(/^Not looked up yet/)
    expect(fixOf(r['da-fsr'])).toMatchObject({ area: 'site', tab: 'map' })
    expect(Object.keys(r).some(id => id.startsWith('map:'))).toBe(false)
    // The Housing Code rows are as they were.
    expect(rows(ms({ height: 8.2 }), null, 'cdc')['hc-height'].limit).toBe('8.5 m')
  })

  it('says when a layer didn’t answer, and keeps checking the rest', () => {
    const r = rows(ms({ height: 8.2 }), facts({ failed: ['height', 'fsr', 'lotSize'] }))
    expect(r['da-height'].note).toMatch(/Height of Buildings Map didn’t answer/)
    expect(r['da-height'].status).toBe('pass')
    expect(r['da-fsr'].status).toBe('unknown')
    expect(r['map:lot-size'].status).toBe('info')
    expect(r['map:zone'].status).toBe('pass')
  })

  it('says when the map has no value at the lot', () => {
    const r = rows(ms(), facts({ fsr: null }))['da-fsr']
    expect(r.status).toBe('unknown')
    expect(r.note).toMatch(/no floor space ratio at this lot/)
  })
})

describe('zones where a house is prohibited', () => {
  const industrial = [{ EPI_NAME: LEP_ROW.EPI_NAME, LGA_NAME: 'WOLLONGONG', LAY_CLASS: 'General Industrial', SYM_CODE: 'E4', PURPOSE: null }]

  it('fails on either route, clearly', () => {
    for (const p of ['cdc', 'da'] as const) {
      const r = rows(ms(), facts({ zone: industrial }), p)['map:zone']
      expect(r.status).toBe('fail')
      expect(r.title).toBe('Zone: a house isn’t allowed here')
      expect(r.value).toBe('E4 General Industrial')
      expect(r.note).toMatch(/neither a CDC nor a DA can approve one/)
    }
  })

  it('warns about a road reserve across part of the lot, and passes nothing it shouldn’t', () => {
    const f = factsFrom({ zone: { middle: ZONE_ROWS.mangerton, inside: [...ZONE_ROWS.mangerton, ...ZONE_ROWS.road] } }, AT)
    const r = mapChecks(f, 'da').find(x => x.id === 'map:zone')!
    expect(r.status).toBe('warn')
    expect(r.note).toMatch(/A house isn’t allowed in SP2, so keep it on the R2 part/)
  })
})
