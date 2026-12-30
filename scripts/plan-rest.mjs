#!/usr/bin/env node
// TEMPORARY: where the longest stop of a pan or zoom goes, several ways of coming to rest turn about in one page.
//   WAYS=off,on,on+split ROUNDS=3 node scripts/plan-rest.mjs http://127.0.0.1:5400/ webkit
const [base, engine = 'webkit'] = process.argv.slice(2)
const WAYS = (process.env.WAYS || 'off,on').split(',')
const ROUNDS = Number(process.env.ROUNDS || 3)
const ROWS = (process.env.ROWS || 'pan,wheel,long,pinch,house').split(',')
const playwright = await import(process.env.PLAYWRIGHT ?? 'playwright')
const browser = await (playwright[engine] ?? playwright.default[engine]).launch()
const page = await browser.newPage({ viewport: { width: 1728, height: 1000 }, deviceScaleFactor: 2 })
page.on('pageerror', e => console.log('page error', e.message))
await page.goto(base)
await page.getByText('Open an example').first().click()
await page.waitForTimeout(3000)
const store = fn => page.evaluate(`import('/src/plan/store.ts').then(m => (${fn})(m.usePlan))`)
const { mouse, keyboard } = page
await page.evaluate(() => import('/src/speed/readout.ts').then(m => m.setReadout(true)))
await page.evaluate(() => (location.hash = '#/design/ground?view=plan'))
await page.waitForTimeout(3000)
await page.evaluate(() => (location.hash = '#/design/plan?view=plan'))
await page.waitForTimeout(2500)
await store("p => p.getState().setTool('select')")
const box = await page.locator('.plan-editor').boundingBox()
const [mx, my] = [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)]
const CSS = {
  bare: '.plan-svg { opacity: 0 !important }',
  noover: '.plan-over { visibility: hidden !important }',
  nocopies: '.plan-svg [style*="visibility: hidden"] { display: none !important }',
  nowords: '.plan-svg text { visibility: hidden !important }',
  plain: '.plan-canvas { will-change: auto !important }',
  nomargin: '.plan-canvas { transform-origin: 0 0 !important }',
}
const all = []
let way = ''
const watched = async (row, steps, before) => {
  await before?.()
  await page.waitForTimeout(600)
  await page.evaluate(async () => {
    const { watchPlan } = await import('/src/speed/planWork.ts')
    window.planTrace = []
    window.restTicks = [performance.now()]
    window.restOn = true
    requestAnimationFrame(function tick() {
      window.restTicks.push(performance.now())
      if (window.restOn) requestAnimationFrame(tick)
    })
    window.planWatch = watchPlan()
  })
  for (const step of steps) {
    await page.evaluate(() => window.planWatch.begin())
    await step()
    await page.evaluate(() => window.planWatch.end())
  }
  const r = await page.evaluate(async () => {
    const last = performance.now()
    const row = await window.planWatch.done('x')
    window.restOn = false
    return { stop: row.stop, worst: row.worst, ms: row.ms, last, ticks: window.restTicks, trace: window.planTrace }
  })
  const gaps = r.ticks.slice(1).map((t, i) => [r.ticks[i], t - r.ticks[i]])
  const [from, long] = gaps.reduce((a, b) => (b[1] > a[1] ? b : a))
  const within = (a, b) => r.trace.filter(e => e[2] > a - 40 && e[1] < b).map(e => `${e[0]}@${Math.round(e[1] - a)}${e[2] - e[1] > 1 ? `(${Math.round(e[2] - e[1])})` : ''}`)
  // The last landing, and what the frames after it came to.
  const land = r.trace.filter(e => e[0] === 'land' || e[0] === 'onway').at(-1)?.[1]
  const rest = land === undefined ? [] : gaps.filter(g => g[0] + g[1] > land && g[0] < land + 700).map(g => g[1])
  const paint = r.trace.filter(e => e[0].startsWith('paint') && e[1] >= (land ?? 0)).reduce((n, e) => n + e[2] - e[1], 0)
  const commit = land === undefined ? 0 : (r.trace.find(e => e[0] === 'commit' && e[1] >= land)?.[1] ?? land) - land
  all.push({ row, way, stop: r.stop, worst: r.worst, rest: Math.max(0, ...rest), before: Math.max(0, ...gaps.filter(g => land === undefined || g[0] + g[1] <= land).map(g => g[1])), sum: rest.reduce((n, g) => n + Math.max(0, g - 34), 0), commit, paint, landings: r.trace.filter(e => e[0] === 'land' || e[0] === 'onway').length, long: `${Math.round(long)}: ${land === undefined ? '' : `${Math.round(from - land)} from land; `}${within(from, from + long).join(' ')}`, })
}
const times = (n, step) => Array.from({ length: n }, (_, i) => () => step(i))
const fit = async () => (await store('p => p.getState().requestFit("house")'), await page.waitForTimeout(150))
const set = async w => {
  const flip = on => page.evaluate(on => import('/src/plancanvas/switch.ts').then(m => m.setPlanCanvas(on)), on)
  await flip(false)
  await page.waitForTimeout(150)
  await page.evaluate(([w, css]) => {
    window.planTry = w
    const sheet = document.getElementById('speed-left') ?? document.head.appendChild(Object.assign(document.createElement('style'), { id: 'speed-left' }))
    sheet.textContent = css
  }, [w, w.split('+').map(t => CSS[t] ?? '').join('\n')])
  if (w !== 'off') await flip(true)
  way = w
  await page.waitForTimeout(600)
}
const ONE = {
  pan: async () => {
    await watched('pan', [...times(30, i => mouse.move(mx + (i + 1) * 8, my + (i + 1) * 2)), () => mouse.up({ button: 'middle' })], async () => {
      await mouse.move(mx, my)
      await mouse.down({ button: 'middle' })
    })
    await fit()
  },
  wheel: async () => (await watched('wheel', times(20, () => mouse.wheel(6, 3)), () => mouse.move(mx, my)), await fit()),
  long: async () => (await watched('long', times(40, i => mouse.wheel(i < 20 ? 90 : -90, 0)), () => mouse.move(mx, my)), await fit()),
  pinch: async () => {
    await watched('pinch', times(20, i => mouse.wheel(0, i < 10 ? -20 : 20)), async () => (await mouse.move(mx, my), await keyboard.down('Control')))
    await keyboard.up('Control')
    await fit()
  },
}
const each = async work => {
  for (let n = 0; n < ROUNDS; n++)
    for (const w of n % 2 ? [...WAYS].reverse() : WAYS) {
      await set(w)
      await work()
    }
}
await each(async () => {
  // Once before it counts: canvases just put on the page are made as they are first moved.
  for (let i = 0; i < 6; i++) await mouse.wheel(6, 3)
  await page.waitForTimeout(900)
  await fit()
  for (let i = 0; i < 2; i++) for (const r of ROWS) await ONE[r]?.()
})
if (ROWS.includes('house')) {
  await page.evaluate(() => (location.hash = '#/design/ground?view=plan'))
  await page.waitForTimeout(2500)
  await each(async () => {
    for (let k = 0; k < 2; k++) {
      await store("p => p.getState().setTool('move')")
      await mouse.move(mx, my)
      await mouse.down()
      for (let i = 0; i < 8; i++) await mouse.move(mx + (i + 1) * 10, my + i)
      await watched('house let go', [() => mouse.up()])
      await watched('house undo', [() => keyboard.press('ControlOrMeta+z')])
    }
  })
}
const mid = l => { const s = [...l].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2 }
const R = Math.round
for (const row of new Set(all.map(r => r.row))) {
  console.log(`\n== ${row}\n${'way'.padEnd(26)} longest stop (all)              at rest  before it  over-34 sum  commit  painting  landings`)
  for (const w of WAYS) {
    const of = all.filter(r => r.row === row && r.way === w)
    const m = k => String(R(mid(of.map(r => r[k])))).padStart(7)
    console.log(`${w.padEnd(26)} ${m('stop')} (${of.map(r => R(r.stop)).sort((a, b) => a - b).join(' ')})`.padEnd(66), m('rest'), m('before'), m('sum'), m('commit'), m('paint'), m('landings'))
  }
}
for (const w of WAYS) for (const row of new Set(all.map(r => r.row))) for (const r of all.filter(r => r.row === row && r.way === w).slice(0, 3)) console.log(`LONG ${w} ${row} ${r.long}`)
await browser.close()
