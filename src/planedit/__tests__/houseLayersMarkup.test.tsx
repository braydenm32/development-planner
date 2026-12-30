// The house's markup on the plan (stairs, furniture, walls, doors and windows, roofs), and that of the
// garden's paths and beds and the sketch lines just under it, pinned to what it was when each was
// written straight as SVG: they are now marks (src/plancanvas) drawn as SVG or on a canvas, and the SVG
// has to stay the same. Made-up house only.

import '../../plancanvas/__tests__/asSvg'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { useLandscapeLayer } from '../../landscape/useLandscapeLayer'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { planarFaces, wallPolygons } from '../../plan/geometry'
import type { Opening, Plan } from '../../plan/model'
import { roofGeometry } from '../../plan/roof'
import type { SnapResult } from '../../plan/snap'
import { usePlan } from '../../plan/store'
import { liveValue } from '../../pointer/liveValue'
import { useSketchLayer } from '../../sketch/useSketchLayer'
import type { PlanEnv } from '../env'
import { HouseLayers } from '../HouseLayers'
import { onScreen } from '../onScreen'
import { planSymbols } from '../symbols'
import type { PlanScene } from '../usePlanScene'
import type { PlanState } from '../usePlanState'
import type { PlanScreen } from '../useViewport'

const L = 'level_ground'
const size = { w: 800, h: 600 }
const screen = { ...onScreen({ cx: 5, cy: 7, k: 40 }, 0.1, size), size } as unknown as PlanScreen
/** The markup a piece to a line, each one's settings in the order of the alphabet: which is written first says nothing. */
const lines = (ui: ReactNode) =>
  renderToStaticMarkup(<>{ui}</>)
    .replaceAll('><', '>\n<')
    .replace(/<(\w+)((?: [\w-]+="[^"]*")+)>/g, (_, tag: string, set: string) => `<${tag}${(set.match(/ [\w-]+="[^"]*"/g) ?? []).sort().join('')}>`)

/** The house of a plan, with something in it picked. */
function markup(plan: Plan, picked: { type: string; id: string } | null = null) {
  const now = { plan, level: L, group: false, selection: picked, extra: [], tool: 'select', viewOnly: false, isSel: (type: string, id: string) => picked?.type === type && picked.id === id } as unknown as PlanState
  const polys = wallPolygons(plan.walls)
  const scene = {
    walls: plan.walls, polys, faces: planarFaces(plan.walls), wallOutlines: [...polys.values()], stairs: plan.stairs, furniture: plan.furniture,
    roofShapes: plan.roofs.map(roof => ({ roof, g: roofGeometry(roof) })), underlay: { boundary: [] },
  } as unknown as PlanScene
  return lines(<HouseLayers env={{ now, scene, screen, symbols: planSymbols(now, scene, screen) } as unknown as PlanEnv} />)
}
const bare = (more: Partial<Plan>): Plan => ({ ...garageFloor(), walls: [], openings: [], rooms: [], areas: [], ...more })
/** One wall, and something in it. */
const inWall = (o: Partial<Opening>): Plan => {
  const w = garageFloor().walls[1]
  return bare({ walls: [w], openings: [{ id: 'o', wall: w.id, kind: 'door', offset: 2, width: 0.9, height: 2.04, sill: 0, flipHinge: false, flipSwing: false, ...o }] })
}

describe('the house on the plan as SVG', () => {
  it('is its walls, each of its kind, the picked one marked', () => {
    const walls = garageFloor().walls
    expect(markup(bare({ walls: [walls[1], walls[6], { ...walls[1], id: 'rw', kind: 'retaining', a: [0, 0], b: [3, 0] }] }), { type: 'wall', id: 'hall_w' })).toMatchInlineSnapshot(`
      "<path class="wall external" d="M218.5 434.8L429.5 413.6L428.3 401.7L217.4 422.8Z">
      </path>
      <path class="wall internal selected" d="M493.8 15.2L531.8 393.5L536.2 393.1L498.2 14.8Z">
      </path>
      <path class="wall retaining" d="M229.6 604.5L349.0 592.6L347.8 580.6L228.4 592.6Z">
      </path>"
    `)
  })

  it('is each kind of door, window and opening in its wall', () => {
    const kinds: Partial<Opening>[] = [{ flipHinge: true }, { style: 'sliding', width: 2.1 }, { kind: 'window', width: 1.2 }, { kind: 'garage', width: 2.7 }, { kind: 'opening' }]
    expect(kinds.map(o => markup(inWall(o)).split('\n').slice(2).join('\n')).join('\n\n')).toMatchInlineSnapshot(`
      "<g>
      <path class="opening-gap" d="M280.3 428.8L316.1 425.2L314.8 412.9L279.0 416.5Z">
      </path>
      <path class="opening" d="M314.8 412.9L311.2 377.0">
      </path>
      <path class="opening swing" d="M311.2 377.0L307.8 377.6L304.3 378.4L301.0 379.6L297.8 381.1L294.8 383.0L292.0 385.1L289.3 387.5L287.0 390.1L284.9 392.9L283.1 396.0L281.6 399.1L280.4 402.5L279.5 405.9L279.0 409.4L278.8 412.9L279.0 416.5">
      </path>
      </g>

      <g>
      <path class="opening-gap" d="M256.4 431.2L340.0 422.8L338.7 410.5L255.1 418.9Z">
      </path>
      <path class="opening kind-door" d="M256.4 431.2L255.1 418.9M340.0 422.8L338.7 410.5M255.6 423.4L301.6 418.8M293.5 422.8L339.5 418.2">
      </path>
      <path class="opening swing" d="">
      </path>
      </g>

      <g>
      <path class="opening-gap" d="M274.3 429.4L322.1 424.6L320.8 412.3L273.1 417.1Z">
      </path>
      <path class="opening" d="M273.9 425.3L321.6 420.5M273.5 421.2L321.2 416.4">
      </path>
      <path class="opening" d="M274.3 429.4L273.1 417.1M322.1 424.6L320.8 412.3">
      </path>
      </g>

      <g>
      <path class="opening-gap" d="M244.4 432.4L351.9 421.6L350.7 409.3L243.2 420.1Z">
      </path>
      <path class="opening" d="M244.4 432.4L243.2 420.1M351.9 421.6L350.7 409.3">
      </path>
      <path class="opening garage-panel" d="M243.8 426.2L351.3 415.4">
      </path>
      </g>

      <g>
      <path class="opening-gap" d="M280.3 428.8L316.1 425.2L314.8 412.9L279.0 416.5Z">
      </path>
      <path class="opening head" d="M280.3 428.8L316.1 425.2M279.0 416.5L314.8 412.9">
      </path>
      </g>"
    `)
  })

  it('is a picked door with its gap to each end of the wall', () => {
    expect(markup(inWall({ flipSwing: true }), { type: 'opening', id: 'o' })).toMatchInlineSnapshot(`
      "<path class="wall external" d="M218.5 434.8L429.5 413.6L428.3 401.7L217.4 422.8Z">
      </path>
      <g>
      <path class="opening-gap" d="M280.3 428.8L316.1 425.2L314.8 412.9L279.0 416.5Z">
      </path>
      <path class="opening selected" d="M280.3 428.8L283.9 464.6">
      </path>
      <path class="opening selected swing" d="M283.9 464.6L287.3 464.1L290.8 463.2L294.1 462.0L297.3 460.5L300.3 458.7L303.1 456.6L305.8 454.2L308.1 451.6L310.2 448.7L312.0 445.7L313.5 442.5L314.7 439.2L315.6 435.8L316.1 432.3L316.3 428.7L316.1 425.2">
      </path>
      </g>
      <g>
      <text class="live-dim" dominant-baseline="middle" text-anchor="middle" transform="rotate(-5.729577951308265 248.7959968908329 425.7233050940158)" x="248.7959968908329" y="425.7233050940158">1550</text>
      <text class="live-dim" dominant-baseline="middle" text-anchor="middle" transform="rotate(-5.729577951308215 372.1765133853081 413.34396142980916)" x="372.1765133853081" y="413.34396142980916">2850</text>
      </g>"
    `)
  })

  it('is the stairs, then the furniture, turned and with its note, and what is overhead', () => {
    const plan = bare({
      stairs: [{ id: 'st', level: L, at: [6, 1], angle: 90, width: 1, base: 0, rise: 1, going: 0.25, shape: 'straight', turn: 'left', toLevel: null }] as unknown as Plan['stairs'],
      furniture: [
        { id: 'f1', level: L, kind: 'fridge', at: [2, 6], rotation: 90, width: 0.9, depth: 0.75, height: 1.8 },
        { id: 'f2', level: L, kind: 'pergola', at: [5, 8], rotation: 0, width: 1.2, depth: 1.5, height: 2.7 },
      ],
    })
    expect(markup(plan, { type: 'furniture', id: 'f1' })).toMatchInlineSnapshot(`
      "<g class="stair">
      <path class="stair-body" d="M483.7 532.8L478.7 483.1L438.9 487.1L443.9 536.8Z">
      </path>
      <path class="stair-treads" d="M483.7 532.8L443.9 536.8M482.7 522.9L442.9 526.9M481.7 512.9L441.9 516.9M480.7 503.0L440.9 507.0M479.7 493.0L439.9 497.0M478.7 483.1L438.9 487.1">
      </path>
      <path class="stair-walk" d="M463.8 534.8L458.8 485.1M452.8 497.7L458.8 485.1L467.1 496.3">
      </path>
      </g>
      <g class="furniture selected">
      <path class="furniture-fill" d="M301.3 368.2L297.7 332.4L267.9 335.4L271.5 371.2Z">
      </path>
      <path class="furniture-lines" d="M299.3 368.4L295.7 332.6M299.5 350.3L297.5 350.5">
      </path>
      <text class="furniture-code" dominant-baseline="middle" text-anchor="middle" transform="rotate(84.27042204869174 284.59283683251005 351.7801766087404)" x="284.59283683251005" y="351.7801766087404">REF</text>
      </g>
      <g class="furniture">
      <path class="furniture-fill" d="M375.1 292.4L378.7 292.1L378.3 288.5L374.8 288.9ZM419.3 288.0L422.9 287.7L422.5 284.1L418.9 284.4Z">
      </path>
      <path class="furniture-lines" d="">
      </path>
      <path class="furniture-lines over" d="M375.1 292.4L422.9 287.7L416.9 228.0L369.1 232.7L375.1 292.4M399.0 290.0L393.0 230.3">
      </path>
      <text class="furniture-code" dominant-baseline="middle" text-anchor="middle" transform="rotate(-5.729577951308239 396.00666333412687 260.199833388879)" x="396.00666333412687" y="260.199833388879">PERGOLA</text>
      </g>"
    `)
  })

  it('is the roofs over it, the picked one marked', () => {
    const roof = { id: 'r', level: L, pts: [[0, 0], [6, 0], [6, 4], [0, 4]], type: 'hip', pitch: 22, overhang: 0.5, gables: [false, false, false, false], lowEdge: 0 }
    expect(markup(bare({ roofs: [roof, { ...roof, id: 'r2', type: 'flat' }] as unknown as Plan['roofs'] }), { type: 'roof', id: 'r' })).toMatchInlineSnapshot(`
      "<g class="roof selected">
      <path class="roof-outline" d="M211.0 620.5L489.7 592.5L469.7 393.5L191.1 421.5Z">
      </path>
      <path class="roof-lines" d="M489.7 592.5L380.2 503.0M469.7 393.5L380.2 503.0M211.0 620.5L300.6 511.0M191.1 421.5L300.6 511.0M300.6 511.0L380.2 503.0">
      </path>
      </g>
      <g class="roof">
      <path class="roof-outline" d="M211.0 620.5L489.7 592.5L469.7 393.5L191.1 421.5Z">
      </path>
      <path class="roof-lines" d="">
      </path>
      </g>"
    `)
  })
})

describe('what is just under the house as SVG', () => {
  const cursor = liveValue<SnapResult | null>(null)
  const snapAt = () => ({}) as SnapResult
  /** Drawn once as text, a store gives what it began with. */
  const picked = (type: 'land' | 'sketch', id: string) => {
    usePlan.setState({ selection: { type, id }, extra: [] })
    Object.assign(usePlan.getInitialState(), usePlan.getState())
  }

  it('is the garden’s beds and paths', () => {
    const [e, n] = [1000, 1000]
    const at = (x: number, y: number) => [e + x, n + y]
    const plan = bare({
      landscape: [
        { id: 'b', kind: 'bed', pts: [at(1, 1), at(4, 1), at(4, 3)], height: 0.3, edge: 'timber', sunk: false },
        { id: 'p', kind: 'path', pts: [at(1, 5), at(8, 5), at(8, 9)], width: 1.2, paving: 'concrete', fall: true },
        { id: 'q', kind: 'path', pts: [at(1, 7), at(3, 7)], width: 0.01, paving: 'gravel' },
      ],
    } as unknown as Partial<Plan>)
    picked('land', 'p')
    function Under() {
      return useLandscapeLayer({ plan, survey: { origin: [e, n], boundary: [[0, 0], [20, 0], [20, 20], [0, 20]] }, ground: () => 30, tool: 'select', S: screen.S, paper: screen.S, k: 40, snapAt, cursor, viewOnly: false, tag: () => null }).under
    }
    expect(lines(<Under />)).toMatchInlineSnapshot(`
      "<g class="land-layer">
      <path class="land-bed edge-timber" d="M65.8 574.7L185.2 562.8L177.2 483.2Z">
      </path>
      <g class="land-path paving-concrete steps selected">
      <path class="land-path-edge" d="M49.8 415.5L328.4 387.6L312.4 228.4" style="stroke-width:50">
      </path>
      <path class="land-path-fill" d="M49.8 415.5L328.4 387.6L312.4 228.4" style="stroke-width:48">
      </path>
      <path class="land-path-fall" d="M49.8 415.5L328.4 387.6L312.4 228.4">
      </path>
      </g>
      <g class="land-path paving-gravel ok">
      <path class="land-path-edge" d="M41.8 335.9L121.4 328.0" style="stroke-width:2.4">
      </path>
      <path class="land-path-fill" d="M41.8 335.9L121.4 328.0" style="stroke-width:1">
      </path>
      </g>
      </g>"
    `)
  })

  it('is the sketch’s lines', () => {
    const plan = bare({ sketch: [{ id: 'l', level: L, kind: 'line', pts: [[0, 0], [5, 2]] }, { id: 'c', level: L, kind: 'circle', pts: [[3, 3], [3.2, 3]], colour: 'red' }, { id: 'm', level: L, kind: 'measure', pts: [[0, 0], [1, 1]] }] } as unknown as Partial<Plan>)
    picked('sketch', 'l')
    function Under({ shown }: { shown: boolean }) {
      return useSketchLayer({ plan, level: L, tool: 'select', shown, S: screen.S, paper: screen.S, k: 40, snapAt, cursor, viewOnly: false, tag: () => null, dim: () => null }).under
    }
    expect(lines(<Under shown />)).toMatchInlineSnapshot(`
      "<g class="sketch-layer">
      <path class="sketch-line selected" d="M229.0 598.6L420.0 499.0" style="--sk:#2f6fdb;--sk-strong:#1c4ea6">
      </path>
      <path class="sketch-line" d="M344.3 466.4L342.0 461.5L337.0 459.2L331.7 460.7L328.6 465.2L329.2 470.7L333.1 474.5L338.5 474.9L343.0 471.7L344.3 466.4" style="--sk:#d93636;--sk-strong:#a71f1f">
      </path>
      </g>"
    `)
    expect(lines(<Under shown={false} />)).toBe('')
  })
})
