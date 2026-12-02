import { describe, expect, it } from 'vitest'
import { parseDxf } from '../dxf'
import { signedArea } from '../geom'
import { analyzeLayers, buildSurvey, guessRoles } from '../survey'
import { buildTerrain } from '../terrain'
import { buildSiteSolid, isWatertight } from '../terrainMesh'
import { dxf, insert, lwpolyline, plane, planeSurvey, point, polyline3d, text } from './fixtures'

describe('parseDxf', () => {
  it('reads 3D polylines, LWPOLYLINE elevation, points and text', () => {
    const doc = parseDxf(planeSurvey())
    const kinds = doc.entities.reduce<Record<string, number>>((acc, e) => {
      acc[e.kind] = (acc[e.kind] ?? 0) + 1
      return acc
    }, {})
    expect(kinds.point).toBe(2)
    expect(kinds.text).toBe(1)
    const contour = doc.entities.find(e => e.kind === 'polyline' && e.layer === 'CONTOUR_MAJOR')
    expect(contour?.kind === 'polyline' && contour.points.every(p => p[2] === contour.points[0][2])).toBe(true)

    const lw = parseDxf(dxf([lwpolyline('C', [[0, 0], [1, 1]], 82.5)])).entities[0]
    expect(lw.kind === 'polyline' && lw.points[1]).toEqual([1, 1, 82.5])
  })

  it('converts millimetre drawings to metres', () => {
    const doc = parseDxf(dxf([point('P', [1000, 2000, 80000])], 4))
    expect(doc.unitScale).toBe(0.001)
    expect(doc.entities[0].kind === 'point' && doc.entities[0].p).toEqual([1, 2, 80])
  })

  it('rejects files that are not DXF', () => {
    // In plain words, with what to do, rather than "bad group code".
    expect(() => parseDxf('hello\nworld\n')).toThrow(/doesn’t read as a DXF.*Ask your surveyor/)
  })

  it('reads a file with blank lines after its end marker', () => {
    const file = dxf([point('P', [1, 2, 3])])
    for (const end of ['\n', '\n\n', '\r\n\r\n', '\n  \n']) {
      expect(parseDxf(file + end).entities).toEqual([{ kind: 'point', layer: 'P', p: [1, 2, 3] }])
    }
  })

  it('reads a ground model saved as a polyface or polygon mesh as spot levels', () => {
    // Made-up: four vertices at RL 45 to 48 and two triangles (face records hold vertex numbers only).
    const verts: [number, number, number][] = [
      [1000, 1000, 45],
      [1020, 1000, 46],
      [1020, 1030, 47],
      [1000, 1030, 48],
    ]
    const polyface = [
      [0, 'POLYLINE', 8, 'TIN', 66, 1, 10, 0, 20, 0, 30, 0, 70, 64, 71, 4, 72, 2],
      ...verts.map(([x, y, z]) => [0, 'VERTEX', 8, 'TIN', 10, x, 20, y, 30, z, 70, 192]),
      [0, 'VERTEX', 8, 'TIN', 10, 0, 20, 0, 30, 0, 70, 128, 71, 1, 72, 2, 73, 3],
      [0, 'VERTEX', 8, 'TIN', 10, 0, 20, 0, 30, 0, 70, 128, 71, 1, 72, 3, 73, 4],
      [0, 'SEQEND', 8, 'TIN'],
    ]
    // The same four as a 2 x 2 polygon mesh.
    const polygonMesh = [
      [0, 'POLYLINE', 8, 'TIN', 66, 1, 10, 0, 20, 0, 30, 0, 70, 16, 71, 2, 72, 2],
      ...verts.map(([x, y, z]) => [0, 'VERTEX', 8, 'TIN', 10, x, 20, y, 30, z, 70, 64]),
      [0, 'SEQEND', 8, 'TIN'],
    ]
    for (const mesh of [polyface, polygonMesh]) {
      const doc = parseDxf(dxf([mesh.flat().join('\n')]))
      expect(doc.entities).toEqual(verts.map(p => ({ kind: 'point', layer: 'TIN', p })))
      const roles = guessRoles(analyzeLayers(doc))
      expect(roles.TIN).toBe('levels')
      expect(buildSurvey(doc, roles).levels.map(l => l.z)).toEqual([45, 46, 47, 48])
    }
  })

  describe('entities mirrored in CAD (an extrusion direction other than straight up)', () => {
    const down = [210, 0, 220, 0, 230, -1]
    const read = (...ents: (string | number)[][]) => parseDxf(dxf(ents.map(e => e.join('\n')))).entities

    it('reads a mirrored polyline, circle, text and block where they are drawn', () => {
      // Made-up: stored at easting -500123 and RL -41 in their own coordinates, which point down.
      const [lw, circle, txt, block] = read(
        [0, 'LWPOLYLINE', 8, 'C', 90, 2, 70, 0, 38, -41, 10, -500123, 20, 6000100, 10, -500133, 20, 6000110, ...down],
        [0, 'CIRCLE', 8, 'TREES', 10, -500125, 20, 6000105, 30, -40, 40, 2, ...down],
        [0, 'TEXT', 8, 'LABELS', 10, -500124, 20, 6000106, 30, -41, 40, 0.25, 1, '41.00', ...down],
        [0, 'INSERT', 8, 'PITS', 2, 'PIT', 10, -500126, 20, 6000107, 30, -40.5, ...down],
      )
      expect(lw).toEqual({ kind: 'polyline', layer: 'C', points: [[500123, 6000100, 41], [500133, 6000110, 41]], closed: false, is3d: false })
      expect(circle.kind === 'circle' && [circle.p, circle.r]).toEqual([[500125, 6000105, 40], 2])
      expect(txt.kind === 'text' && txt.p).toEqual([500124, 6000106, 41])
      expect(block.kind === 'insert' && block.p).toEqual([500126, 6000107, 40.5])
    })

    it('mirrors an arc and a 2D polyline, but not a 3D polyline or MTEXT, whose points are the drawing’s own', () => {
      // An arc a quarter round from 0° to 90° about (-10, 5), seen from below: from (9, 5) to (10, 6) as drawn.
      const [arc, poly2d, poly3d, mtext] = read(
        [0, 'ARC', 8, 'A', 10, -10, 20, 5, 30, -2, 40, 1, 50, 0, 51, 90, ...down],
        [0, 'POLYLINE', 8, 'P', 66, 1, 10, 0, 20, 0, 30, -7, 70, 0, ...down, 0, 'VERTEX', 8, 'P', 10, -1, 20, 2, 0, 'VERTEX', 8, 'P', 10, -3, 20, 4, 0, 'SEQEND'],
        [0, 'POLYLINE', 8, 'P', 66, 1, 10, 0, 20, 0, 30, 0, 70, 8, ...down, 0, 'VERTEX', 8, 'P', 10, -1, 20, 2, 30, 5, 70, 32, 0, 'VERTEX', 8, 'P', 10, -3, 20, 4, 30, 6, 70, 32, 0, 'SEQEND'],
        [0, 'MTEXT', 8, 'LABELS', 10, 3, 20, 4, 30, 0, 40, 0.25, 1, 'TREE', ...down],
      )
      const ends = (e: typeof arc) => (e.kind === 'polyline' ? [e.points[0], e.points[e.points.length - 1]].map(p => p.map(v => Math.round(v * 1e9) / 1e9 || 0)) : null)
      expect(ends(arc)).toEqual([[9, 5, 2], [10, 6, 2]])
      expect(poly2d.kind === 'polyline' && poly2d.points).toEqual([[1, 2, 7], [3, 4, 7]])
      expect(poly3d.kind === 'polyline' && poly3d.points).toEqual([[-1, 2, 5], [-3, 4, 6]])
      expect(mtext.kind === 'text' && mtext.p).toEqual([3, 4, 0])
    })

    it('turns one on its side by the arbitrary axis rule, and reads one pointing straight up as before', () => {
      // Pointing east (1, 0, 0): its own x runs north, y up and z east.
      const [side] = read([0, 'CIRCLE', 8, 'C', 10, 2, 20, 3, 30, 4, 40, 1, 210, 1, 220, 0, 230, 0])
      expect(side.kind === 'circle' && side.p.map(v => Math.round(v * 1e9) / 1e9)).toEqual([4, 2, 3])
      const lw = [0, 'LWPOLYLINE', 8, 'C', 90, 2, 70, 0, 38, 41, 10, 500123, 20, 6000100, 10, 500133, 20, 6000110]
      expect(read([...lw, 210, 0, 220, 0, 230, 1])).toEqual(read(lw))
    })
  })

  describe('curved sides (a vertex bulge)', () => {
    // A made-up 20 x 30 m lot; bulge 1 is a half circle, + to the right of the way the side runs.
    const corners = [
      [1000, 1000],
      [1020, 1000],
      [1020, 1030],
      [1000, 1030],
    ]
    const lw = (bulges: Record<number, number>) =>
      [0, 'LWPOLYLINE', 8, 'LOT', 90, 4, 70, 1, ...corners.flatMap(([x, y], i) => [10, x, 20, y, ...(i in bulges ? [42, bulges[i]] : [])])].join('\n')
    const poly = (bulges: Record<number, number>) =>
      [
        [0, 'POLYLINE', 8, 'LOT', 66, 1, 10, 0, 20, 0, 30, 0, 70, 1],
        ...corners.map(([x, y], i) => [0, 'VERTEX', 8, 'LOT', 10, x, 20, y, 30, 0, ...(i in bulges ? [42, bulges[i]] : [])]),
        [0, 'SEQEND', 8, 'LOT'],
      ]
        .flat()
        .join('\n')
    const lot = (entity: string) => {
      const survey = buildSurvey(parseDxf(dxf([entity, point('SPOTS', [1005, 1005, 40]), point('SPOTS', [1015, 1005, 41]), point('SPOTS', [1010, 1025, 42])])), {
        LOT: 'boundary',
        SPOTS: 'levels',
      })
      return { area: Math.abs(signedArea(survey.boundary)), origin: survey.origin }
    }
    const halfCircle = (r: number) => (Math.PI * r * r) / 2

    it('reads an arc out of the lot as an arc, in both polyline forms', () => {
      for (const make of [lw, poly]) {
        const { area, origin } = lot(make({ 0: 1 }))
        expect(area).toBeCloseTo(600 + halfCircle(10), -1)
        expect(area).toBeGreaterThan(755)
        expect(origin).toEqual([1000, 990])
      }
      expect(lot(lw({})).area).toBeCloseTo(600, 6)
    })

    it('bends the other way for a negative bulge, and on the closing side too', () => {
      expect(lot(lw({ 0: -1 })).area).toBeCloseTo(600 - halfCircle(10), -1)
      expect(lot(poly({ 3: 1 })).area).toBeCloseTo(600 + halfCircle(15), -1)
    })
  })
})

describe('layer roles', () => {
  it('guesses contours, boundary, spot levels, reference points and labels', () => {
    const roles = guessRoles(analyzeLayers(parseDxf(planeSurvey())))
    expect(roles).toEqual({
      CONTOUR_MAJOR: 'contour',
      CONTOUR_MINOR: 'contour',
      LABELS: 'ignore',
      LOT_BOUNDARY: 'boundary',
      SKETCH_POINTS: 'reference',
      SPOTS: 'levels',
    })
  })
})

describe('survey warnings', () => {
  it('warns about spot levels with no height (RL 0), as it does for contours', () => {
    // Made-up contours 40 to 44 inside a lot, and a spot whose RL is only written beside it.
    const ground = [
      ...[40, 41, 42, 43, 44].map(z => polyline3d('CONTOURS', [[1000, 1000 + (z - 40) * 5, z], [1030, 1000 + (z - 40) * 5, z]])),
      lwpolyline('LOT_BOUNDARY', [[1000, 1000], [1030, 1000], [1030, 1020], [1000, 1020], [1000, 1000]]),
    ]
    const read = (spot: number) => {
      const doc = parseDxf(dxf([...ground, point('SPOT_LEVELS', [1015, 1007, spot]), text('SPOT_LEVELS', [1015.5, 1007, 0], '41.10')]))
      const roles = guessRoles(analyzeLayers(doc))
      expect(roles.SPOT_LEVELS).toBe('levels')
      return buildSurvey(doc, roles).warnings
    }
    expect(read(41.1)).toEqual([])
    expect(read(0)).toEqual(['1 spot level(s) have an RL of 0, so they may be missing their heights.'])
  })
})

describe('spot levels drawn as blocks', () => {
  // A made-up 30 x 20 m lot with no contours.
  const lot = lwpolyline('LOT_BOUNDARY', [[1000, 1000], [1030, 1000], [1030, 1020], [1000, 1020], [1000, 1000]])
  const spots: [number, number, number][] = [
    [1005, 1005, 41.2],
    [1025, 1005, 41.6],
    [1025, 1015, 42.4],
    [1005, 1015, 42.0],
  ]

  it('are guessed as spot levels and shape the ground at their heights', () => {
    // Before, the layer was guessed 'ignore', and set to spot levels by hand still gave "No contours or spot levels found".
    const doc = parseDxf(dxf([lot, ...spots.map(p => insert('SPOT_LEVELS', 'SPOT', p, { RL: String(p[2]) }))]))
    const roles = guessRoles(analyzeLayers(doc))
    expect(roles).toEqual({ LOT_BOUNDARY: 'boundary', SPOT_LEVELS: 'levels' })
    const survey = buildSurvey(doc, roles)
    expect(survey.levels.map(p => [p.x + survey.origin[0], p.y + survey.origin[1], p.z])).toEqual(spots)
    expect(survey.warnings).toEqual([])
  })

  it('take a block at RL 0 from its RL, LEVEL, ELEV or HEIGHT attribute, and leave one with none out with a warning', () => {
    const doc = parseDxf(
      dxf([
        lot,
        insert('SPOT_LEVELS', 'SPOT', [1005, 1005, 0], { RL: '41.20' }),
        insert('SPOT_LEVELS', 'SPOT', [1025, 1005, 0], { NO: '7', LEVEL: 'RL 41.6' }),
        insert('SPOT_LEVELS', 'SPOT', [1025, 1015, 0], { ELEV: '42.4m' }),
        insert('SPOT_LEVELS', 'SPOT', [1005, 1015, 42]),
        // No level: left out rather than pulling the ground to RL 0.
        insert('SPOT_LEVELS', 'SPOT', [1015, 1010, 0]),
        insert('SPOT_LEVELS', 'SPOT', [1016, 1010, 0], { RL: '41,90' }),
        // Reference points drawn as blocks are kept for display too.
        insert('CHECK_SPOTS', 'X', [1010, 1010, 41.7]),
      ]),
    )
    const roles = guessRoles(analyzeLayers(doc))
    expect(roles).toEqual({ CHECK_SPOTS: 'reference', LOT_BOUNDARY: 'boundary', SPOT_LEVELS: 'levels' })
    const survey = buildSurvey(doc, roles)
    expect(survey.levels.map(p => p.z)).toEqual([41.2, 41.6, 42.4, 42])
    expect(survey.reference.map(p => p.z)).toEqual([41.7])
    expect(survey.warnings).toEqual(['2 spot level(s) have an RL of 0, so they may be missing their heights.'])
  })

  it('are guessed only where the name says so or most blocks sit at a height, so plain symbols stay ignored', () => {
    const layer = (name: string, zs: number[], label = false) => [
      ...zs.map((z, k) => insert(name, 'SYM', [1005 + k, 1005, z])),
      ...(label ? [text(name, [1005, 1006, 0], '41.20')] : []),
    ]
    const doc = parseDxf(
      dxf([
        lot,
        ...layer('SYMBOLS', [0, 0, 0, 41.2]),
        ...layer('SURVEY_MARKS', [41.2, 41.3, 0]),
        ...layer('RL', [0, 0], true),
        ...layer('SPOT_HEIGHTS', [0], true),
        ...layer('PITS', [41.2, 41.3]),
      ]),
    )
    expect(guessRoles(analyzeLayers(doc))).toEqual({
      LOT_BOUNDARY: 'boundary',
      PITS: 'service-stormwater',
      RL: 'levels',
      SPOT_HEIGHTS: 'levels',
      SURVEY_MARKS: 'levels',
      SYMBOLS: 'ignore',
    })
  })
})

describe('terrain', () => {
  const doc = parseDxf(planeSurvey())
  const survey = buildSurvey(doc, guessRoles(analyzeLayers(doc)))

  it('moves data to a local origin and closes the boundary ring', () => {
    expect(survey.origin).toEqual([1000, 997])
    expect(survey.boundary).toHaveLength(4)
    expect(survey.boundaryIsGuess).toBe(false)
    expect(survey.reference).toHaveLength(1)
  })

  it('reproduces a planar site exactly when unsmoothed', () => {
    const { grid, stats } = buildTerrain(survey, { cellSize: 0.5, smoothPasses: 0 })
    for (const [x, y] of [[5, 10], [12.3, 20.7], [20, 5]]) {
      // local -> world offset is (1000, 997)
      expect(grid.sample(x, y)).toBeCloseTo(plane(x, y - 3), 3)
    }
    expect(stats.area).toBeGreaterThan(600)
    // Downhill on z = 0.1x + 0.2y points south-south-west.
    expect(stats.fallBearing).toBeGreaterThan(180)
    expect(stats.fallBearing).toBeLessThan(225)
    expect(stats.meanSlopePct).toBeCloseTo(Math.hypot(0.1, 0.2) * 100, 1)
  })

  it('builds a closed, consistently wound site solid', () => {
    const { grid, stats } = buildTerrain(survey, { cellSize: 0.5 })
    const solid = buildSiteSolid(grid, survey.boundary, stats.minRL - 1)
    expect(solid.surfaceIndexCount).toBeGreaterThan(0)
    expect(isWatertight(solid.indices)).toBe(true)
    for (const v of solid.positions) expect(Number.isFinite(v)).toBe(true)
  })
})
