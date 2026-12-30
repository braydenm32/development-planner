// What one action on the plan costs: how many times the plan was worked out again, how much of the
// plan drawing (svg.plan-svg) and of the top sheet (svg.plan-over) changed, and how long each step
// took to show. The counts come out the same on every computer, so they say whether a change to the
// app did what it was meant to; the times say what it was worth on this one. Read by
// scripts/plan-speed.mjs, which makes the moves with a real pointer. The page is only watched.

import { painted } from '../plancanvas/sheet'
import { middle } from './drawTest'
import { spanTally } from './readout'

/** What changed on the page during one step. */
export interface Changes {
  /** Pieces of the plan drawing put in, taken out or altered. */
  plan: number
  /** The same for the top sheet. */
  top: number
  /** Times the canvases under the plan drawing were painted, where the plan has them (src/plancanvas). */
  ground: number
  /** The drawing moved as a picture (src/plan/glide.ts), which costs no redraw. */
  moved: number
}

export interface Step extends Changes {
  /** Times the plan was worked out again (PlanEditor drawn by React), and how long that took in all (ms). */
  drawn: number
  drawnMs: number
  /** From the press, move or key to the frame that shows it (ms). */
  ms: number
}

export interface WorkRow {
  label: string
  steps: number
  /** All the steps together. */
  drawn: number
  plan: number
  top: number
  ground: number
  /** Steps that changed anything in the plan drawing: each has the browser paint some of it again. */
  planSteps: number
  /** The usual step and the slowest (ms). */
  ms: number
  worst: number
  /** The longest the page went without a frame, the numbers catching up afterwards included (ms). */
  stop: number
}

/** The part of a change the page tells an observer that is read here. */
type Change = Pick<MutationRecord, 'type' | 'target' | 'attributeName'> & { addedNodes: ArrayLike<unknown>; removedNodes: ArrayLike<unknown> }

/** Where the drawing itself is put on the page, as against anything in it. */
const PLACED = new Set(['style', 'viewBox', 'data-glide'])

/** Changes told of one drawing, counted: pieces put in and out, and settings altered. */
export function countChanges(records: Change[], root: unknown): { changed: number; moved: number } {
  let changed = 0
  let moved = 0
  for (const r of records) {
    if (r.type === 'childList') changed += r.addedNodes.length + r.removedNodes.length
    else if (r.target === root && PLACED.has(r.attributeName ?? '')) moved++
    else changed++
  }
  return { changed, moved }
}

/** A whole action from its steps. */
export function workRow(label: string, steps: Step[], stop: number): WorkRow {
  const sum = (of: (s: Step) => number) => steps.reduce((n, s) => n + of(s), 0)
  return {
    label,
    steps: steps.length,
    drawn: sum(s => s.drawn),
    plan: sum(s => s.plan),
    top: sum(s => s.top),
    ground: sum(s => s.ground),
    planSteps: steps.filter(s => s.plan > 0).length,
    ms: Math.round(middle(steps.map(s => s.ms))),
    worst: Math.round(Math.max(0, ...steps.map(s => s.ms))),
    stop: Math.round(stop),
  }
}

/** The actions as a table to read or paste. */
export function workLines(rows: WorkRow[]): string[] {
  const cells = [
    ['', 'steps', 'plan worked out', 'plan changed', 'in steps', 'top sheet', 'canvas painted', 'usual ms', 'slowest', 'longest stop'],
    ...rows.map(r => [r.label, r.steps, r.drawn, r.plan, r.planSteps, r.top, r.ground, r.ms, r.worst, r.stop].map(String)),
  ]
  const wide = cells[0].map((_, i) => Math.max(...cells.map(c => c[i].length)))
  return cells.map(c => c.map((s, i) => (i ? s.padStart(wide[i]) : s.padEnd(wide[i]))).join('  ').trimEnd())
}

const INPUTS = ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown'] as const
/** How long after the last step what follows it (the numbers, the plan drawn at rest) is still counted (ms). */
const TAIL_MS = 900

export interface Watch {
  /** Call before each step… */
  begin: () => void
  /** …and after it: waits for the frame that shows it. */
  end: () => Promise<void>
  /** Ends the watching, once what follows the last step is in. */
  done: (label: string) => Promise<WorkRow>
}

/** Watch the plan on screen through one action. The speed readout must be on (it counts the drawings). */
export function watchPlan(): Watch {
  const plan = document.querySelector<SVGSVGElement>('.plan-editor > svg.plan-svg')
  const top = document.querySelector<SVGSVGElement>('.plan-editor > svg.plan-over')
  if (!plan || !top) throw new Error('The plan isn’t on screen.')
  const all = { subtree: true, childList: true, attributes: true, characterData: true }
  const records = new Map<Element, MutationRecord[]>()
  const observers = [plan, top].map(svg => {
    records.set(svg, [])
    const o = new MutationObserver(rs => records.get(svg)!.push(...rs))
    o.observe(svg, all)
    return { o, svg }
  })
  const taken = (svg: Element) => {
    const out = countChanges(records.get(svg)!, svg)
    records.set(svg, [])
    return out
  }

  // From the input to the end of the frame that draws it: a message sent from the frame's start
  // comes in once the browser has laid out and painted.
  let shown: Promise<number> | null = null
  const heard = (e: Event) => {
    if (!e.isTrusted || shown) return
    const from = e.timeStamp
    shown = new Promise(resolve =>
      requestAnimationFrame(() => {
        const { port1, port2 } = new MessageChannel()
        port1.onmessage = () => {
          port1.close()
          resolve(performance.now() - from)
        }
        port2.postMessage(0)
      }),
    )
  }
  for (const type of INPUTS) window.addEventListener(type, heard, { capture: true, passive: true })

  let last = performance.now()
  let stop = 0
  let ticking = requestAnimationFrame(function tick() {
    const t = performance.now()
    stop = Math.max(stop, t - last)
    last = t
    ticking = requestAnimationFrame(tick)
  })

  const steps: Step[] = []
  let before = spanTally('Plan drawn')
  let paintedBefore = painted.times
  const take = (ms: number): Step => {
    for (const { o, svg } of observers) records.get(svg)!.push(...o.takeRecords())
    const p = taken(plan)
    const t = taken(top)
    const now = spanTally('Plan drawn')
    const step = { plan: p.changed, moved: p.moved, top: t.changed, ground: painted.times - paintedBefore, drawn: now.n - before.n, drawnMs: now.ms - before.ms, ms }
    before = now
    paintedBefore = painted.times
    return step
  }
  return {
    begin() {
      shown = null
    },
    async end() {
      const ms = (await shown) ?? 0
      // What the step set going for the next frame is this step's too.
      await new Promise(requestAnimationFrame)
      steps.push(take(ms))
    },
    async done(label) {
      await new Promise(resolve => setTimeout(resolve, TAIL_MS))
      // What came after the last step (a pan drawn at rest) counts with it.
      const after = take(0)
      const end = steps.at(-1)
      if (end) for (const k of ['plan', 'moved', 'top', 'ground', 'drawn', 'drawnMs'] as const) end[k] += after[k]
      cancelAnimationFrame(ticking)
      for (const { o } of observers) o.disconnect()
      for (const type of INPUTS) window.removeEventListener(type, heard, { capture: true })
      return workRow(label, steps, stop)
    },
  }
}
