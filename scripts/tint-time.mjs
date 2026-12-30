// Temporary: what the tint takes to paint on the canvas. (Not for keeping.)
const pw = await import(process.env.PLAYWRIGHT ?? 'playwright')
const engine = process.argv[3] ?? 'webkit'
const b = await (pw[engine] ?? pw.default[engine]).launch(); const page = await b.newPage({ viewport:{width:1728,height:1000}, deviceScaleFactor:2 })
await page.addInitScript(() => localStorage.setItem('plan-canvas', 'on'))
await page.route('**/plancanvas/paint.ts*', async r => { const res = await r.fetch(); let t = await res.text()
  t = t.replace('const one = (m, was) => {', 'const one = (m, was) => { if (window.skip && window.skip(m)) return;'); if (!t.includes('window.skip(m)')) console.log('no patch'); await r.fulfill({ response: res, body: t }) })
await page.goto(process.argv[2]); await page.getByText('Open an example').first().click(); await page.waitForTimeout(4000)
await page.evaluate(() => location.hash = '#/design/plan?view=plan'); await page.waitForTimeout(3000)
console.log(await page.evaluate(async () => { const m = await import('/src/plancanvas/sheet.ts'); const c = document.querySelector('.plan-canvas.ground'); const x = c.getContext('2d')
  const run = () => { m.paintSheets(); x.getImageData(0,0,1,1); const t = performance.now(); for (let i=0;i<5;i++){ m.paintSheets(); x.getImageData(0,0,1,1) } return ((performance.now()-t)/5).toFixed(0) }
  const out = { all: run() }
  let n = {}; window.skip = m => { const k = m.t + '.' + (m.cls ?? '') + (m.clip ? ' clip ' + m.clip : ''); n[k] = (n[k] ?? 0) + 1; return false }; m.paintSheets(); 
  const F = { 'no hatch': m => /^ground-is/.test(m.clip ?? ''), 'no fills': m => m.t === 'path' && /#7a5fb0|#a3861f/.test(m.paint?.fill ?? ''), 'no meets': m => /ground-meets/.test(m.cls ?? ''), 'only first step': m => /^ground-near-[1-9]/.test(m.clip ?? ''), 'no tint': m => m.cls === 'ground-overlay' }
  const counts = n; for (const k in F) { window.skip = F[k]; out[k] = run() }
  return JSON.stringify(out) }))
await b.close()
