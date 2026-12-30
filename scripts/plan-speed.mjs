#!/usr/bin/env node
// How long a browser takes to draw one frame of the plan, layer by layer: the app's own drawing test
// (Help › Speed, src/speed/drawTest.ts) run on the example, in the browser named. Meant for WebKit on a
// Mac, the engine Safari and the Mac app draw with, which is far slower at some things than Chrome.
//
//   npx vite --host 127.0.0.1 --port 5400 --strictPort &
//   PLAYWRIGHT=/path/to/playwright/index.mjs node scripts/plan-speed.mjs http://127.0.0.1:5400/ webkit [limit ms]
//
// Needs a dev server (it reaches into the app's own modules). With a limit, exits 1 when a dot moving
// in the plan drawing takes longer than that.

const [base = 'http://127.0.0.1:5173/', engine = 'webkit', limit] = process.argv.slice(2)
const playwright = await import(process.env.PLAYWRIGHT ?? 'playwright')
const browser = await (playwright[engine] ?? playwright.default[engine]).launch()
const page = await browser.newPage({ viewport: { width: 1728, height: 1000 }, deviceScaleFactor: 2 })
await page.goto(base)
await page.getByText('Open an example').first().click()
await page.waitForTimeout(3000)

let slow = false
for (const [name, hash] of [
  ['Design › Plan', '#/design/plan?view=plan'],
  ['Design › Ground › Cut and fill', '#/design/ground/levelling?view=plan'],
  ['Site › Sun', '#/site/sun?view=plan'],
  ['Site › Existing features', '#/site/features?view=plan'],
]) {
  await page.evaluate(h => (location.hash = h), hash)
  await page.waitForTimeout(3000)
  const { facts, rows, problem, at } = await page.evaluate(async () => {
    const { runDrawTest, useDrawTest } = await import('/src/speed/drawTest.ts')
    await runDrawTest()
    return { ...useDrawTest.getState(), at: location.hash }
  })
  console.log(`\n${name} (${at})`)
  if (problem) console.log(`  ${problem}`)
  for (const f of facts) console.log(`  ${f}`)
  for (const r of rows) console.log(`  ${String(r.ms).padStart(5)} ms usual ${String(r.worst).padStart(5)} ms slowest  ${r.label}`)
  const dot = rows.find(r => r.label === 'A dot moving in the plan drawing')
  if (limit && (!dot || dot.ms > Number(limit))) slow = true
}
await browser.close()
if (slow) {
  console.error(`\nOver ${limit} ms for a small change in the plan drawing.`)
  process.exit(1)
}
