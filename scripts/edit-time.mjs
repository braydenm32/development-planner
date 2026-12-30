// Temporary: where the time of a let go and an undo goes in this browser. (Not for keeping.)
const [base, engine = 'webkit', way = 'off'] = process.argv.slice(2)
const playwright = await import(process.env.PLAYWRIGHT ?? 'playwright')
const browser = await (playwright[engine] ?? playwright.default[engine]).launch()
const page = await browser.newPage({ viewport: { width: 1728, height: 1000 }, deviceScaleFactor: 2 })
await page.addInitScript(way => {
  localStorage.setItem('plan-canvas', way)
  const spent = (window.spent = {})
  let deep = 0
  const wrap = (o, name, label = name) => {
    const d = Object.getOwnPropertyDescriptor(o, name)
    const was = d.value ?? d.get
    const now = function (...a) {
      if (deep) return was.apply(this, a)
      deep++
      const t = performance.now()
      try { return was.apply(this, a) } finally {
        deep--
        const ms = performance.now() - t
        const from = ms > 0.9 ? (new Error().stack.split('\n').slice(2, 5).map(l => l.replace(/https?:\/\/[^/]+\//, '').replace(/\?[^:]*/, '')).join(' < ')) : ''
        const s = (spent[label] ??= { n: 0, ms: 0, big: {} })
        s.n++; s.ms += ms
        if (from) s.big[from] = (s.big[from] ?? 0) + ms
      }
    }
    Object.defineProperty(o, name, d.value ? { ...d, value: now } : { ...d, get: now })
  }
  wrap(Element.prototype, 'getBoundingClientRect'); wrap(Element.prototype, 'getClientRects')
  wrap(SVGGraphicsElement.prototype, 'getBBox')
  for (const k of ['offsetLeft', 'offsetTop', 'offsetWidth', 'offsetHeight']) wrap(HTMLElement.prototype, k)
  for (const k of ['clientWidth', 'clientHeight', 'scrollHeight', 'scrollWidth', 'scrollTop']) wrap(Element.prototype, k)
  wrap(CSSStyleDeclaration.prototype, 'getPropertyValue')
}, way)
await page.goto(base)
await page.getByText('Open an example').first().click()
await page.waitForTimeout(3000)
await page.evaluate(() => (location.hash = '#/design/plan?view=plan'))
await page.waitForTimeout(3000)
await page.evaluate("import('/src/plan/store.ts').then(m => { const s = m.usePlan.getState(); s.select({ type: 'wall', id: s.plan.walls.find(w => w.kind === 'external').id }) })")
await page.waitForTimeout(500)
await page.keyboard.press('ArrowRight')
await page.waitForTimeout(1500)
const rows = []
for (let i = 0; i < 14; i++) {
  await page.evaluate(() => {
    for (const k in window.spent) delete window.spent[k]
    window.timed = new Promise(done => addEventListener('keydown', e => {
      const t0 = e.timeStamp, heard = performance.now()
      const out = { wait: heard - t0 }
      queueMicrotask(() => {})
      setTimeout(() => (out.task = performance.now() - heard))
      requestAnimationFrame(() => {
        out.frame = performance.now() - heard
        const c = new MessageChannel()
        c.port1.onmessage = () => { out.painted = performance.now() - heard; out.spent = JSON.parse(JSON.stringify(window.spent)); done(out) }
        c.port2.postMessage(0)
      })
    }, { once: true, capture: true }))
  })
  await page.keyboard.press(i % 2 ? 'ControlOrMeta+Shift+z' : 'ControlOrMeta+z')
  rows.push(await page.evaluate(() => window.timed))
  await page.waitForTimeout(1300)
}
const mid = l => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)]
const f = n => (n ?? 0).toFixed(1)
console.log(`Undo and redo in ${engine}, canvas ${way}: from the key heard to the end of its work / the frame's start / painted (ms), middle of ${rows.length - 2}`)
const kept = rows.slice(2)
console.log(`  waited ${f(mid(kept.map(r => r.wait)))}, work ${f(mid(kept.map(r => r.task)))}, frame ${f(mid(kept.map(r => r.frame)))}, painted ${f(mid(kept.map(r => r.painted)))}`)
const names = new Set(kept.flatMap(r => Object.keys(r.spent)))
for (const n of names) {
  const ms = mid(kept.map(r => r.spent[n]?.ms ?? 0))
  if (ms < 0.5) continue
  console.log(`  ${n}: ${mid(kept.map(r => r.spent[n]?.n ?? 0))} times, ${f(ms)} ms`)
  const by = {}
  for (const r of kept) for (const [k, v] of Object.entries(r.spent[n]?.big ?? {})) (by[k] ??= []).push(v)
  for (const [k, v] of Object.entries(by).sort((a, b) => b[1].length * mid(b[1]) - a[1].length * mid(a[1])).slice(0, 5)) console.log(`      ${f(mid(v))} ms in ${v.length}: ${k}`)
}
await browser.close()
