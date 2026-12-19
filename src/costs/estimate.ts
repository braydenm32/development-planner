// The estimate: each element's quantity from the design (src/plan/quantities.ts) times its
// rate, grouped as a builder prices a house, with a quote in place of the estimate wherever
// there is one, then the fees and the council and government fees (src/costs/govFees.ts). Under
// the groups, unfolded: the subtotal, the builder's margin (none when you build it yourself, who
// pays for the owner-builder permit instead), the contingency and the total, then the likely
// range and the cost per m² of floor.

import { floorTypeInfo, type FloorTypeId } from '../plan/floorTypes'
import { WET_ROOMS, type DesignQuantities } from '../plan/quantities'
import { BULKING, looseVolume, SLEEPER_MAX_RETAINED } from '../plan/builderDefaults'
import { offSite } from '../plan/topsoil'
import { contribution, DA_FEE_YEAR, daFee, LSL, longServiceLevy, NO_FEE_CONTEXT, type FeeContext } from './govFees'
import type { CostsData, Quote, Who } from './model'
import { BALUSTRADE_OVER } from '../plan/quantities'
import { tradeOf, type Component } from './buildup'
import { priceFor, priceInfo, type TradeId } from './prices'
import { assumedNote, tiledFloors } from './buildup/wetrooms'
import type { WetroomsTakeoff } from './takeoff/wetrooms'
import { CHOICE_GROUPS, CHOICES, choiceRate, finishFactor, finishGuide, finishLevel, GROUPS, HOUSE_GROUPS, MASONRY_CHOICE, RANGE, rateInfo, STAIR_FULL_FLIGHT, STAIR_LEAST_RISE, WORKS_GROUPS, type ChoiceGroup, type FinishLevel, type GroupId, type RateId, type Unit } from './rates'
import { andList } from '../shell/format'

/** What a line measures, to point out on the plan. */
export interface Target {
  /**
   * floor: the floor being shown; ground: the lowest floor; walls, openings, rooms, areas, roofs,
   * retaining, stairs, furniture (a tank, an alfresco): those items by id; cut and fill: where the ground is dug or filled.
   */
  kind: 'floor' | 'ground' | 'walls' | 'openings' | 'rooms' | 'areas' | 'roofs' | 'retaining' | 'stairs' | 'furniture' | 'cut' | 'fill'
  ids?: string[]
}

export interface CostLine {
  /** Stable across changes to the design, so a quote stays on its line. */
  id: string
  /** Its group; the margin and contingency are the summary under the groups. */
  group: GroupId | 'summary'
  label: string
  /** Where its quantity comes from, in a few words: "From Design › Ground", "3 windows". */
  from: string
  qty: number
  unit: Unit
  /** Decimals the quantity is shown with, as the panel it comes from shows it. */
  dp: number
  /** $ per unit, finish level applied; null for a share of other lines. */
  rate: number | null
  rateId: RateId | null
  /** Quantity times rate. */
  estimate: number
  quote: Quote | null
  /**
   * Its quote is its group's (a quote for the whole group, on the lines without one of their own):
   * the line's amount is its share of that quote, by its estimate.
   */
  byGroup?: boolean
  /** The quote where there is one, else the estimate. */
  amount: number
  /** The share of the amount that is materials (and fees). */
  share: number
  materials: number
  labour: number
  target: Target | null
  /** Where its quantity lives in the app, as area/tab. */
  at: string | null
  /** Nothing to count yet: what to draw. */
  missing: string | null
  /** A link beside its words, to what it counts in the app (area/tab): "Show them". */
  link?: { label: string; at: string } | null
  /** A share of other lines (margin, contingency): it can't be quoted. */
  computed: boolean
  /**
   * Built up from what it is made of (src/costs/buildup): its components, which add up to its
   * estimate. Its rate is then the estimate over the quantity, and its materials share theirs.
   */
  parts?: Component[]
  /** The trade that builds it up, where one does (its prices are in Costs › Rates under it). */
  trade?: TradeId
  /** A trade would build it up, but the project changed its flat rate: that rate is used instead. */
  ownRate?: boolean
}

export interface CostGroup {
  id: GroupId
  label: string
  lines: CostLine[]
  total: number
  quoted: number
  /** It has a quote for the whole group, on its lines that have none of their own. */
  whole: boolean
}

export interface Estimate {
  who: Who
  /** The finish level picked, which the guide and the fit-out rates go by. */
  finish: FinishLevel
  groups: CostGroup[]
  /** Every line: the groups' lines, then the summary's (margin and contingency). */
  lines: CostLine[]
  /** The building work: every group but the fees. */
  works: number
  /** What the groups come to, before the margin and contingency. */
  subtotal: number
  /** The builder's margin on the building work (0 when you build it yourself), and its share. */
  margin: { amount: number; share: number }
  /** The contingency on the subtotal and margin, and its share. */
  contingency: { amount: number; share: number }
  total: number
  low: number
  high: number
  floorArea: number
  /** Total per m² of floor; null before there is any floor. */
  perM2: number | null
  /**
   * The house itself per m² of floor, as the finish guides measure it: the slab to the services,
   * with a builder's margin on them, but not site works, outside works, fees or contingency.
   */
  housePerM2: number | null
  /**
   * The same total with the house itself priced from the finish guide instead (its low and high
   * per m² of floor), everything else as it is; null before there is any floor.
   */
  guide: { low: number; high: number } | null
  /**
   * Where the house itself sits against the guide for the finish picked: under it, in it or over
   * it. Null before there is a floor, and while the estimate is missing things: a house with no
   * windows reads cheap for the wrong reason.
   */
  against: 'under' | 'in' | 'over' | null
  /**
   * For an estimate under the guide: from its total up to the guide's low end, row by row, so the
   * two figures on the screen are one sum. The rows' amounts and the total add up to `to`.
   */
  bridge: Bridge | null
  /** The total split into materials (and fees) and labour. */
  materials: number
  labour: number
  /** Lines with a quote, and lines that can have one. */
  quoted: number
  quotable: number
  /**
   * The design has outside walls (a closed outline). Before them the lines are only allowances,
   * so no total is shown: an empty design used to read as a $47,740 house.
   */
  ready: boolean
  /** What a house is priced on that the design doesn't have yet, in words ("roof", "windows"). */
  missing: string[]
}

/** What stands between an estimate and the low end of the guide over it. */
export interface Bridge {
  rows: {
    /**
     * margin: the builder's margin the guide has in it, when you build it yourself;
     * house: what the lines don't count in the house itself;
     * contingency: the contingency on those, as on everything else.
     */
    id: 'margin' | 'house' | 'contingency'
    amount: number
  }[]
  /** The `house` row per m² of floor: the guide's low end less the house as the lines have it. */
  perM2: number
  /** The guide's low end: the total and every row, added up. */
  to: number
}

/** What the estimate prices on the site from Site › Existing features: the trees marked for removal. */
export interface SiteWorks {
  trees: { count: number; ids: string[] }
}

export const NO_SITE_WORKS: SiteWorks = { trees: { count: 0, ids: [] } }

/** The site works in a list of site features: the trees marked for removal (Site › Existing features, Plan: Remove). */
export function siteWorksOf(features: readonly { id: string; type: string; remove?: boolean }[]): SiteWorks {
  const ids = features.filter(f => f.type === 'tree' && f.remove).map(f => f.id)
  return ids.length ? { trees: { count: ids.length, ids } } : NO_SITE_WORKS
}

/** Whole dollars, as a line's words say them. */
const money0 = (n: number) => `$${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

/** Where a quote for a whole group is kept, among the quotes by line. */
export const groupQuoteId = (g: GroupId) => `group:${g}`

/** The group a quote is for, when it's a quote for a whole group. */
export const quotedGroup = (id: string): GroupId | null => (id.startsWith('group:') && GROUPS.some(g => g.id === id.slice(6)) ? (id.slice(6) as GroupId) : null)

/** A rate as the project has it: its own, or the starting rate. */
export const rateFor = (data: Pick<CostsData, 'rates'>, id: RateId): number => data.rates[id] ?? rateInfo(id).rate

const ROOF_TYPES = { hip: 'Hip', gable: 'Gable', skillion: 'Skillion', flat: 'Flat', dutch: 'Dutch gable' } as const

/**
 * The estimate for a design's quantities and the project's costs, for the council and pathway in
 * `fees`, with the trees in `site` marked for removal.
 */
export function estimate(q: DesignQuantities, data: CostsData, fees: FeeContext = NO_FEE_CONTEXT, site: SiteWorks = NO_SITE_WORKS): Estimate {
  const finish = finishFactor(data.choices.finish)
  const lines: CostLine[] = []
  const add = (
    id: string,
    rateId: RateId,
    qty: number,
    o: { label?: string; from: string; dp?: number; target?: Target | null; at?: string | null; missing?: string | null; link?: CostLine['link'] },
  ) => {
    const info = rateInfo(rateId)
    let rate = rateFor(data, rateId) * (info.finish ? finish : 1)
    let est = qty * rate
    let share: number = info.materials
    // Built up from what it is made of, where a trade does it and has something to count; a flat
    // rate the project changed itself wins.
    const trade = tradeOf(rateId)
    const takeoff = trade ? q.takeoff?.[trade.id] : null
    let built: Pick<CostLine, 'parts' | 'trade' | 'ownRate'> = {}
    if (trade && takeoff != null && qty > 0) {
      if (data.rates[rateId] !== undefined) built = { trade: trade.id, ownRate: true }
      else {
        const price = (pid: string) => priceFor(data, pid) * (priceInfo(pid)?.finish ? finish : 1)
        const parts = trade.build({ line: id, rate: rateId, qty, choices: data.choices, price }, takeoff)
        if (parts?.length) {
          est = parts.reduce((t, c) => t + c.amount, 0)
          rate = est / qty
          share = est > 0 ? parts.filter(c => c.kind === 'materials').reduce((t, c) => t + c.amount, 0) / est : info.materials
          built = { parts, trade: trade.id }
        }
      }
    }
    const quote = data.quotes[id] ?? null
    const amount = quote ? quote.amount : est
    lines.push({
      id,
      group: info.group,
      label: o.label ?? info.label,
      from: o.from,
      qty,
      unit: info.unit,
      dp: o.dp ?? 0,
      rate,
      rateId,
      estimate: est,
      quote,
      amount,
      share,
      materials: amount * share,
      labour: amount * (1 - share),
      target: o.target ?? null,
      at: o.at ?? null,
      missing: o.missing ?? null,
      ...(o.link ? { link: o.link } : {}),
      computed: false,
      ...built,
    })
  }
  // A quote for a whole group goes on its lines that have no quote of their own, each its share by its estimate.
  const groupQuote = (g: GroupId) => {
    const quote = data.quotes[groupQuoteId(g)]
    const covered = quote ? lines.filter(l => l.group === g && !l.quote) : []
    if (!quote || !covered.length) return
    const est = covered.reduce((t, l) => t + l.estimate, 0)
    for (const l of covered) {
      l.quote = quote
      l.byGroup = true
      l.amount = est > 0 ? (quote.amount * l.estimate) / est : quote.amount / covered.length
      l.materials = l.amount * l.share
      l.labour = l.amount - l.materials
    }
  }
  const choice = (g: ChoiceGroup) => CHOICES[g].options.find(o => o.id === data.choices[g]) ?? CHOICES[g].options[0]

  // Preliminaries
  add('prelims', 'prelims', q.floorArea, { from: 'Per m² of floor', dp: 2, target: { kind: 'floor' }, at: 'design/more/rooms' })

  // Site works
  add('site-setup', 'site-setup', 1, { from: 'Allowance' })
  const e = q.earth
  const noEarth = 'Nothing levelled yet: draw the house’s walls'
  add('cut', 'cut', e?.cut ?? 0, { label: 'Dig out (cut)', from: 'From Design › Ground', dp: 1, target: { kind: 'cut' }, at: 'design/ground/levelling', missing: e ? null : noEarth })
  // Paths, steps, beds and fence posts dig and fill earth of their own (src/landscape): lines of
  // their own, and in the earth that's taken away or brought in with the rest.
  const land = q.landscape ?? null
  const landCut = land?.cut ?? 0
  const landFill = land?.fill ?? 0
  const moved = !!e || landCut + landFill >= 0.05
  const net = (e?.net ?? 0) + landCut - landFill
  // Topsoil comes off the disturbed ground first (CE-14): stockpiled to spread back, or carted away.
  // Carted away, it takes the place of as much spare earth on the trucks, and what that leaves
  // short is brought in (../plan/topsoil.ts offSite).
  const soil = e?.topsoil ?? null
  const trucked = offSite(net, soil)
  // Fill comes from the site's own cut as far as that goes, placed and compacted at the fill rate;
  // only the rest is brought in, at the import rate, which already has placing and compacting in it.
  const imported = trucked.bringIn
  add('fill', 'fill', e ? Math.max(0, e.fill - imported) : 0, {
    label: 'Fill from the site, placed and compacted',
    from: imported > 0 ? 'Fill, less what’s brought in, from Design › Ground' : 'From Design › Ground',
    dp: 1,
    target: { kind: 'fill' },
    at: 'design/ground/levelling',
    missing: e ? null : noEarth,
  })
  if (landCut >= 0.05)
    add('land-cut', 'cut', landCut, { label: 'Dig out for paths, steps, garden beds and fence posts', from: 'The landscaping, from Design › Ground › Cut and fill', dp: 1, at: 'design/ground/levelling' })
  // What the house's fill doesn't take of what's brought in is the landscaping's.
  const landFromSite = Math.max(0, landFill - Math.max(0, imported - (e?.fill ?? 0)))
  if (landFromSite >= 0.05)
    add('land-fill', 'fill', landFromSite, { label: 'Fill under paths and steps, placed and compacted', from: 'The landscaping, from Design › Ground › Cut and fill', dp: 1, at: 'design/ground/levelling' })
  if (soil && soil.volume >= 0.05)
    add('topsoil', 'topsoil', soil.area, {
      label: `Strip ${Math.round(soil.depth * 1000)} mm of topsoil, ${soil.away ? 'to cart away' : 'kept on site to spread back'}`,
      from: `The ground the works disturb, ${soil.volume.toFixed(1)} m³ in the ground, from Design › Ground`,
      dp: 1,
      target: { kind: 'cut' },
      at: 'design/ground/levelling',
    })
  // Spare earth goes on the trucks loose: dug earth bulks up (BULKING), so it's priced at that volume.
  const { leftOver, away } = trucked
  if (moved && away >= 0.05)
    add('spoil', 'spoil', looseVolume(away), {
      label: 'Take away spare earth (loose)',
      from: `${[leftOver > 0 && `cut less fill${soil?.away ? ' and topsoil' : ''}, ${leftOver.toFixed(1)} m³`, soil?.away && `topsoil, ${soil.volume.toFixed(1)} m³`].filter(Boolean).join(', and ').replace(/^./, c => c.toUpperCase())} in the ground, bulked up by ${Math.round((BULKING - 1) * 100)}% once dug`,
      dp: 1,
      target: { kind: 'cut' },
      at: 'design/ground/levelling',
    })
  if (imported > 0)
    add('import', 'import', imported, {
      label: 'Bring in fill, placed and compacted',
      from: soil?.away ? `Fill and the ${soil.volume.toFixed(1)} m³ of topsoil carted away, less cut, from Design › Ground` : 'Fill less cut, from Design › Ground',
      dp: 1,
      target: { kind: 'fill' },
      at: 'design/ground/levelling',
    })
  for (const kind of ['sleeper', 'block'] as const) {
    const r = q.retaining[kind]
    if (!r.count) continue
    add(`retaining-${kind}`, `retaining-${kind}`, r.area, {
      from: `${plural(r.count, 'wall')}, ${r.length.toFixed(1)} m long, holding back up to ${r.maxHeight.toFixed(2)} m${r.copies ? `; ${r.copies === 1 ? 'one looks' : `${r.copies} look`} drawn twice and counted twice: Remove the copy on its card in Design › Ground › Retaining walls` : ''}`,
      dp: 1,
      target: { kind: 'retaining', ids: r.ids },
      at: 'design/ground/retaining',
    })
  }
  // Walls nobody has drawn yet but the cut and fill need: its vertical edges. Those holding back
  // no more than SLEEPER_MAX_RETAINED, away from the house, are priced as sleeper walls; the rest
  // (and the steps between the house's own pads) as block walls.
  const im = q.impliedRetaining
  if (im?.count) {
    const sleeper = Math.min(im.face, im.sleeperFace ?? 0)
    // Said on the line, with a link to them: they're priced, but nobody has drawn them.
    const from = `Includes ${plural(im.count, 'wall')} the pad edges need that ${im.count === 1 ? 'isn’t' : 'aren’t'} drawn yet, ${im.length.toFixed(1)} m long, holding back up to ${im.maxHeight.toFixed(2)} m`
    const link = { label: im.count === 1 ? 'Show it' : 'Show them', at: 'design/ground/retaining' }
    if (sleeper >= 0.05)
      add('retaining-implied-sleeper', 'retaining-sleeper', sleeper, {
        label: `Retaining walls the cut and fill imply (not drawn), sleepers up to ${SLEEPER_MAX_RETAINED.toFixed(1)} m`,
        from,
        dp: 1,
        target: { kind: 'cut' },
        at: 'design/ground/levelling',
        link,
      })
    if (im.face - sleeper >= 0.05 || sleeper < 0.05)
      add('retaining-implied', 'retaining-block', sleeper >= 0.05 ? im.face - sleeper : im.face, {
        label: sleeper >= 0.05 ? 'Retaining walls the cut and fill imply (not drawn), block' : 'Retaining walls the cut and fill imply (not drawn)',
        from,
        dp: 1,
        target: { kind: 'cut' },
        at: 'design/ground/levelling',
        link,
      })
  }

  // Trees marked for removal in Site › Existing features.
  if (site.trees.count)
    add('tree-removal', 'tree-removal', site.trees.count, {
      label: site.trees.count === 1 ? 'Tree removed' : 'Trees removed',
      from: `${plural(site.trees.count, 'tree')} marked for removal in Site › Existing features`,
      at: 'site/features',
    })

  // Slab and floor
  if (q.ground)
    for (const p of q.ground.parts) {
      const id = `floor-${p.type}` as `floor-${FloorTypeId}`
      add(id, id, p.area, {
        label: floorTypeInfo(p.type).label,
        from: q.ground.parts.length > 1 ? `Part of the ${q.ground.name.toLowerCase()}, from Design › Levels` : `${q.ground.name}, from Design › Levels`,
        dp: 2,
        target: { kind: 'ground' },
        at: 'design/floors',
      })
    }
  else add('floor-slab', 'floor-slab', 0, { label: 'Slab on ground', from: 'From Design › Levels', dp: 2, at: 'design/floors', missing: 'No floor enclosed by walls yet' })
  if (q.upper.area > 0) add('floor-upper', 'floor-upper', q.upper.area, { from: andList(q.upper.names), dp: 2, target: { kind: 'floor' }, at: 'design/floors' })
  // Where an upper floor has no floor under it and stands on piers of its own.
  if (q.upper.piers?.count)
    add('piers-upper', 'piers-upper', q.upper.piers.count, { from: `Under the open part of the ${andList(q.upper.piers.names.map(n => n.toLowerCase()))}, from Design › Levels`, at: 'design/floors' })
  // A split level's slab poured on the ground under an upper level: once, as slab on ground.
  if (q.slabUnder.area > 0)
    add('floor-slab-under', 'floor-slab', q.slabUnder.area, {
      label: `Slab on ground under the ${andList(q.slabUnder.names.map(n => n.toLowerCase()))}`,
      from: andList(q.slabUnder.areas),
      dp: 2,
      target: { kind: 'areas', ids: q.slabUnder.ids },
      at: 'design/floors',
    })
  // The step between split levels built on the ground: the wall there holds one floor up.
  const sw = q.stepWalls
  if (sw?.count)
    add('step-wall', 'step-wall', sw.face, {
      from: `Between the ${sw.pairs.join('; between the ')}`,
      dp: 1,
      target: { kind: 'walls', ids: sw.ids },
      at: 'design/floors',
    })

  // Frame
  const frame = choice('frame')
  add('frame', choiceRate('frame', frame.id), q.floorArea, { label: `Wall frames and roof trusses, ${frame.label.toLowerCase()}`, from: 'Per m² of floor', dp: 2, target: { kind: 'floor' }, at: 'design/more/rooms' })
  // Stairs by the height they climb, each at least STAIR_LEAST_RISE.
  if (q.stairs.count) {
    const rises = q.stairs.rises ?? Array.from({ length: q.stairs.count }, () => STAIR_FULL_FLIGHT)
    const climb = rises.reduce((t, r) => t + r, 0)
    const counted = rises.reduce((t, r) => t + Math.max(STAIR_LEAST_RISE, r), 0)
    const least = rises.filter(r => r < STAIR_LEAST_RISE).length
    const n = rises.length
    const floor = `${STAIR_LEAST_RISE.toFixed(2)} m`
    add('stairs', 'stairs-rise', counted, {
      label: n === 1 ? 'Stair' : 'Stairs',
      from: `${plural(n, 'stair')}, climbing ${climb.toFixed(2)} m${least ? `; ${n === 1 ? 'counted' : `${least === 1 ? 'one' : least} under ${floor} counted`} as ${floor}${least > 1 ? ' each' : ''}, the least a stair is priced at` : ''}`,
      dp: 2,
      target: { kind: 'stairs', ids: q.stairs.ids },
      at: 'design/plan',
    })
  }

  // Roof
  const roof = choice('roof')
  const r0 = q.roofs.first
  add('roof', choiceRate('roof', roof.id), q.roofs.area, {
    label: `Roofing, ${roof.label}, with sarking and gutters`,
    from: q.roofs.count > 1 ? `${q.roofs.count} roofs, sloping area` : r0 ? `${ROOF_TYPES[r0.type]} ${r0.pitch}°, eaves ${Math.round(r0.overhang * 1000)} mm` : 'From Design › Roofs',
    dp: 1,
    target: { kind: 'roofs', ids: q.roofs.ids },
    at: 'design/roofs',
    missing: q.roofs.count ? null : 'No roof drawn yet',
  })

  // Walls and cladding: walls drawn as masonry are double brick whatever Materials picks for the
  // rest, on a line of their own that says so.
  const walls = choice('walls')
  const mas = q.walls.masonry?.count && walls.id !== MASONRY_CHOICE ? q.walls.masonry : null
  // Walls standing on retaining walls are block with the wall under them, on a line of their own.
  const blk = q.walls.block?.count ? q.walls.block : null
  const apart = [...(mas?.ids ?? []), ...(blk?.ids ?? [])]
  const clad = Math.max(0, q.walls.net - (mas?.net ?? 0) - (blk?.net ?? 0))
  if ((!mas && !blk) || clad >= 0.05)
    add('cladding', choiceRate('walls', walls.id), clad, {
      label: `External walls, ${walls.label.toLowerCase()}`,
      from: mas || blk ? 'The other outside walls, less windows and doors' : 'Outside walls, less windows and doors',
      dp: 1,
      target: { kind: 'walls', ids: apart.length ? q.walls.ids.filter(id => !apart.includes(id)) : q.walls.ids },
      at: 'design/plan',
      missing: q.walls.net > 0 ? null : 'No outside walls yet',
    })
  if (mas)
    add('cladding-masonry', choiceRate('walls', MASONRY_CHOICE), mas.net, {
      label: `External walls, ${CHOICES.walls.options.find(o => o.id === MASONRY_CHOICE)!.label.toLowerCase()}`,
      from: `${plural(mas.count, 'wall')} priced as masonry, as drawn, less windows and doors`,
      dp: 1,
      target: { kind: 'walls', ids: mas.ids },
      at: 'design/plan',
    })
  if (blk && blk.net >= 0.05)
    add('cladding-block', 'retaining-block', blk.net, {
      label: 'House walls on retaining walls, reinforced concrete block',
      from: `${plural(blk.count, 'wall')} standing on retaining walls: one blockwork wall with the wall below, above the floor, less windows and doors`,
      dp: 1,
      target: { kind: 'walls', ids: blk.ids },
      at: 'design/plan',
    })

  // Windows and doors
  const win = choice('windows')
  add('windows', choiceRate('windows', win.id), q.windows.area, {
    label: `Windows, ${win.label.toLowerCase()}`,
    from: plural(q.windows.count, 'window'),
    dp: 2,
    target: { kind: 'openings', ids: q.windows.ids },
    at: 'design/plan',
    missing: q.windows.count ? null : 'No windows drawn yet',
  })
  add('door-external', 'door-external', q.externalDoors.count, {
    label: 'External doors',
    from: `${plural(q.externalDoors.count, 'door')} in outside walls`,
    target: { kind: 'openings', ids: q.externalDoors.ids },
    at: 'design/plan',
    missing: q.externalDoors.count ? null : 'No outside doors drawn yet',
  })
  if (q.garageDoors.count)
    add('door-garage', 'door-garage', q.garageDoors.count, {
      label: q.garageDoors.count === 1 ? 'Garage door' : 'Garage doors',
      from: q.garageDoors.sizes.map(([w, h]) => `${w.toFixed(1)} × ${h.toFixed(1)} m`).join(', '),
      target: { kind: 'openings', ids: q.garageDoors.ids },
      at: 'design/plan',
    })
  const stack = q.stackers
  if (stack?.count)
    add('door-stacker', 'door-stacker', stack.area, {
      label: stack.count === 1 ? 'Glass sliding door' : 'Glass sliding doors',
      from: `${plural(stack.count, 'stacker, slider or bifold')} in outside walls`,
      dp: 2,
      target: { kind: 'openings', ids: stack.ids },
      at: 'design/plan',
    })
  add('door-internal', 'door-internal', q.internalDoors.count, {
    label: 'Internal doors',
    from: plural(q.internalDoors.count, 'door'),
    target: { kind: 'openings', ids: q.internalDoors.ids },
    at: 'design/plan',
    missing: q.internalDoors.count ? null : 'No internal doors drawn yet',
  })

  // Fit-out
  add('linings', 'linings', q.floorArea, { from: 'Per m² of floor', dp: 2, target: { kind: 'floor' }, at: 'design/more/rooms' })
  add('fix-out', 'fix-out', q.floorArea, { label: 'Fix-out: skirting, architraves, wardrobes', from: 'Per m² of floor', dp: 2, target: { kind: 'floor' }, at: 'design/more/rooms' })
  // Spaces with no room in them yet have a floor to finish too.
  const spare = q.unroomed?.count ? q.unroomed : null
  const spaces = spare ? `${plural(spare.count, 'space')} with no room yet` : ''
  // The bathrooms, toilets and laundries built up from their fit-out have their floors tiled there.
  const wetTakeoff = q.takeoff?.wetrooms as WetroomsTakeoff | null | undefined
  const tiled = tiledFloors(wetTakeoff, data)
  const tiledWords = tiled.count ? ` and the ${tiled.count === 1 ? 'wet room' : `${tiled.count} wet rooms`} tiled on ${tiled.count === 1 ? 'its' : 'their'} own line` : ''
  add('floor-finishes', 'floor-finishes', (tiled.count ? Math.max(0, q.finishes.area - tiled.area) : q.finishes.area) + (spare?.area ?? 0), {
    label: 'Floor finishes',
    from: q.finishes.count ? `Rooms, except a garage${tiledWords}${spare ? `, and ${spaces}` : ''}` : spare ? cap(spaces) : 'From Room sizes & floor area',
    dp: 2,
    target: { kind: 'rooms', ids: tiled.count ? q.finishes.ids.filter(id => !tiled.ids.includes(id)) : q.finishes.ids },
    at: 'design/more/rooms',
    missing: q.finishes.count || spare ? null : 'No rooms yet',
  })
  const wetIds: string[] = []
  let wetCount = 0
  for (const w of WET_ROOMS) {
    const c = q.wet[w.id]
    if (!c.count) continue
    wetIds.push(...c.ids)
    wetCount += c.count
    const assumed = data.rates[w.id] === undefined ? assumedNote(wetTakeoff, w.id) : ''
    add(w.id, w.id, c.count, {
      label: cap(c.count === 1 ? w.label : w.plural),
      from: `${c.count === 1 ? `${c.names[0]}, ${c.area.toFixed(2)} m²` : andList(c.names)}${assumed ? `; ${assumed}` : ''}`,
      target: { kind: 'rooms', ids: c.ids },
      at: 'design/more/rooms',
    })
  }

  // Services
  add('electrical', 'electrical', q.floorArea, { label: 'Electrical, lights and power', from: 'Per m² of floor', dp: 2, target: { kind: 'floor' }, at: 'design/more/rooms' })
  add('drainage', 'drainage', 1, { from: 'Allowance: sewer, stormwater and water' })
  if (q.windows.count) add('window-coverings', 'window-coverings', 1, { label: 'Window coverings', from: 'Allowance: blinds and curtains' })
  if (wetCount) add('plumbing', 'plumbing', wetCount, { from: plural(wetCount, 'wet room'), target: { kind: 'rooms', ids: wetIds }, at: 'design/more/rooms' })
  // The library's fixtures, where one is drawn (Design › Interior › Furniture). Kitchens, bathrooms
  // and laundries are priced by the room above, so the benches, vanities and baths in them aren't.
  const lib = q.library
  const pieces = (ids: string[]): Target => ({ kind: 'furniture', ids })
  const FURNITURE_AT = 'design/interior/furniture'
  if (lib?.tanks.count)
    add('rain-tank', 'rain-tank', lib.tanks.count, { label: lib.tanks.count === 1 ? 'Rainwater tank' : 'Rainwater tanks', from: `${plural(lib.tanks.count, 'tank')}, ${lib.tanks.litres.toLocaleString()} L`, target: pieces(lib.tanks.ids), at: FURNITURE_AT })
  if (lib?.heatPumps.count) add('hot-water-heat-pump', 'hot-water-heat-pump', lib.heatPumps.count, { from: plural(lib.heatPumps.count, 'heat pump'), target: pieces(lib.heatPumps.ids), at: FURNITURE_AT })
  // Heating and cooling: the drawn split systems where there are any, else an allowance.
  if (!lib?.airCon.count && q.floorArea > 0) add('heating-cooling', 'heating-cooling', 1, { from: 'Allowance: no air conditioners drawn' })
  if (lib?.airCon.count)
    add('air-con', 'air-con', lib.airCon.count, { label: lib.airCon.count === 1 ? 'Split-system air conditioner' : 'Split-system air conditioners', from: plural(lib.airCon.count, 'outdoor unit'), target: pieces(lib.airCon.ids), at: FURNITURE_AT })

  // Outside
  const outdoor = [
    ['driveway', 'driveway', 'Driveway, concrete', 'design/driveway'],
    ['slab', 'outdoor-slab', 'Outdoor slabs', 'design/more/rooms'],
    ['deck', 'deck', 'Decks', 'design/more/rooms'],
    ['garden', 'garden', 'Garden and lawn', 'design/more/rooms'],
  ] as const
  for (const [kind, id, label, at] of outdoor) {
    const c = q.outdoor[kind]
    if (!c.count) continue
    add(id, id, c.area, { label: c.count === 1 && kind !== 'garden' ? label.replace(/s$/, '') : label, from: kind === 'driveway' ? 'From Design › Driveway' : andList(c.names), dp: 2, target: { kind: 'areas', ids: c.ids }, at })
  }

  // Balustrades along the decks' high edges.
  const bal = q.balustrades
  if (bal?.count)
    add('balustrade', 'balustrade', bal.length, {
      label: bal.count === 1 ? 'Balustrade on the deck' : 'Balustrades on the decks',
      from: `${andList(bal.names)}: the edges over ${BALUSTRADE_OVER} m above the ground, not against the house`,
      dp: 1,
      target: { kind: 'areas', ids: bal.ids },
      at: 'design/more/rooms',
    })

  // Landscaping: paths by paving, steps by what they're built of, beds' edges and soil, fences by type.
  if (land) {
    const at = 'design/plan'
    for (const [kind, c] of Object.entries(land.paths)) if (c.count) add(`path-${kind}`, `path-${kind}` as RateId, c.area, { from: c.count === 1 ? '1 path' : `${c.count} paths`, dp: 2, at })
    for (const [kind, c] of Object.entries(land.steps))
      if (c.count) add(`steps-${kind}`, `steps-${kind}` as RateId, c.metres, { from: `${plural(c.risers, 'step')} in ${plural(c.count, 'flight')}, each step’s width added up`, dp: 1, at })
    for (const [kind, c] of Object.entries(land.beds)) if (c.count) add(`bed-${kind}`, `bed-${kind}` as RateId, c.face, { from: plural(c.count, 'garden bed'), dp: 1, at })
    if (land.soil >= 0.05) add('garden-soil', 'garden-soil', land.soil, { from: 'Raised garden beds, filled to their edges', dp: 1, at })
    for (const [kind, c] of Object.entries(land.fences)) if (c.count) add(`fence-${kind}`, `fence-${kind}` as RateId, c.length, { from: plural(c.count, 'fence'), dp: 1, at })
  }
  if (lib?.alfresco.count) {
    add('alfresco', 'alfresco', lib.alfresco.area, { label: lib.alfresco.count === 1 ? 'Alfresco roof' : 'Alfresco roofs', from: plural(lib.alfresco.count, 'alfresco'), dp: 2, target: pieces(lib.alfresco.ids), at: FURNITURE_AT })
    if (lib.alfresco.lined.count) add('alfresco-ceiling', 'alfresco-ceiling', lib.alfresco.lined.area, { from: 'Under the alfresco roof', dp: 2, target: pieces(lib.alfresco.lined.ids), at: FURNITURE_AT })
  }
  if (lib?.pergola.count) {
    add('pergola', 'pergola', lib.pergola.area, { label: lib.pergola.count === 1 ? 'Pergola' : 'Pergolas', from: plural(lib.pergola.count, 'pergola'), dp: 2, target: pieces(lib.pergola.ids), at: FURNITURE_AT })
    if (lib.pergola.clear.count) add('pergola-cover', 'pergola-cover', lib.pergola.clear.area, { from: 'On the pergola', dp: 2, target: pieces(lib.pergola.clear.ids), at: FURNITURE_AT })
  }

  for (const g of WORKS_GROUPS) groupQuote(g)

  // Fees and allowances
  const works = lines.filter(l => WORKS_GROUPS.includes(l.group as GroupId)).reduce((t, l) => t + l.amount, 0)
  add('fees', 'fees', 1, { from: 'Allowance' })
  add('design', 'design', 1, { from: 'Allowance: a building designer or draftsperson' })
  if (data.who === 'owner') add('permit', 'permit', 1, { from: 'NSW permit and the approved course', at: null })
  groupQuote('fees')

  // Council and government fees, on what the building work would cost: with the builder's margin
  // when a builder builds it, as a contract price would have it.
  const marginAmount = data.who === 'builder' ? works * data.margin : 0
  const feeBasis = works + marginAmount
  const basis = money0(feeBasis)
  const gov = (id: string, label: string, est: number, from: string, at: string | null = null) => {
    const quote = data.quotes[id] ?? null
    const amount = quote ? quote.amount : est
    lines.push({ id, group: 'gov', label, from, qty: 1, unit: 'item', dp: 0, rate: null, rateId: null, estimate: est, quote, amount, share: 1, materials: amount, labour: 0, target: null, at, missing: null, computed: false })
  }
  gov(
    'da-fee',
    'Development application fee',
    fees.da ? daFee(feeBasis) : 0,
    fees.da ? `NSW scale ${DA_FEE_YEAR}, on ${basis} of work` : 'None for complying development (CDC): the certifier’s fee is in Fees',
    'review/checks',
  )
  gov('lsl', 'Long service levy', longServiceLevy(feeBasis), feeBasis >= LSL.from ? `0.25% of ${basis} of work` : `None for work under ${money0(LSL.from)}`)
  const c = contribution(fees.council?.id ?? null, feeBasis)
  gov(
    'contribution',
    'Council development contribution',
    c?.amount ?? 0,
    c
      ? `${c.plan.plan}: ${Number((c.rate * 100).toFixed(2))}% of ${basis}${c.plan.except ? `, ${c.plan.except}` : ''}`
      : fees.council
        ? `No figure for ${fees.council.name} here yet: ask the council and add it`
        : 'Switch on your council in Review › Checks, or ask the council and add it',
    'review/checks',
  )

  // The summary under the groups: margin and contingency, each a share of what's above it.
  const summary = (id: string, label: string, from: string, amount: number, materials: number): CostLine => ({
    id,
    group: 'summary',
    label,
    from,
    qty: 1,
    unit: 'item',
    dp: 0,
    rate: null,
    rateId: null,
    estimate: amount,
    quote: null,
    amount,
    share: amount ? materials / amount : 0,
    materials,
    labour: amount - materials,
    target: null,
    at: null,
    missing: null,
    computed: true,
  })
  const pct = (x: number) => `${Number((x * 100).toFixed(1))}%`
  const subtotal = lines.reduce((t, l) => t + l.amount, 0)
  // A builder's margin is the builder's own, neither materials nor a trade's labour: shown with the materials and fees.
  if (data.who === 'builder') lines.push(summary('margin', 'Builder’s margin and overheads', `${pct(data.margin)} of the building work`, marginAmount, marginAmount))
  const before = subtotal + marginAmount
  const beforeMaterials = lines.reduce((t, l) => t + l.materials, 0)
  const cont = before * data.contingency
  lines.push(summary('contingency', 'Contingency', `${pct(data.contingency)} of the above`, cont, before ? cont * (beforeMaterials / before) : 0))

  const total = before + cont
  const materials = lines.reduce((t, l) => t + l.materials, 0)
  const groups = GROUPS.map(g => {
    const ls = lines.filter(l => l.group === g.id)
    return { id: g.id, label: g.label, lines: ls, total: ls.reduce((t, l) => t + l.amount, 0), quoted: ls.filter(l => l.quote).length, whole: ls.some(l => l.byGroup) }
  }).filter(g => g.lines.length > 0)
  const open = lines.filter(l => !l.computed)
  // What's priced at nothing because it isn't drawn: the total leaves it out, so it says so.
  const missing = [
    q.walls.perimeter > 0 ? null : 'outside walls',
    q.roofs.count ? null : 'roof',
    q.windows.count ? null : 'windows',
    q.externalDoors.count ? null : 'outside doors',
    q.finishes.count || wetCount ? null : 'rooms',
    // A house with rooms but no bathroom or kitchen among them (by type, or by name) has neither
    // priced: said, as a missing roof is. A garage or shed on its own needs neither.
    q.finishes.count && !q.wet.bathroom.count ? 'bathroom' : null,
    q.finishes.count && !q.wet.kitchen.count ? 'kitchen' : null,
  ].filter((m): m is string => m !== null)
  const houseLines = open.filter(l => HOUSE_GROUPS.includes(l.group as GroupId)).reduce((t, l) => t + l.amount, 0)
  const house = houseLines * (data.who === 'builder' ? 1 + data.margin : 1)
  // The guide's figure for the house has a builder's margin in it already; the contingency goes on top, as on the rest.
  const band = finishGuide(data.choices.finish)
  const rest = total - house * (1 + data.contingency)
  const guide = q.floorArea > 0 ? { low: rest + band.low * q.floorArea * (1 + data.contingency), high: rest + band.high * q.floorArea * (1 + data.contingency) } : null
  const ready = q.walls.perimeter > 0
  const housePerM2 = q.floorArea > 0 ? house / q.floorArea : null
  const against = housePerM2 === null || !ready || missing.length > 0 ? null : housePerM2 < band.low ? 'under' : housePerM2 > band.high ? 'over' : 'in'
  let bridge: Bridge | null = null
  if (against === 'under' && guide) {
    // The guide's house has a builder's margin in it. Building it yourself, that margin is the
    // first thing between the two; the rest is what the lines don't count.
    const short = band.low * q.floorArea - houseLines
    const margin = data.who === 'owner' ? Math.min(short, houseLines * data.margin) : 0
    const gap = band.low * q.floorArea - house - margin
    const rows: Bridge['rows'] = []
    if (margin > 0) rows.push({ id: 'margin', amount: margin })
    if (gap > 0) rows.push({ id: 'house', amount: gap })
    rows.push({ id: 'contingency', amount: (margin + gap) * data.contingency })
    bridge = { rows, perM2: gap / q.floorArea, to: guide.low }
  }
  return {
    who: data.who,
    finish: finishLevel(data.choices.finish),
    groups,
    lines,
    works,
    subtotal,
    margin: { amount: marginAmount, share: data.who === 'builder' ? data.margin : 0 },
    contingency: { amount: cont, share: data.contingency },
    total,
    low: total * (1 - RANGE),
    high: total * (1 + RANGE),
    floorArea: q.floorArea,
    perM2: q.floorArea > 0 ? total / q.floorArea : null,
    housePerM2,
    guide,
    against,
    bridge,
    materials,
    labour: total - materials,
    quoted: open.filter(l => l.quote).length,
    quotable: open.length,
    ready,
    missing,
  }
}

/** What a material option does against the one picked. */
export interface ChoiceDelta {
  /** What it adds to the total (negative saves). */
  total: number
  /**
   * The building work's lines (by id) whose estimate it changes, quoted or not: Double brick moves
   * the frame and the linings as well as the outside walls. The fees that follow the total aren't counted.
   */
  lines: string[]
}

/** The building work's estimate by line: what an option is compared on. */
const workEstimates = (e: Estimate) => new Map(e.lines.filter(l => WORKS_GROUPS.includes(l.group as GroupId)).map(l => [l.id, l.estimate]))

/** For each material choice, what each other option adds to the total (negative saves) and the lines it changes. */
export function choiceDeltas(q: DesignQuantities, data: CostsData, fees: FeeContext = NO_FEE_CONTEXT, site: SiteWorks = NO_SITE_WORKS): Record<ChoiceGroup, Record<string, ChoiceDelta>> {
  const now = estimate(q, data, fees, site)
  const was = workEstimates(now)
  const out = {} as Record<ChoiceGroup, Record<string, ChoiceDelta>>
  for (const g of CHOICE_GROUPS) {
    out[g] = {}
    for (const o of CHOICES[g].options) {
      if (o.id === data.choices[g]) {
        out[g][o.id] = { total: 0, lines: [] }
        continue
      }
      const e = estimate(q, { ...data, choices: { ...data.choices, [g]: o.id } }, fees, site)
      const then = workEstimates(e)
      // A line can come or go with the option (walls drawn as masonry get their own line unless the whole house is double brick).
      const ids = new Set([...was.keys(), ...then.keys()])
      out[g][o.id] = { total: e.total - now.total, lines: [...ids].filter(id => Math.abs((then.get(id) ?? 0) - (was.get(id) ?? 0)) >= 0.5) }
    }
  }
  return out
}

/** The lines a choice prices, by id: the note under it says what they come to. */
export const CHOICE_LINES: Record<ChoiceGroup, string[]> = {
  frame: ['frame'],
  walls: ['cladding', 'cladding-masonry'],
  roof: ['roof'],
  windows: ['windows'],
  finish: ['windows', 'door-external', 'door-internal', 'linings', 'fix-out', 'floor-finishes', 'kitchen', 'bathroom', 'laundry', 'toilet', 'electrical', 'window-coverings'],
}
