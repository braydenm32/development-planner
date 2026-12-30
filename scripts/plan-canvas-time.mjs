#!/usr/bin/env node
// Where the time goes when the plan's ground is on canvases (src/plancanvas), in the browser named: meant
// for WebKit on a Mac. First each piece of the painting by itself, drawn again frame after frame: how long
// the page is held up by it, and how long the frame that shows it takes to come. Then the actions that
// were slow, with the ground as SVG and on canvases, and with some of the canvases' work left out.
//
//   NODE_ENV=production npx vite --mode production --host 127.0.0.1 --port 5400 --strictPort &
//   node scripts/plan-canvas-time.mjs http://127.0.0.1:5400/ webkit

const [base = 'http://127.0.0.1:5400/', engine = 'webkit'] = process.argv.slice(2)
const TURNS = Number(process.env.TURNS ?? 5)
const playwright = await import(process.env.PLAYWRIGHT ?? 'playwright')
const browser = await (playwright[engine] ?? playwright.default[engine]).launch()
const page = await browser.newPage({ viewport: { width: 1728, height: 1000 }, deviceScaleFactor: 2 })
page.on('pageerror', e => console.log('page error', e.message))
await page.addInitScript(() => localStorage.setItem('plan-canvas', 'on'))
await page.goto(base)
await page.getByText('Open an example').first().click()
await page.waitForTimeout(3000)
await page.evaluate(() => (location.hash = '#/design/plan?view=plan'))
await page.waitForTimeout(3000)
const store = fn => page.evaluate(`import('/src/plan/store.ts').then(m => (${fn})(m.usePlan))`)
await store("p => { p.getState().setTool('select'); p.getState().requestFit('house') }")
await page.waitForTimeout(1500)

const pieces = await page.evaluate(async () => {
  const { sheetOn } = await import('/src/plancanvas/sheet.ts')
  const stage = document.querySelector('.plan-editor')
  const [ground, tint] = ['ground', 'tint'].map(n => sheetOn(stage, n))
  const frame = () => new Promise(r => requestAnimationFrame(r))
  const mid = v => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]
  const rows = []
  /** `work` done at the start of a frame, ten times: the usual and longest time it holds the page, and the time to the frame after the next. */
  const time = async (name, work, n = 10, rest = 40) => {
    const [held, came] = [[], []]
    await work(0)
    for (let i = 0; i < 3; i++) await frame()
    for (let i = 1; i <= n; i++) {
      const t = await frame()
      const a = performance.now()
      await work(i)
      held.push(performance.now() - a)
      await frame()
      came.push((await frame()) - t)
      await new Promise(r => setTimeout(r, rest))
    }
    rows.push([name, mid(held), Math.max(...held), mid(came), Math.max(...came)])
  }
  const only = (sheet, test) => {
    const all = sheet.layers
    sheet.layers = new Map([...all].filter(([, l]) => test(l)))
    return () => (sheet.layers = all)
  }
  const cls = l => l.marks.find(Boolean)?.lift ?? l.marks.find(Boolean)?.cls ?? ''
  await time('nothing', () => {})
  await time('ground, whole', () => ground.repaint())
  let back = only(ground, l => cls(l) === 'contours')
  await time('ground, contours only', () => ground.repaint())
  await time('ground, contours read afresh', () => {
    for (const l of ground.layers.values()) l.marks = structuredClone(l.marks.map(m => ({ ...m })))
    ground.repaint()
  })
  back()
  back = only(ground, l => cls(l) !== 'contours')
  await time('ground, all but contours', () => ground.repaint())
  back()
  await time('tint, laid again', () => tint.repaint())
  await time('tint, drawn and laid', () => (tint.forget(), tint.repaint()))
  const at = i => [240 * (i % 2 ? 1 : -1) * 0.5, 60 * (i % 2 ? 1 : -1) * 0.5]
  await time('tint, drawn where it shows', () => {
    for (const l of tint.layers.values()) for (const g of l.marks) for (const m of g.marks ?? []) if (m.t === 'faded') m.slack += 1e5
    tint.forget()
    tint.repaint()
    for (const l of tint.layers.values()) for (const g of l.marks) for (const m of g.marks ?? []) if (m.t === 'faded') m.slack -= 1e5
  })
  await time('both, panned 240 × 60', i => (ground.place(at(i)), ground.paint(), tint.place(at(i)), tint.paint()))
  await time('both, panned 240 × 60, after a rest', i => (ground.place(at(i)), ground.paint(), tint.place(at(i)), tint.paint()), 6, 900)
  for (const s of [ground, tint]) s.place([0, 0])
  location.hash = '#/design/ground?view=plan'
  await new Promise(r => setTimeout(r, 3000))
  const like = tint.canvas
  await time('Cut and fill: ground', () => ground.repaint())
  await time('Cut and fill: tint', () => tint.repaint())
  const asWas = [...tint.layers.values()].map(l => [l, l.marks])
  const each = f => asWas.forEach(([l, marks]) => (l.marks = marks.map(function on(m) { return m?.marks ? { ...m, marks: m.marks.map(on).filter(f) } : m })))
  await time('Cut and fill: tint, made afresh', () => (each(() => true), tint.repaint()))
  each(m => m?.cls !== 'works-marks')
  await time('Cut and fill: tint without its marks', () => tint.repaint())
  each(m => m?.t === 'defs' || m?.marks || m?.cls === 'works-edge')
  await time('Cut and fill: tint, its edge only', () => tint.repaint())
  for (const [l, marks] of asWas) l.marks = marks
  // Without what may be slow in it, one thing at a time (some of it then looks wrong).
  const without = async (name, sheet, over) => {
    const ctx = sheet.canvas.getContext('2d')
    Object.assign(ctx, over(ctx))
    await time(name, () => sheet.repaint())
    for (const k of ['clip', 'setLineDash', 'stroke', 'fill']) delete ctx[k]
  }
  const proto = CanvasRenderingContext2D.prototype
  await without('Cut and fill: tint, nothing cut to a shape', tint, () => ({ clip: () => {} }))
  await without('Cut and fill: tint, only the block’s cut', tint, () => {
    let n = 0
    return { clip(...a) { if (!(n++ % 3)) proto.clip.apply(this, a) } }
  })
  await without('Cut and fill: tint, nothing filled', tint, () => ({ fill: () => {} }))
  await without('Cut and fill: tint, no lines', tint, () => ({ stroke: () => {} }))
  await without('Cut and fill: ground, no dashes', ground, () => ({ setLineDash: () => {} }))
  await without('Cut and fill: ground, nothing cut to a shape', ground, () => ({ clip: () => {} }))
  await without('Cut and fill: ground, nothing filled', ground, () => ({ fill: () => {} }))
  await without('Cut and fill: ground, no lines', ground, () => ({ stroke: () => {} }))
  await time('Cut and fill: both, after a rest', () => (ground.repaint(), tint.repaint()), 6, 900)
  await time('Cut and fill: both', () => (ground.repaint(), tint.repaint()))
  const back2 = tint.canvas.style
  await time('the tint’s canvas hidden and shown', i => (back2.visibility = i % 2 ? 'hidden' : ''))
  back2.visibility = ''
  await time('the canvases moved 9 px', i => {
    for (const s of [ground, tint]) s.canvas.style.transform = `translate(${i % 2 ? 9 : 0}px, 0)`
  })
  for (const s of [ground, tint]) s.canvas.style.transform = ''
  const can = {
    OffscreenCanvas: typeof OffscreenCanvas, '2d there': typeof OffscreenCanvas === 'undefined' ? '' : !!new OffscreenCanvas(9, 9).getContext('2d'), createImageBitmap: typeof createImageBitmap, bitmaprenderer: !!document.createElement('canvas').getContext('bitmaprenderer'), requestIdleCallback: typeof requestIdleCallback, agent: navigator.userAgent, cores: navigator.hardwareConcurrency, size: `${like.width} × ${like.height}`,
  }
  return { rows, can }
})
console.log(JSON.stringify(pieces.can))
console.log('\nEach piece, ms: holds the page usual / longest, two frames usual / longest')
for (const [name, ...ms] of pieces.rows) console.log(`  ${name.padEnd(62)} ${ms.map(n => n.toFixed(1).padStart(7)).join(' ')}`)

// ---- The actions ----
await page.evaluate(() => (location.hash = '#/design/plan?view=plan'))
await page.waitForTimeout(2500)
await store("p => { p.getState().setTool('select'); p.getState().requestFit('house') }")
await page.waitForTimeout(1000)
await page.evaluate(async () => {
  const { sheetOn } = await import('/src/plancanvas/sheet.ts')
  const { setReadout, spanTally } = await import('/src/speed/readout.ts')
  const { setPlanCanvas } = await import('/src/plancanvas/switch.ts')
  setReadout(true)
  const stage = document.querySelector('.plan-editor')
  const sheets = ['ground', 'tint'].map(n => sheetOn(stage, n))
  let painting = 0
  let way = ''
  for (const s of sheets) {
    const { paint } = s
    s.paint = function () {
      const t = performance.now()
      const kept = s === sheets[0] && way === 'still' && s.leftOut().layers.size
      if (!kept) paint.call(s)
      const { style } = s.canvas ?? {}
      if (style) style.opacity = ''
      if (way === 'faint' && style?.visibility === 'hidden') [style.visibility, style.opacity] = ['', '0']
      painting += performance.now() - t
    }
  }
  window.way = w => {
    way = w
    setPlanCanvas(w !== 'svg')
  }
  const seen = () => ({ painting, react: spanTally('Plan drawn') })
  // From the input: the page free again, the frame begun, and the frame after it.
  window.stepped = null
  window.watch = () => {
    let last = performance.now()
    let stop = 0
    let id = requestAnimationFrame(function tick() {
      const t = performance.now()
      stop = Math.max(stop, t - last)
      last = t
      id = requestAnimationFrame(tick)
    })
    const steps = []
    let ready
    const on = e => {
      if (!e.isTrusted || ready) return
      const was = seen()
      const from = e.timeStamp
      ready = new Promise(r => {
        setTimeout(() => {
          const free = performance.now() - from
          requestAnimationFrame(() => {
            const begun = performance.now() - from
            requestAnimationFrame(() => {
              const now = seen()
              r({ free, begun, after: performance.now() - from, painting: now.painting - was.painting, react: now.react.ms - was.react.ms })
            })
          })
        })
      })
    }
    const types = ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown']
    for (const t of types) addEventListener(t, on, { capture: true, passive: true })
    return {
      begin: () => (ready = null),
      end: async () => void steps.push(await ready),
      done: async () => {
        await new Promise(r => setTimeout(r, 900))
        cancelAnimationFrame(id)
        for (const t of types) removeEventListener(t, on, { capture: true })
        return { stop, worst: steps.reduce((a, b) => (b && (!a || b.after > a.after) ? b : a), null) }
      },
    }
  }
})
const { mouse, keyboard } = page
const box = await page.locator('.plan-editor').boundingBox()
const [mx, my] = [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)]
const seen = {}
let way = 'svg'
const act = async (name, steps, rest = 700) => {
  await page.waitForTimeout(rest)
  await page.evaluate(() => (window.now = window.watch()))
  for (const step of steps) {
    await page.evaluate(() => window.now.begin())
    await step()
    await page.evaluate(() => window.now.end())
  }
  ;((seen[name] ??= {})[way] ??= []).push(await page.evaluate(() => window.now.done()))
}
const times = (n, f) => Array.from({ length: n }, (_, i) => () => f(i))
// `faint`: the tint put out of sight in a drag by being see-through; `still`: the ground not painted again without what is lifted off it.
const turns = async (work, ways = ['svg', 'canvas', 'faint', 'still']) => {
  for (let n = 0; n < TURNS; n++)
    for (let i = 0; i < ways.length; i++) {
      way = ways[(n + i) % ways.length]
      await page.evaluate(w => window.way(w), way)
      await page.waitForTimeout(500)
      await work()
    }
}
await turns(async () => {
  await store("p => p.getState().requestFit('house')")
  await mouse.move(mx, my)
  await mouse.down({ button: 'middle' })
  await act('pan, and let go', [...times(12, i => mouse.move(mx + (i + 1) * 20, my + (i + 1) * 5)), () => mouse.up({ button: 'middle' })])
  await store("p => p.getState().requestFit('house')")
  await mouse.move(mx, my)
  await act('long pan with the wheel', times(24, i => mouse.wheel(i < 12 ? 90 : -90, 0)))
  await store("p => p.getState().requestFit('house')")
}, ['svg', 'canvas'])
let at = null
for (let x = mx; x < box.x + box.width - 40 && !at; x += 3) {
  await mouse.click(x, my)
  if (await store('p => p.getState().selection?.type === "wall" && !p.getState().plan.walls.find(w => w.id === p.getState().selection.id).kind.startsWith("retaining")')) at = x
  await page.waitForTimeout(at ? 0 : 60)
}
await turns(async () => {
  await mouse.move(at, my)
  await mouse.down()
  await act('a wall dragged', times(8, i => mouse.move(at + (i + 1) * 9, my)))
  await act('… let go', [() => mouse.up()])
  await act('… undone', [() => keyboard.press('ControlOrMeta+z')])
})
await page.evaluate(() => (location.hash = '#/design/ground?view=plan'))
await page.waitForTimeout(2500)
await turns(async () => {
  await store("p => p.getState().setTool('move')")
  await mouse.move(mx, my)
  await mouse.down()
  await act('the house moved', times(8, i => mouse.move(mx + (i + 1) * 9, my + i)))
  await act('… let go of it', [() => mouse.up()])
  await act('… move undone', [() => keyboard.press('ControlOrMeta+z')])
})
await page.evaluate(() => (location.hash = '#/design/ground?view=plan'))
await store("p => { p.getState().setTool('select'); p.getState().requestFit('house') }")
await page.waitForTimeout(1500)
await turns(async () => {
  await store("p => { p.getState().select(null); p.getState().setTool('move') }")
  await page.waitForTimeout(600)
  const h = await page.locator('.plan-svg .house-turn circle').first().boundingBox({ timeout: 5000 }).catch(() => null)
  if (!h) return console.log('(no handle to turn the house by)')
  const [x, y] = [h.x + h.width / 2, h.y + h.height / 2]
  await mouse.move(x, y)
  await mouse.down()
  await act('the house turned', times(8, i => mouse.move(x + (i + 1) * 12, y + i * 4)))
  await act('… let go of that', [() => mouse.up()])
  await act('… turn undone', [() => keyboard.press('ControlOrMeta+z')])
})
const mid = v => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]
console.log(`\nThe slowest step of each, the middle of ${TURNS}, ms: page free, frame begun, frame after; of that React and painting; longest stop (least–most)`)
for (const [name, by] of Object.entries(seen))
  for (const [w, runs] of Object.entries(by)) {
    const of = k => mid(runs.map(r => r.worst?.[k] ?? 0)).toFixed(0).padStart(5)
    const stops = runs.map(r => r.stop)
    console.log(`  ${name.padEnd(26)} ${w.padEnd(7)} ${['free', 'begun', 'after'].map(of).join(' ')}   react ${of('react')} painting ${of('painting')}   stop ${mid(stops).toFixed(0).padStart(5)} (${Math.min(...stops).toFixed(0)}–${Math.max(...stops).toFixed(0)})`)
  }
await browser.close()
