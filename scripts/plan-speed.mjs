#!/usr/bin/env node
// How long a browser takes to draw the plan, two ways, on the example, in the browser named. Meant for
// WebKit on a Mac, the engine Safari and the Mac app draw with, which is far slower at some things than Chrome.
//
//   layers  one frame of the plan, layer by layer: the app's own drawing test (Help › Speed, src/speed/drawTest.ts)
//   moves   a pan, moving the pointer, drawing, dragging, an edit, undo and redo, made with a real pointer
//           and keys one step at a time: how often the plan was worked out, how much of the plan drawing
//           and the top sheet changed, and how long each step took to show (src/speed/planWork.ts). The
//           counts are the same from run to run and computer to computer (a drag's within a few, for what
//           waits on a timer); the times are not.
//
//   npx vite --host 127.0.0.1 --port 5400 --strictPort &
//   PLAYWRIGHT=/path/to/playwright/index.mjs node scripts/plan-speed.mjs http://127.0.0.1:5400/ webkit [limit ms] [--moves | --layers] [--json file]
//
// Needs a dev server (it reaches into the app's own modules). With a limit, exits 1 when a dot moving
// in the plan drawing takes longer than that.

import { writeFileSync } from 'node:fs'

const flags = process.argv.slice(2)
const jsonAt = flags.indexOf('--json')
const jsonFile = jsonAt < 0 ? null : flags.splice(jsonAt, 2)[1]
const only = ['--moves', '--layers'].find(f => flags.includes(f))
const [base = 'http://127.0.0.1:5173/', engine = 'webkit', limit] = flags.filter(f => !f.startsWith('--'))
const playwright = await import(process.env.PLAYWRIGHT ?? 'playwright')
const browser = await (playwright[engine] ?? playwright.default[engine]).launch()
const page = await browser.newPage({ viewport: { width: 1728, height: 1000 }, deviceScaleFactor: 2 })
await page.goto(base)
await page.getByText('Open an example').first().click()
await page.waitForTimeout(3000)

const out = { engine, layers: {}, moves: [] }
let slow = false
for (const [name, hash] of only === '--moves' ? [] : [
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
  out.layers[name] = { facts, rows }
  const dot = rows.find(r => r.label === 'A dot moving in the plan drawing')
  if (limit && (!dot || dot.ms > Number(limit))) slow = true
}

// ---- The moves ----
if (only !== '--layers') {
  /** Do one action a step at a time, each shown before the next, and count what it cost. */
  const watched = async (label, steps, before, after) => {
    await before?.()
    await page.waitForTimeout(1200)
    await page.evaluate(async () => {
      const { watchPlan } = await import('/src/speed/planWork.ts')
      window.planWatch = watchPlan()
    })
    for (const step of steps) {
      await page.evaluate(() => window.planWatch.begin())
      await step()
      await page.evaluate(() => window.planWatch.end())
    }
    out.moves.push(await page.evaluate(l => window.planWatch.done(l), label))
    await after?.()
  }
  const times = (n, step) => Array.from({ length: n }, (_, i) => () => step(i))
  const store = fn => page.evaluate(`import('/src/plan/store.ts').then(m => (${fn})(m.usePlan))`)
  const tool = name => store(`p => p.getState().setTool('${name}')`)
  const { mouse, keyboard } = page
  const go = async hash => {
    await page.evaluate(h => (location.hash = h), hash)
    await page.waitForTimeout(2500)
  }

  await page.evaluate(() => import('/src/speed/readout.ts').then(m => m.setReadout(true)))
  await go('#/design/plan?view=plan')
  await tool('select')
  const box = await page.locator('.plan-editor').boundingBox()
  const [mx, my] = [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)]
  // Over the house and back, 8 px a step.
  const sweep = i => mouse.move(mx - 120 + i * 8, my + (i % 5) * 6)

  await watched('Pan (30 steps of 8 px, and let go)', [...times(30, i => mouse.move(mx + (i + 1) * 8, my + (i + 1) * 2)), () => mouse.up({ button: 'middle' })], async () => {
    await mouse.move(mx, my)
    await mouse.down({ button: 'middle' })
  })
  await store('p => p.getState().requestFit("house")')
  await watched('Pan with the wheel (20 notches of a trackpad)', times(20, () => mouse.wheel(6, 3)), () => mouse.move(mx, my))
  await store('p => p.getState().requestFit("house")')

  await watched('Pointer over the plan, Select', times(30, sweep))
  await watched('Pointer over the plan, Wall tool', times(30, sweep), () => tool('wall'))
  await watched('A wall being drawn (30 moves)', times(30, sweep), () => mouse.click(mx - 160, my))
  await keyboard.press('Escape')
  await tool('select')
  await store('p => p.getState().requestFit("house")')
  await page.waitForTimeout(800)

  // A wall to drag and nudge: the first a click finds going right from the middle.
  const isWall = () => store('p => p.getState().selection?.type === "wall" && !p.getState().plan.walls.find(w => w.id === p.getState().selection.id).kind.startsWith("retaining")')
  let at = null
  for (let x = mx; x < box.x + box.width - 40 && !at; x += 3) {
    await mouse.click(x, my)
    if (await isWall()) at = x
    // Not so soon that two clicks make a double click.
    await page.waitForTimeout(at ? 0 : 60)
  }
  if (!at) throw new Error('No wall found to drag.')
  await watched('A wall dragged (20 steps of 4 px)', times(20, i => mouse.move(at + (i + 1) * 4, my)), async () => {
    await mouse.move(at, my)
    await mouse.down()
  })
  await watched('… let go', [() => mouse.up()])
  await watched('Undo it', [() => keyboard.press('ControlOrMeta+z')])
  await watched('A wall nudged with an arrow key (5 edits)', times(5, () => keyboard.press('ArrowRight')))
  // The nudges are one step of the history: undone and redone turn about, and undone at the end.
  await watched('Undo and redo it, turn about (9)', times(9, i => keyboard.press(i % 2 ? 'ControlOrMeta+Shift+z' : 'ControlOrMeta+z')))

  await go('#/design/ground?view=plan')
  await watched('The house moved on the block (20 steps of 4 px)', times(20, i => mouse.move(mx + (i + 1) * 4, my + i)), async () => {
    await tool('move')
    await mouse.move(mx, my)
    await mouse.down()
  })
  await watched('… let go', [() => mouse.up()])
  await watched('Undo it', [() => keyboard.press('ControlOrMeta+z')])
  console.log('\nMoves')
  const lines = await page.evaluate(rows => import('/src/speed/planWork.ts').then(m => m.workLines(rows)), out.moves)
  for (const l of lines) console.log(`  ${l}`)
}
if (jsonFile) writeFileSync(jsonFile, JSON.stringify(out, null, 1))
await browser.close()
if (slow) {
  console.error(`\nOver ${limit} ms for a small change in the plan drawing.`)
  process.exit(1)
}
