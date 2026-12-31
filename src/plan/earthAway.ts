// The app's cut and fill, worked out on a background worker so a change to the plan doesn't hold
// the page up while the ground is reworked. The page asks for the earthworks of each plan as it
// settles (src/plan/settled.ts); until they arrive the earthworks on show stay, and the numbers
// stay with the plan those belong to (useHeld), so nothing is worked out from a plan and
// earthworks that don't match. The first earthworks for a block are worked out on the page, so
// there is never a moment with none, as are all of them where workers aren't available. The
// answers are the same: the worker runs the page's own earthFrom on the same ground.
//
// The trials and previews that work the ground out for a plan that isn't the open one go to the
// same worker (workAside, ./earthAside.ts), and come back as the page would have worked them out.

import { create } from 'zustand'
import { seedMeasure } from '../checks/kept'
import { checkTreesOf } from '../checks/siteTrees'
import { rememberBalance } from '../lib/earthworks'
import type { Survey } from '../lib/survey'
import { Heightfield, type Terrain } from '../lib/terrain'
import type { EarthAnswer, EarthJob, NumbersAsk } from './earth.worker'
import type { AsideAnswer, AsideAsk, AsideKind } from './earthAside'
import { seedFinishedContours } from './finishedContours'
import { plantSeeds } from './earthSeeds'
import { suggesterNow } from '../flow/store'
import { whenStill } from '../pointer/still'
import { projectsNow } from '../projects/session'
import { localFeatures, setSiteGround, useSiteStore } from '../site/store'
import { keptSunFacts, winterDay } from '../sun/facts'
import { locationOf } from '../sun/location'
import { mapNorthNow, northKey } from '../sun/mapNorth'
import type { Plan } from './model'
import { calcModeNow } from '../speed/mode'
import { span } from '../speed/readout'
import { useHeld, useRested } from './settled'
import { usePlan } from './store'
import { earthFrom, earthInputs, type Earth, type EarthInputs } from './useEarthworks'

/** A worker that hasn't answered in this long (ms) is given up on, and the page works it out itself. */
const GIVE_UP_MS = 6000

interface Site {
  survey: Survey
  terrain: Terrain
}

const useShown = create<{ earth: Earth | null; terrain: Terrain | null }>(() => ({ earth: null, terrain: null }))

let site: Site | null = null
/** What the earthworks on show were worked out from, and the plan they are paired with. */
let shownKey = ''
let shownPlan: Plan | null = null
/** The job the worker is on that still counts, for the newest plan; `answer` shows it, once it has arrived. */
let job: { id: number; key: string; plan: Plan; numbers: NumbersAsk; answer?: () => void } | null = null
let ids = 0
let worker: Worker | null = null
let failed = false
let sited: Site | null = null
let giveUp: ReturnType<typeof setTimeout> | undefined
/** Calls off earthworks that have arrived and are waiting for the pointer to rest before they show. */
let callOff: (() => void) | undefined

function drop() {
  callOff?.()
  callOff = undefined
  job = null
  if (giveUp !== undefined) clearTimeout(giveUp)
  giveUp = undefined
}

/** The ground once it is cut or filled; null while the earthworks move nothing. */
export const finishedGround = (earth: Earth | null): Heightfield | null => (earth && earth.result.cut + earth.result.fill > 0.01 ? earth.result.grid : null)

function show(plan: Plan | null, key: string, earth: Earth | null) {
  drop()
  shownKey = key
  shownPlan = plan
  const now = useShown.getState()
  if (now.earth !== earth || now.terrain !== (site?.terrain ?? null)) {
    useShown.setState({ earth, terrain: site?.terrain ?? null })
    // The site features' ground with it, so the page is drawn once for both.
    if (site) setSiteGround(site.terrain.grid, finishedGround(earth))
  }
  if (useHeld.getState().plan) useHeld.setState({ plan: null })
}

/** On the page, as it always was. A plan the earthworks can't be worked out for shows none. */
function here(plan: Plan, key: string) {
  let earth: Earth | null = null
  try {
    earth = span('Earthworks worked out on the page', () => earthFrom(site!.terrain.grid, site!.survey.boundary, JSON.parse(key) as EarthInputs))
  } catch (e) {
    console.error(e)
  }
  show(plan, key, earth)
}

function lose() {
  failed = true
  worker?.terminate()
  worker = null
  sited = null
  drop()
  // On the page from here on, the trials and previews waiting too.
  const waiting = [...asides.values()]
  asides.clear()
  for (const done of waiting) done(null)
  sync()
}

function theWorker(): Worker | null {
  if (failed || typeof Worker === 'undefined') return null
  if (worker) return worker
  try {
    worker = new Worker(new URL('./earth.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<EarthAnswer>) => arrived(e.data)
    worker.onerror = e => {
      e.preventDefault?.()
      lose()
    }
    worker.onmessageerror = lose
  } catch {
    failed = true
    worker = null
  }
  return worker
}

/** What the measures and the sun are worked out from besides the plan and its earthworks, as the page has them now. */
function numbersFor(plan: Plan): NumbersAsk {
  return {
    plan,
    trees: checkTreesOf(localFeatures(undefined, true), useSiteStore.getState().boundary),
    dem: !!projectsNow().opened?.survey?.dem,
    north: mapNorthNow(),
    date: winterDay(),
    suggester: suggesterNow(),
  }
}

function arrived(a: EarthAnswer) {
  if ('aside' in a) {
    const done = asides.get(a.aside)
    if (!done) return
    asides.delete(a.aside)
    // One the worker couldn't work out, the page does.
    return done('error' in a ? null : a.answer)
  }
  if (!job || a.id !== job.id || !site) return
  if ('error' in a) return lose()
  const natural = site.terrain.grid
  let earth = useShown.getState().earth
  if (a.earth) {
    const g = a.earth.result.grid
    const grid = new Heightfield(g.x0, g.y0, g.cell, g.nx, g.ny, g.z)
    grid.natural = natural
    earth = { ...a.earth, prep: { ...a.earth.prep, natural }, result: { ...a.earth.result, grid } }
    rememberBalance(earth.prep, a.shift)
    // The plan's finished contours come with them, kept against this ground.
    if (a.contours) seedFinishedContours(site.survey, natural, grid, earth.strips, a.contours)
  } else if (shownKey !== job.key) {
    // It was told the earthworks on show were this plan's, and they no longer are: asked again.
    job = null
    return sync()
  }
  if (!earth) return lose()
  const { key, plan, numbers } = job
  const { survey, terrain } = site
  const shown = earth
  if (giveUp !== undefined) clearTimeout(giveUp)
  giveUp = undefined
  job.answer = () => {
    // The worker's measures and sun are the page's own answers for this plan and these earthworks: the
    // next to ask gets them as they are. If the trees, the map's north or the day have changed
    // since they were asked for, they don't fit and the page works them out, as it always did.
    if (a.measures) {
      const ground = a.measures.ground ? { natural, finished: shown.result.grid } : null
      seedMeasure({ plan, survey, terrain, earth: shown, trees: numbers.trees, dem: numbers.dem }, { ...a.measures, ground, trees: numbers.trees })
    }
    if (a.sun && northKey(mapNorthNow()) === northKey(numbers.north))
      keptSunFacts.seed({ plan, boundary: survey.boundary, origin: survey.origin, ground: shown.result.grid, date: numbers.date }, { ...a.sun, location: locationOf(plan), date: numbers.date })
    // What the page draws from these earthworks, worked out with them (./earthSeeds.ts).
    if (a.seeds) plantSeeds(a.seeds, plan, shown)
    show(plan, key, shown)
  }
  // For a plan the numbers haven't caught up to yet (the pointer is still on the move), it waits for them (sync).
  if (useRested.getState().plan === plan) present()
}

/**
 * Show the answer that has arrived. Showing it draws the numbers again, so that waits for the
 * pointer to rest (src/pointer/still.ts): a change made meanwhile calls it off and asks afresh.
 */
function present() {
  callOff?.()
  callOff = whenStill(() => {
    callOff = undefined
    job?.answer?.()
  })
}

// What the earthworks are worked out from, for each plan on this block: asked for on every change, so kept.
let keys = new WeakMap<Plan, string>()
function keyOf(plan: Plan): string {
  let k = keys.get(plan)
  if (k === undefined) keys.set(plan, (k = JSON.stringify(earthInputs(plan, site!.survey))))
  return k
}

function hold() {
  if (!useHeld.getState().plan && shownPlan) useHeld.setState({ plan: shownPlan })
}

/** The worker has the block before it's asked anything about it. */
function sendSite(w: Worker) {
  if (sited === site) return
  const { x0, y0, cell, nx, ny, z } = site!.terrain.grid
  w.postMessage({ site: { ground: { x0, y0, cell, nx, ny, z }, survey: site!.survey, stats: site!.terrain.stats } } satisfies EarthJob)
  sited = site
}

function ask(w: Worker, plan: Plan, key: string, have: boolean) {
  sendSite(w)
  // An answer that arrived for an older change and was waiting to show is out of date now.
  callOff?.()
  callOff = undefined
  job = { id: ++ids, key, plan, numbers: numbersFor(plan) }
  w.postMessage({ id: job.id, key, have, numbers: job.numbers } satisfies EarthJob)
  if (giveUp !== undefined) clearTimeout(giveUp)
  giveUp = setTimeout(lose, GIVE_UP_MS)
}

function sync() {
  const rested = useRested.getState().plan
  if (!rested || !site) return show(rested, '', null)
  const live = usePlan.getState()
  // A change the numbers haven't caught up to, made with the pointer on the move: asked for now, shown when they do.
  // (Not when the numbers wait until asked, src/speed/mode.ts: then nothing is worked out meanwhile.)
  const ahead = live.gestureStart === null && live.plan && live.plan !== rested && calcModeNow() !== 'ask' ? live.plan : null
  const now = useShown.getState()
  const sameGround = now.terrain === site.terrain
  // The first for a block on the page; changes after it on the worker.
  const w = now.earth && sameGround ? theWorker() : null
  const key = keyOf(rested)
  // The earthworks on show are this plan's too: only the measures and the sun are asked for.
  const have = key === shownKey && sameGround
  if (have && rested === shownPlan) {
    // The plan on show (Undo brings it back): nothing to wait for.
    if (useHeld.getState().plan) useHeld.setState({ plan: null })
    if (job && job.plan !== ahead) drop()
  } else if (job?.plan === rested) {
    hold()
    if (job.answer) present()
    return
  } else if (!w) return have ? show(rested, key, now.earth) : here(rested, key)
  else if (!ahead) {
    hold()
    return ask(w, rested, key, have)
  } else hold()
  if (ahead && w && job?.plan !== ahead) {
    const k = keyOf(ahead)
    ask(w, ahead, k, k === shownKey && sameGround)
  }
}

useRested.subscribe((s, was) => {
  if (s.plan !== was.plan) sync()
})
usePlan.subscribe((s, was) => {
  if (s.plan !== was.plan || s.gestureStart !== was.gestureStart) sync()
})

/** The trials and previews handed to the worker and not back yet, by number: each one's caller. */
const asides = new Map<number, (answer: unknown) => void>()
let asideIds = 0

/**
 * Hand a trial or preview to the worker (./earthAside.ts). `done` gets the answer, or null when
 * the worker couldn't give one, and the caller works it out on the page. Null where there is no
 * worker (or no block): the caller works it out on the page, as it always did. Otherwise a way
 * to call it off, after which `done` isn't called.
 */
export function workAside<K extends AsideKind>(ask: Extract<AsideAsk, { kind: K }>, done: (answer: AsideAnswer<K> | null) => void): (() => void) | null {
  if (!site) return null
  const w = theWorker()
  if (!w) return null
  const id = ++asideIds
  try {
    sendSite(w)
    w.postMessage({ aside: id, ask } satisfies EarthJob)
  } catch (e) {
    // Something in it can't be sent (it never should): the page works it out.
    console.error(e)
    return null
  }
  asides.set(id, done as (answer: unknown) => void)
  return () => {
    if (asides.delete(id)) worker?.postMessage({ cancel: id } satisfies EarthJob)
  }
}

/** The block the earthworks are for: the app says when it opens one, and when it closes it. */
export function setEarthSite(survey: Survey | null, terrain: Terrain | null) {
  const next = survey && terrain ? { survey, terrain } : null
  if (next?.survey === site?.survey && next?.terrain === site?.terrain) return
  drop()
  // What was asked about the last block isn't wanted now.
  for (const id of asides.keys()) worker?.postMessage({ cancel: id } satisfies EarthJob)
  asides.clear()
  site = next
  shownKey = ''
  shownPlan = null
  keys = new WeakMap()
  sync()
}

/** The cut and fill for the plan on this ground, as they were last worked out; null until there are some. */
export function useEarthAway(terrain: Terrain | null): Earth | null {
  const shown = useShown()
  return terrain && shown.terrain === terrain ? shown.earth : null
}

/** Outside React: the same. Only the tests use it, but it reads this file's own store, so it stays here. */
export function earthShownNow(terrain: Terrain | null): Earth | null {
  const shown = useShown.getState()
  return terrain && shown.terrain === terrain ? shown.earth : null
}
