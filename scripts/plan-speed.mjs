#!/usr/bin/env node
// How long a browser takes to draw the plan, two ways, on the example, in the browser named. Meant for
// WebKit on a Mac, the engine Safari and the Mac app draw with, which is far slower at some things than Chrome.
//
//   layers  one frame of the plan, layer by layer: the app's own drawing test (Help › Speed, src/speed/drawTest.ts)
//   moves   a pan, moving the pointer with every tool, drawing with each, dragging, an edit, undo and
//           redo, made with a real pointer and keys one step at a time: how often the plan was worked out, how much of the plan drawing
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

  /** Something of the app's called by its module, in the page. */
  const call = (file, fn) => page.evaluate(`import('/src/${file}').then(m => { (${fn})(m) })`)
  /** The pointer moved over the plan with a tool, and again with `clicks` points of a drawing put down first; then everything as it was. */
  const hovered = async (name, pick, { drawn, clicks = 1, only = false } = {}) => {
    await pick()
    if (!only) await watched(`Pointer over the plan, ${name}`, times(30, sweep))
    if (drawn) {
      for (let i = 0; i < clicks; i++) await mouse.click(mx - 160 + i * 40, my - i * 60)
      await watched(`${drawn} (30 moves)`, times(30, sweep))
      await keyboard.press('Escape')
    }
    await tool('select')
    await page.waitForTimeout(200)
  }
  await hovered('Select', () => tool('select'))
  await hovered('Wall tool', () => tool('wall'), { drawn: 'A wall being drawn' })
  await call('plan/wallFace.ts', "m => m.setWallFace('outside')")
  await hovered('Wall tool by its outside face', () => tool('wall'), { drawn: 'A wall being drawn by its outside face', only: true })
  await call('plan/wallFace.ts', "m => m.setWallFace('centre')")
  await call('plan/wallMode.ts', "m => m.setWallMode('rect')")
  await hovered('Rectangle room', () => tool('wall'), { drawn: 'A rectangle room being drawn' })
  await call('plan/wallMode.ts', "m => m.setWallMode('line')")
  await hovered('Retaining wall tool', () => tool('retaining'), { drawn: 'A retaining wall being drawn' })
  for (const t of ['door', 'window', 'opening', 'garage', 'room', 'note', 'move']) await hovered(`${t[0].toUpperCase()}${t.slice(1)} tool`, () => tool(t))
  await hovered('Area tool', () => tool('area'), { drawn: 'An area being drawn', clicks: 2 })
  await hovered('Roof tool', () => tool('roof'))
  await store("p => p.setState({ roofMode: 'outline' })")
  await hovered('Roof tool, by its outline', () => tool('roof'), { drawn: 'A roof outline being drawn', clicks: 2 })
  await store("p => p.setState({ roofMode: 'building' })")
  await hovered('Stair tool', () => tool('stair'), { drawn: 'A stair being placed' })
  await hovered('Furniture tool', () => tool('furniture'))
  await hovered('Measure tool', () => tool('measure'), { drawn: 'A measurement being made' })
  for (const mode of ['line', 'arc', 'circle', 'curve']) {
    await call('sketch/store.ts', `m => m.useSketch.setState({ mode: '${mode}' })`)
    await hovered('Sketch tool', () => tool('sketch'), { drawn: `A sketch ${mode} being drawn`, only: mode !== 'line' })
  }
  await call('sketch/store.ts', "m => m.useSketch.setState({ mode: 'line' })")
  for (const [t, what] of [['path', 'A path'], ['steps', 'Steps'], ['bed', 'A garden bed'], ['fence', 'A fence']]) await hovered(`${t[0].toUpperCase()}${t.slice(1)} tool`, () => tool(t), { drawn: `${what} being drawn` })
  await hovered('picking a height line for a floor', () => call('flow/store.ts', 'm => m.startContourPick()'))
  await keyboard.press('Escape')

  await call('plan/retainingSession.ts', "async m => m.startSidePick((await import('/src/plan/store.ts')).usePlan.getState().plan.walls[0].id)")
  await hovered('picking the side the earth is on', () => {})
  await keyboard.press('Escape')
  // A piece picked with the Furniture tool out: its gaps to the walls give way to the next piece's.
  await hovered('Furniture tool, a piece picked', async () => {
    await tool('furniture')
    await store("p => p.getState().select({ type: 'furniture', id: p.getState().plan.furniture.find(f => f.level === p.getState().activeLevel).id })")
  })
  await store('p => p.getState().select(null)')

  await go('#/design/sections?view=plan')
  await hovered('Section line', () => call('sections/store.ts', 'm => m.startSectionLine()'), { drawn: 'A section line being drawn' })
  await keyboard.press('Escape')
  await go('#/design/ground/levelling?view=plan')
  await hovered('Grading brush', () => call('grading/store.ts', "m => { m.beginBrush('cut'); m.setBrushLevel(80) }"))
  await hovered('Grading brush picking a level', () => call('grading/store.ts', 'm => m.startLevelPick()'))
  await call('grading/store.ts', 'm => m.stopBrush()')
  await go('#/site/features?view=plan')
  const trace = (type, geom) => call('site/store.ts', `m => m.useSiteStore.getState().setTool({ kind: 'trace', type: '${type}', geom: '${geom}' })`)
  await hovered('Existing feature traced', () => trace('fence', 'line'), { drawn: 'A fence that is there being traced' })
  await call('site/store.ts', 'm => m.useSiteStore.getState().setTool(null)')
  // A drawing laid under the plan, being lined up: its first point waits for the place on the survey it goes to.
  const lineUp = pairs =>
    call(
      'site/store.ts',
      `m => {
        const s = m.useSiteStore.getState()
        const id = 'speed-drawing'
        const [e, n] = s.origin
        const start = [0.1, 0, 0, 0.1, e, n]
        const drawing = { id, name: 'Drawing', kind: 'image', page: 1, width: 200, height: 150, pxPerUnit: 1, scale: null, transform: start, aligned: false, opacity: 0.6, visible: true, locked: false, include: false, vector: false, added: [] }
        const src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="150"><path d="M5 5H195V145H5Z" fill="none" stroke="red"/></svg>')
        m.useSiteStore.setState({ data: { ...s.data, overlays: [drawing] }, images: { [id]: src } })
        s.setTool({ kind: 'align', overlay: id, pairs: ${pairs}, start, keepScale: false })
      }`,
    )
  await hovered('a drawing to line up', () => lineUp('[]'))
  await watched('A drawing being lined up (30 moves)', times(30, sweep), () => lineUp('[{ from: [100, 75] }]'))
  await call('site/store.ts', 'm => { m.useSiteStore.getState().setTool(null); m.useSiteStore.setState({ data: { ...m.useSiteStore.getState().data, overlays: [] } }) }')
  await go('#/review/checks?view=plan')
  await hovered('Select on Review', () => tool('select'))
  await go('#/design/plan?view=plan')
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
