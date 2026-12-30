// The speed readout (Help › Speed): a record of every moment the page stopped answering
// for more than 50 ms, with what was being done and what the page was working out at the time, so
// a slow spot on someone's own computer can be named instead of guessed at. Off unless switched
// on; while it's off, `span` and `spanDone` cost one check. Nothing leaves the device: the report
// is text to copy, and holds no project name, address or drawing.

import { create } from 'zustand'

/** A stop is a gap between two frames longer than this (ms): three frames lost at 60 a second. */
export const STOP_MS = 50
const STOPS_MAX = 60
const SPANS_MAX = 400
const KEY = 'speed-readout-v1'

/** A piece of the page's own work, timed. */
interface Span {
  label: string
  t: number
  dur: number
}

export interface Stop {
  /** When it ended, and how long the page didn't draw (ms, on the page's clock). */
  at: number
  dur: number
  /** What the person was doing: "moving the pointer", "after a click". */
  during: string
  /** Where: "Design › Floors, Wall tool". */
  where: string
}

const now = () => performance.now()

let on = false
const spans: Span[] = []
let frame = 0
let last = 0
let hiddenSince = 0
let observer: PerformanceObserver | null = null
/** The last thing the person did, and when. */
let did: { what: string; t: number; down: boolean } = { what: '', t: -Infinity, down: false }
/** Says where the person is, set by the app (so this file reads no stores). */
let whereNow: () => string = () => ''

function saved(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on'
  } catch {
    return false
  }
}

export const useSpeed = create<{ on: boolean; stops: Stop[]; frames: number; since: number }>(() => ({ on: false, stops: [], frames: 0, since: 0 }))

/** How the app says where the person is ("Design › Floors, Wall tool"). */
export function setSpeedWhere(fn: () => string): void {
  whereNow = fn
}

/** How often each piece of work has been done since the readout went on, and for how long in all (ms): the short ones too. */
const tally = new Map<string, { n: number; ms: number }>()

export const spanTally = (label: string): { n: number; ms: number } => tally.get(label) ?? { n: 0, ms: 0 }

/** Time a piece of work for the readout. */
export function span<T>(label: string, work: () => T): T {
  if (!on) return work()
  const t = now()
  try {
    return work()
  } finally {
    spanDone(label, t)
  }
}

/** The start of something timed by hand; 0 while the readout is off. */
export const spanStart = (): number => (on ? now() : 0)

/** The end of it. */
export function spanDone(label: string, t: number): void {
  if (!on || !t) return
  const dur = now() - t
  const all = tally.get(label)
  tally.set(label, { n: (all?.n ?? 0) + 1, ms: (all?.ms ?? 0) + dur })
  if (dur < 1) return
  spans.push({ label, t, dur })
  if (spans.length > SPANS_MAX) spans.splice(0, spans.length - SPANS_MAX)
}

function mark(e: Event) {
  if (!e.isTrusted) return
  const t = now()
  if (e.type === 'pointermove') {
    did = { what: did.down ? 'dragging' : 'moving the pointer', t, down: did.down }
    return
  }
  if (e.type === 'pointerdown') did = { what: 'a press', t, down: true }
  else if (e.type === 'pointerup') did = { what: 'a click', t, down: false }
  else if (e.type === 'wheel') did = { what: 'scrolling or zooming', t, down: did.down }
  else if (e.type === 'keydown') did = { what: `a key (${keyName(e as KeyboardEvent)})`, t, down: did.down }
}

/** Which key, without what was typed: letters and digits are "a letter". */
function keyName(e: KeyboardEvent): string {
  const mods = `${e.metaKey || e.ctrlKey ? 'Cmd/Ctrl+' : ''}${e.shiftKey && e.key.length > 1 ? 'Shift+' : ''}`
  if (e.key.length === 1) return `${mods}${e.metaKey || e.ctrlKey ? e.key.toUpperCase() : /\d/.test(e.key) ? 'a digit' : 'a letter'}`
  return `${mods}${e.key}`
}

const EVENTS = ['pointermove', 'pointerdown', 'pointerup', 'wheel', 'keydown'] as const

function tick(t: number) {
  if (!on) return
  frame = requestAnimationFrame(tick)
  const gap = t - last
  // A tab in the background draws no frames: that isn't the page stopping.
  const wasHidden = hiddenSince >= last
  last = t
  const s = useSpeed.getState()
  if (gap <= STOP_MS || wasHidden || document.hidden) {
    // The count on show moves a few times a second, not sixty.
    counted++
    if (t - shownAt > 500) {
      shownAt = t
      useSpeed.setState({ frames: s.frames + counted })
      counted = 0
    }
    return
  }
  const since = t - did.t
  const during = since < gap + 120 ? (did.what === 'a click' || did.what === 'a press' || did.what.startsWith('a key') ? `after ${did.what}` : did.what) : since < 1500 ? `${Math.round(since / 100) / 10} s after ${did.what}` : 'nothing touched'
  const stops = [...s.stops, { at: t, dur: gap, during, where: whereNow() }].slice(-STOPS_MAX)
  useSpeed.setState({ stops, frames: s.frames + counted + 1 })
  counted = 0
}
let counted = 0
let shownAt = 0

function hidden() {
  if (document.hidden) hiddenSince = Infinity
  else hiddenSince = now()
}

/** Switch the readout on or off; remembered on this device, so a reload can be recorded too. */
export function setReadout(next: boolean): void {
  try {
    if (next) localStorage.setItem(KEY, 'on')
    else localStorage.removeItem(KEY)
  } catch {
    // Private windows: for this visit.
  }
  if (next === on || typeof window === 'undefined') return
  on = next
  if (on) {
    for (const type of EVENTS) window.addEventListener(type, mark, { capture: true, passive: true })
    document.addEventListener('visibilitychange', hidden)
    hiddenSince = document.hidden ? Infinity : 0
    last = now()
    shownAt = last
    counted = 0
    frame = requestAnimationFrame(tick)
    // Where the browser names the scripts in a slow frame (Chrome), they join the page's own timings.
    try {
      if (typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes?.includes('long-animation-frame')) {
        observer = new PerformanceObserver(list => {
          for (const e of list.getEntries() as (PerformanceEntry & { scripts?: { invoker?: string; sourceFunctionName?: string; startTime: number; duration: number }[] })[])
            for (const sc of e.scripts ?? []) if (sc.duration >= 10) spans.push({ label: `script: ${sc.sourceFunctionName || sc.invoker || 'unnamed'}`, t: sc.startTime, dur: sc.duration })
          if (spans.length > SPANS_MAX) spans.splice(0, spans.length - SPANS_MAX)
        })
        observer.observe({ type: 'long-animation-frame', buffered: false })
      }
    } catch {
      observer = null
    }
    useSpeed.setState({ on: true, stops: [], frames: 0, since: Date.now() })
  } else {
    for (const type of EVENTS) window.removeEventListener(type, mark, { capture: true })
    document.removeEventListener('visibilitychange', hidden)
    cancelAnimationFrame(frame)
    observer?.disconnect()
    observer = null
    useSpeed.setState({ on: false })
  }
}

/** Forget what has been recorded, and keep recording. */
export function clearReadout(): void {
  spans.length = 0
  useSpeed.setState({ stops: [], frames: 0, since: Date.now() })
}

/** What the page was working out during a stop, longest first: "Plan drawn 48 ms". */
export function causesOf(stop: Stop): string[] {
  const from = stop.at - stop.dur - 4
  const by = new Map<string, number>()
  for (const s of spans) {
    const overlap = Math.min(s.t + s.dur, stop.at) - Math.max(s.t, from)
    if (overlap > 2) by.set(s.label, (by.get(s.label) ?? 0) + Math.min(overlap, s.dur))
  }
  return [...by].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([label, ms]) => `${label} ${Math.round(ms)} ms`)
}

/** One stop in a line. */
export function stopText(stop: Stop): string {
  const causes = causesOf(stop)
  return `${Math.round(stop.dur)} ms, ${stop.during}${stop.where ? `, ${stop.where}` : ''}${causes.length ? `: ${causes.join('; ')}` : ''}`
}

/** Everything recorded, as text to copy. `facts` are lines about the app the caller adds (the setting, the size of the plan). */
export function speedReport(facts: string[] = []): string {
  const s = useSpeed.getState()
  const nav = navigator as Navigator & { deviceMemory?: number }
  const secs = s.since ? Math.round((Date.now() - s.since) / 1000) : 0
  const longest = s.stops.reduce((m, x) => Math.max(m, x.dur), 0)
  return [
    'Contour & Gable speed report',
    `Browser: ${nav.userAgent}`,
    `Cores: ${nav.hardwareConcurrency ?? '?'}${nav.deviceMemory ? `, memory: ${nav.deviceMemory} GB or more` : ''}, window: ${window.innerWidth} × ${window.innerHeight} at ${window.devicePixelRatio}x`,
    ...facts,
    `Recorded for ${secs} s: ${s.frames} frames, ${s.stops.length} stops over ${STOP_MS} ms${s.stops.length ? ` (longest ${Math.round(longest)} ms)` : ''}`,
    ...s.stops.map(x => `  ${(x.at / 1000).toFixed(1)} s  ${stopText(x)}`),
  ].join('\n')
}

// A readout left on records from the moment the page loads.
if (typeof window !== 'undefined' && saved()) setReadout(true)
