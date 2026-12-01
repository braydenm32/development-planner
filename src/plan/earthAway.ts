// The app's cut and fill, worked out on a background worker so a change to the plan doesn't hold
// the page up while the ground is reworked. The page asks for the earthworks of each plan as it
// settles (src/plan/settled.ts); until they arrive the earthworks on show stay, and the numbers
// stay with the plan those belong to (useHeld), so nothing is worked out from a plan and
// earthworks that don't match. The first earthworks for a block are worked out on the page, so
// there is never a moment with none, as are all of them where workers aren't available. The
// answers are the same: the worker runs the page's own earthFrom on the same ground.

import { create } from 'zustand'
import { rememberBalance } from '../lib/earthworks'
import type { Survey } from '../lib/survey'
import { Heightfield, type Terrain } from '../lib/terrain'
import type { EarthAnswer, EarthJob } from './earth.worker'
import { whenStill } from '../pointer/still'
import type { Plan } from './model'
import { useHeld, useRested } from './settled'
import { earthFrom, earthInputs, type Earth, type EarthInputs } from './useEarthworks'

/** A worker that hasn't answered in this long (ms) is given up on, and the page works it out itself. */
export const GIVE_UP_MS = 6000

interface Site {
  survey: Survey
  terrain: Terrain
}

const useShown = create<{ earth: Earth | null; terrain: Terrain | null }>(() => ({ earth: null, terrain: null }))

let site: Site | null = null
/** What the earthworks on show were worked out from, and the plan they are paired with. */
let shownKey = ''
let shownPlan: Plan | null = null
/** The job the worker is on that still counts, and the newest plan waiting for it. */
let job: { id: number; key: string } | null = null
let waiting: Plan | null = null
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
  waiting = null
  if (giveUp !== undefined) clearTimeout(giveUp)
  giveUp = undefined
}

function show(plan: Plan | null, key: string, earth: Earth | null) {
  drop()
  shownKey = key
  shownPlan = plan
  const now = useShown.getState()
  if (now.earth !== earth || now.terrain !== (site?.terrain ?? null)) useShown.setState({ earth, terrain: site?.terrain ?? null })
  if (useHeld.getState().plan) useHeld.setState({ plan: null })
}

/** On the page, as it always was. A plan the earthworks can't be worked out for shows none. */
function here(plan: Plan, key: string) {
  let earth: Earth | null = null
  try {
    earth = earthFrom(site!.terrain.grid, site!.survey.boundary, JSON.parse(key) as EarthInputs)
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
  const plan = waiting
  const key = job?.key
  drop()
  if (plan && key && site) here(plan, key)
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

function arrived(a: EarthAnswer) {
  if (!job || a.id !== job.id || !site || !waiting) return
  if ('error' in a) return lose()
  const natural = site.terrain.grid
  const g = a.earth.result.grid
  const grid = new Heightfield(g.x0, g.y0, g.cell, g.nx, g.ny, g.z)
  grid.natural = natural
  const earth: Earth = { ...a.earth, prep: { ...a.earth.prep, natural }, result: { ...a.earth.result, grid } }
  rememberBalance(earth.prep, a.shift)
  // Showing them works the checks and the numbers out again, so that waits for the pointer to rest
  // (src/pointer/still.ts): a change made meanwhile calls it off (drop) and asks afresh.
  const key = job.key
  if (giveUp !== undefined) clearTimeout(giveUp)
  giveUp = undefined
  callOff = whenStill(() => {
    callOff = undefined
    // The newest plan these earthworks are for: one changed meanwhile in a way that leaves them as they are.
    if (waiting) show(waiting, key, earth)
  })
}

function sync() {
  const plan = useRested.getState().plan
  if (!plan || !site) return show(plan, '', null)
  const key = JSON.stringify(earthInputs(plan, site.survey))
  if (key === shownKey && useShown.getState().terrain === site.terrain) return show(plan, key, useShown.getState().earth)
  // The first for a block on the page; changes after it on the worker.
  const w = useShown.getState().earth && useShown.getState().terrain === site.terrain ? theWorker() : null
  if (!w) return here(plan, key)
  waiting = plan
  if (!useHeld.getState().plan && shownPlan) useHeld.setState({ plan: shownPlan })
  if (job?.key === key) return
  if (sited !== site) {
    const { x0, y0, cell, nx, ny, z } = site.terrain.grid
    w.postMessage({ site: { ground: { x0, y0, cell, nx, ny, z }, boundary: site.survey.boundary } } satisfies EarthJob)
    sited = site
  }
  // Earthworks that arrived for an older change and were waiting to show are out of date now.
  callOff?.()
  callOff = undefined
  job = { id: ++ids, key }
  w.postMessage(job satisfies EarthJob)
  if (giveUp !== undefined) clearTimeout(giveUp)
  giveUp = setTimeout(lose, GIVE_UP_MS)
}

useRested.subscribe((s, was) => {
  if (s.plan !== was.plan) sync()
})

/** The block the earthworks are for: the app says when it opens one, and when it closes it. */
export function setEarthSite(survey: Survey | null, terrain: Terrain | null) {
  const next = survey && terrain ? { survey, terrain } : null
  if (next?.survey === site?.survey && next?.terrain === site?.terrain) return
  drop()
  site = next
  shownKey = ''
  sync()
}

/** The cut and fill for the plan on this ground, as they were last worked out; null until there are some. */
export function useEarthAway(terrain: Terrain | null): Earth | null {
  const shown = useShown()
  return terrain && shown.terrain === terrain ? shown.earth : null
}

/** Outside React: the same. */
export function earthShownNow(terrain: Terrain | null): Earth | null {
  const shown = useShown.getState()
  return terrain && shown.terrain === terrain ? shown.earth : null
}
