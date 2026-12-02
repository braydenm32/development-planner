import { afterEach, describe, expect, it, vi } from 'vitest'
import { toMga } from '../geo'
import { layerAt, lotById, lotLabel, lotsOfProperty, parseLotDp, searchAddress, setFetch, TIMEOUT } from '../services'
import { ADDRESS_REPLY, LOT_REPLY } from './replies'

const reply = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }))

afterEach(() => setFetch(null))

describe('Lot and DP', () => {
  it('reads the ways people write it', () => {
    expect(parseLotDp('Lot 4 DP 12345')).toBe('4//DP12345')
    expect(parseLotDp('lot 4 dp12345')).toBe('4//DP12345')
    expect(parseLotDp('4/12345')).toBe('4//DP12345')
    expect(parseLotDp('4//DP12345')).toBe('4//DP12345')
    expect(parseLotDp('1/2/DP1234')).toBe('1/2/DP1234')
    expect(parseLotDp('Lot 1 Sec 2 DP 1234')).toBe('1/2/DP1234')
    expect(parseLotDp('Lot 7, Section 3, DP 758000')).toBe('7/3/DP758000')
    expect(parseLotDp('41 Burelli Street Wollongong')).toBeNull()
  })

  it('labels it plainly', () => {
    expect(lotLabel('4//DP12345')).toBe('Lot 4 DP12345')
    expect(lotLabel('1/2/DP1234')).toBe('Lot 1 Section 2 DP1234')
  })
})

describe('finding a lot', () => {
  it('lists each address once, in plain case', async () => {
    setFetch(() => reply(ADDRESS_REPLY))
    const hits = await searchAddress('41 Burelli')
    expect(hits).toEqual([
      { address: '41 Burelli Street Wollongong 2500', propId: 3204805 },
      { address: '41 Burelli Street Wollongong 2500', propId: 3204804 },
    ])
  })

  it('keeps O’Connell’s capital but not a possessive’s, and capitalises each part of a hyphened name', async () => {
    // Made-up addresses.
    setFetch(() =>
      reply([
        { address: "12 ST JOHN'S ROAD SAMPLETOWN 2000", propId: 1 },
        { address: "4 O'CONNELL STREET SAMPLETOWN 2000", propId: 2 },
        { address: '1 KU-RING-GAI CHASE ROAD SAMPLETOWN 2000', propId: 3 },
      ]),
    )
    expect((await searchAddress('x')).map(h => h.address)).toEqual([
      // Before: "12 St John'S Road".
      "12 St John's Road Sampletown 2000",
      "4 O'Connell Street Sampletown 2000",
      '1 Ku-Ring-Gai Chase Road Sampletown 2000',
    ])
  })

  it('turns the portal’s lot into the cadastre’s id and lon/lat', async () => {
    setFetch(() => reply(LOT_REPLY))
    const [lot] = await lotsOfProperty(3204805)
    expect(lot.id).toBe('401//DP715513')
    expect(lot.label).toBe('Lot 401 DP715513')
    expect(lot.ring).toHaveLength(10) // closing point dropped
    // Matches the cadastre's own first corner (recorded) to a few centimetres.
    const b = toMga([150.89888135083896, -34.426957414198725], 56)
    const nearest = Math.min(...lot.ring.map(p => toMga(p, 56)).map(a => Math.hypot(a[0] - b[0], a[1] - b[1])))
    expect(nearest).toBeLessThan(0.1)
  })

  it('fits a lot in parts to its largest part, found by address or by Lot/DP alike', async () => {
    // A made-up lot in two pieces, a 10 m square first and then 40 m by 30 m, in Web Mercator as
    // the portal answers and in lon/lat as the cadastre does.
    const [x0, y0] = [16797900, -4086300]
    const small = [[x0, y0], [x0 + 10, y0], [x0 + 10, y0 + 10], [x0, y0 + 10], [x0, y0]]
    const big = [[x0 + 50, y0], [x0 + 90, y0], [x0 + 90, y0 + 30], [x0 + 50, y0 + 30], [x0 + 50, y0]]
    const lonLat = ([x, y]: number[]) => [(x / 6378137) * (180 / Math.PI), (2 * Math.atan(Math.exp(y / 6378137)) - Math.PI / 2) * (180 / Math.PI)]
    const width = (ring: [number, number][]) => {
      const xs = ring.map(p => toMga(p, 56)[0])
      return Math.max(...xs) - Math.min(...xs)
    }
    setFetch(() => reply([{ geometry: { rings: [small, big] }, attributes: { LotDescription: '5/-/DP3000003' } }]))
    const [byAddress] = await lotsOfProperty(1)
    setFetch(() => reply({ features: [{ attributes: { lotidstring: '5//DP3000003' }, geometry: { rings: [small.map(lonLat), big.map(lonLat)] } }] }))
    const byLot = (await lotById('5//DP3000003'))!
    expect(byAddress.id).toBe(byLot.id)
    // Before, by address it was the 10 m piece (about 8 m across on the ground at this latitude).
    expect(width(byAddress.ring)).toBeCloseTo(width(byLot.ring), 1)
    expect(width(byAddress.ring)).toBeGreaterThan(30)
  })

  it('asks the cadastre for the lot by its id, quoting it safely', async () => {
    let url = ''
    setFetch(u => {
      url = String(u)
      return reply({ features: [{ attributes: { lotidstring: "4//DP1'2" }, geometry: { rings: [[[150, -34], [150.001, -34], [150.001, -34.001], [150, -34]]] } }] })
    })
    const lot = await lotById("4//DP1'2")
    expect(decodeURIComponent(url)).toContain("lotidstring='4//DP1''2'")
    expect(lot?.ring).toHaveLength(3)
  })

  it('says plainly when a service fails', async () => {
    setFetch(() => reply({}, 500))
    await expect(searchAddress('x')).rejects.toThrow(/error \(500\)/)
    setFetch(() => Promise.reject(new TypeError('offline')))
    await expect(searchAddress('x')).rejects.toThrow(/didn’t answer/)
    setFetch(() => reply({ error: { code: 400, message: 'Invalid query' } }))
    await expect(lotById('1//DP1')).rejects.toThrow(/Invalid query/)
  })

  it('gives up on a service that never answers, and still stops when asked to', async () => {
    // A request that hangs until it's stopped.
    const asked: AbortSignal[] = []
    setFetch((_u, init) => {
      const s = init!.signal!
      asked.push(s)
      return new Promise((_ok, no) => s.addEventListener('abort', () => no(new DOMException('The operation was aborted.', 'AbortError'))))
    })
    vi.useFakeTimers()
    try {
      const late = searchAddress('41 Burelli')
      const said = expect(late).rejects.toThrow(/didn’t answer in time/)
      await vi.advanceTimersByTimeAsync(TIMEOUT - 1)
      expect(asked[0].aborted).toBe(false)
      // Before, it waited for as long as the browser did: 'Reading…' stuck until a reload.
      await vi.advanceTimersByTimeAsync(1)
      await said
      const ctrl = new AbortController()
      const stopped = searchAddress('41 Burelli', ctrl.signal)
      ctrl.abort()
      await expect(stopped).rejects.toThrow(/aborted/)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('planning layers', () => {
  it('posts points in GDA94 as a form, so there is no preflight', async () => {
    let init: RequestInit | undefined
    let url = ''
    setFetch((u, i) => {
      url = String(u)
      init = i
      return reply({ features: [{ attributes: { SYM_CODE: 'R2' } }] })
    })
    const rows = await layerAt('zone', [
      [150.875, -34.435],
      [150.8751, -34.4351],
    ])
    expect(url).toMatch(/Planning_Portal_Principal_Planning\/MapServer\/19\/query$/)
    expect(init?.method).toBe('POST')
    const body = new URLSearchParams(String(init?.body))
    expect(body.get('geometryType')).toBe('esriGeometryMultipoint')
    expect(body.get('inSR')).toBe('4283')
    const g = JSON.parse(body.get('geometry')!)
    // GDA94 sits a little south-west of GDA2020: about 1.5 to 1.9 m.
    const shift = Math.hypot(...(toMga(g.points[0], 56).map((v, i) => v - toMga([150.875, -34.435], 56)[i]) as [number, number]))
    expect(shift).toBeGreaterThan(1.4)
    expect(shift).toBeLessThan(1.95)
    expect(rows).toEqual([{ SYM_CODE: 'R2' }])
  })
})
