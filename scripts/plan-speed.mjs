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
//   PLAYWRIGHT=/path/to/playwright/index.mjs node scripts/plan-speed.mjs http://127.0.0.1:5400/ webkit [limit ms] [--moves | --layers | --compare] [--canvas | --svg] [--json file]
//
// --canvas  with the plan from the block up to the roofs on canvases under the plan drawing (src/plancanvas)
// --svg     with all of it in the plan drawing; without either, as the app has it
//
// --compare  only the pans, drags, edits and undos, seven times each (TURNS=3: three) with the canvas off and on, turn about in
//            the one page, so a busy moment falls on both; the middle one of each is what counts
//
// Needs a dev server (it reaches into the app's own modules), and one with React as the app is built with
// it: NODE_ENV=production npx vite --mode production …. A plain dev server's React checks itself as it
// goes, which is more than half the time of an edit. With a limit, exits 1 when a dot moving in the plan
// drawing takes longer than that; and always when something dragged didn't move.

import { writeFileSync } from 'node:fs'

const flags = process.argv.slice(2)
const jsonAt = flags.indexOf('--json')
const jsonFile = jsonAt < 0 ? null : flags.splice(jsonAt, 2)[1]
const canvas = flags.includes('--canvas') ? 'on' : flags.includes('--svg') ? 'off' : null
const only = ['--moves', '--layers', '--compare'].find(f => flags.includes(f))
const [base = 'http://127.0.0.1:5173/', engine = 'webkit', limit] = flags.filter(f => !f.startsWith('--'))
const playwright = await import(process.env.PLAYWRIGHT ?? 'playwright')
const browser = await (playwright[engine] ?? playwright.default[engine]).launch()
const page = await browser.newPage({ viewport: { width: 1728, height: 1000 }, deviceScaleFactor: 2 })
if (canvas) await page.addInitScript(way => localStorage.setItem('plan-canvas', way), canvas)
// What the page hears while something is dragged: a browser that takes a press for the start of its own
// drag (of selected words, a picture) says so, and then stops telling of the pointer.
await page.addInitScript(() => {
  const forget = () => (window.planHeard = {})
  forget()
  addEventListener('pointerdown', e => {
    forget()
    window.planHeard.words = String(getSelection() ?? '').length
    window.planHeard.pressed = `${e.target.nodeName}.${e.target.getAttribute?.('class') ?? ''}`
  }, true)
  for (const t of ['pointermove', 'pointercancel', 'selectstart', 'dragstart', 'dragend', 'pointerup'])
    addEventListener(t, e => {
      window.planHeard[t] = (window.planHeard[t] ?? 0) + 1
      if (t === 'dragstart') window.planHeard.picked = `${e.target.nodeName} ${e.target.className?.baseVal ?? e.target.className ?? (e.target.data ?? '').slice(0, 20)}, ${[...(e.dataTransfer?.types ?? [])].join(' ')}`
    }, true)
})
await page.goto(base)
await page.getByText('Open an example').first().click()
await page.waitForTimeout(3000)
const onCanvas = await page.evaluate(() => import('/src/plancanvas/switch.ts').then(m => m.isOnCanvas()))
console.log(`The ground and the house are ${onCanvas ? 'on canvases' : 'in the plan drawing'}.`)

const out = { engine, canvas: onCanvas, layers: {}, moves: [] }
let slow = false
/** What was dragged and didn't move. */
const stuck = []
for (const [name, hash] of only && only !== '--layers' ? [] : [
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
  const compare = only === '--compare'
  let way = null
  let of = ''
  const watched = async (label, steps, before, after) => {
    await before?.()
    await page.waitForTimeout(compare ? 700 : 1200)
    if (!/^(…|Undo it$)/.test(label)) of = label
    await page.evaluate(async () => {
      const { watchPlan } = await import('/src/speed/planWork.ts')
      window.planWatch = watchPlan()
    })
    for (const step of steps) {
      await page.evaluate(() => window.planWatch.begin())
      await step()
      await page.evaluate(() => window.planWatch.end())
    }
    out.moves.push({ ...(await page.evaluate(l => window.planWatch.done(l), label)), of, way })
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

  const TURNS = Number(process.env.TURNS ?? 7)
  /**
   * The ways compared. `bare` and `noWords` are the canvas with what is left in the plan drawing (or only
   * its words) not painted: the most that putting words, handles and markers on a canvas too could save.
   */
  const WAYS = (process.env.WAYS ?? 'off,on').split(',')
  const LEFT = {
    bare: '.plan-svg { opacity: 0 !important }',
    noWords: '.plan-svg text { visibility: hidden !important }',
  }
  /** An action done once; or to compare, a few times each with the canvas off and on. */
  const each = async work => {
    if (!compare) return work()
    for (let n = 0; n < TURNS; n++)
      for (const w of n % 2 ? [...WAYS].reverse() : WAYS) {
        await page.evaluate(([on, css]) => {
          const sheet = document.getElementById('speed-left') ?? document.head.appendChild(Object.assign(document.createElement('style'), { id: 'speed-left' }))
          sheet.textContent = css
          return import('/src/plancanvas/switch.ts').then(m => m.setPlanCanvas(on))
        }, [w !== 'off', LEFT[w] ?? ''])
        await page.waitForTimeout(300)
        way = w
        await work()
      }
  }
  await each(async () => {
    await watched('Pan (30 steps of 8 px, and let go)', [...times(30, i => mouse.move(mx + (i + 1) * 8, my + (i + 1) * 2)), () => mouse.up({ button: 'middle' })], async () => {
      await mouse.move(mx, my)
      await mouse.down({ button: 'middle' })
    })
    await store('p => p.getState().requestFit("house")')
    await watched('Pan with the wheel (20 notches of a trackpad)', times(20, () => mouse.wheel(6, 3)), () => mouse.move(mx, my))
    await store('p => p.getState().requestFit("house")')
    // Further than its picture goes, there and back.
    await watched('A long pan with the wheel (40 notches)', times(40, i => mouse.wheel(i < 20 ? 90 : -90, 0)), () => mouse.move(mx, my))
    await store('p => p.getState().requestFit("house")')
    // As Chrome tells of a trackpad's pinch; WebKit's own way goes the same path from there (src/planedit/useGlide.ts).
    await watched('Zoom with a pinch on a trackpad (20 steps in and out)', times(20, i => mouse.wheel(0, i < 10 ? -20 : 20)), async () => {
      await mouse.move(mx, my)
      await keyboard.down('Control')
    }, () => keyboard.up('Control'))
    await store('p => p.getState().requestFit("house")')
  })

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
  if (!compare) {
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
  }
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
  await each(async () => {
    await watched('A wall dragged (20 steps of 4 px)', times(20, i => mouse.move(at + (i + 1) * 4, my)), async () => {
      await mouse.move(at, my)
      await mouse.down()
  })
  await watched('… let go', [() => mouse.up()])
  await watched('Undo it', [() => keyboard.press('ControlOrMeta+z')])
  await watched('A wall nudged with an arrow key (5 edits)', times(5, () => keyboard.press('ArrowRight')))
  // The nudges are one step of the history: undone and redone turn about, and undone at the end.
  await watched('Undo and redo it, turn about (9)', times(9, i => keyboard.press(i % 2 ? 'ControlOrMeta+Shift+z' : 'ControlOrMeta+z')))
  })

  await go('#/design/ground?view=plan')
  await each(async () => {
    await watched('The house moved on the block (20 steps of 4 px)', times(20, i => mouse.move(mx + (i + 1) * 4, my + i)), async () => {
      await tool('move')
      await mouse.move(mx, my)
      await mouse.down()
  })
  await watched('… let go', [() => mouse.up()])
  await watched('Undo it', [() => keyboard.press('ControlOrMeta+z')])
  })
  // ---- Every other kind of drag: 20 steps, let go, and undone. ----
  const handle = '.plan-svg circle.handle'
  /** The middle of the first thing a selector finds on the plan with nothing floating over it (px). */
  const middle = sel =>
    page.evaluate(q => {
      const mids = [...document.querySelectorAll(q)].map(el => el.getBoundingClientRect()).map(r => [r.left + r.width / 2, r.top + r.height / 2])
      return mids.find(([x, y]) => document.elementFromPoint(x, y)?.closest('.plan-svg')) ?? null
    }, sel)
  const dragged = async (what, ready, sel, { fit = 'house', by = i => [(i + 1) * 3, i + 1], hash = '#/design/plan?view=plan' } = {}) => {
    await go(hash)
    await tool('select')
    await store(`p => p.getState().requestFit('${fit}')`)
    await page.waitForTimeout(600)
    await ready()
    // What was picked, to pick again each time.
    await page.evaluate("import('/src/plan/store.ts').then(m => { const { selection, extra } = m.usePlan.getState(); window.planPicked = { selection, extra } })")
    // Where it is, asked with all of it in the drawing: on a canvas a thing need not have a piece there of its own.
    const switched = on => page.evaluate(on => import('/src/plancanvas/switch.ts').then(m => m.setPlanCanvas(on)), on)
    await switched(false)
    await page.waitForTimeout(600)
    const from = await middle(sel)
    await switched(onCanvas)
    if (!from) return console.log(`  (nothing to drag: ${what})`)
    await each(async () => {
      await page.evaluate("import('/src/plan/store.ts').then(m => m.usePlan.setState(window.planPicked))")
      await page.waitForTimeout(600)
      const [x, y] = from
      const was = await page.evaluate("import('/src/plan/store.ts').then(m => m.usePlan.getState().past.length)")
      await watched(`${what} dragged (20 steps)`, times(20, i => mouse.move(x + by(i)[0], y + by(i)[1])), async () => {
        await mouse.move(x, y)
        await mouse.down()
    })
    await watched('… let go', [() => mouse.up()])
    const steps = (await page.evaluate("import('/src/plan/store.ts').then(m => m.usePlan.getState().past.length)")) - was
    if (steps !== 1) {
      console.log(`  (${what}: ${steps} steps on the history; heard ${await page.evaluate(() => JSON.stringify(window.planHeard))})`)
      stuck.push(what)
    }
    await watched('Undo it', [() => keyboard.press('ControlOrMeta+z')])
    await store('p => p.getState().select(null)')
    })
  }
  /** The first of a list on the level showing that passes, picked. */
  const pick = (list, type, test = '() => true') =>
    store(`p => { const s = p.getState(); const x = s.plan.${list}.find(x => (x.level === undefined || x.level === s.activeLevel || '${list}' === 'areas') && (${test})(x, s.plan)); p.getState().select(x ? { type: '${type}', id: x.id } : null) }`)
  const outside = "x => x.kind === 'external'"
  await dragged('A wall’s corner', () => pick('walls', 'wall', outside), handle)
  // SHORT=1: the rows above only, for a quick answer.
  if (!process.env.SHORT) {
    await dragged('A door or window', () => pick('openings', 'opening', "(x, p) => p.walls.find(w => w.id === x.wall)?.level === p.levels[0].id"), '.plan-svg .opening.selected')
    await dragged('A piece of furniture', () => pick('furniture', 'furniture'), '.plan-svg .furniture.selected')
    await dragged('A piece of furniture’s turn handle', () => pick('furniture', 'furniture'), '.plan-svg .turn-handle circle', { by: i => [(i + 1) * 4, (i + 1) * 3] })
    await dragged('A stair', () => pick('stairs', 'stair'), '.plan-svg .stair.selected')
    await dragged('A room’s name', () => pick('rooms', 'room'), '.plan-svg .room-label.selected')
    await dragged('An outdoor area’s corner', () => pick('areas', 'area'), handle, { fit: 'block' })
    await dragged('A roof’s corner', () => pick('roofs', 'roof'), handle)
    await dragged(
      'Four walls and what is in them',
      () => store("p => { const s = p.getState(); const on = x => x.level === s.activeLevel; s.selectMany([...s.plan.walls.filter(w => on(w) && w.kind === 'external').slice(0, 4).map(w => ({ type: 'wall', id: w.id })), ...s.plan.furniture.filter(on).slice(0, 6).map(f => ({ type: 'furniture', id: f.id }))]) }"),
      '.plan-svg .wall.selected',
    )
    await dragged('A retaining wall', () => pick('walls', 'wall', "x => x.kind.startsWith('retaining')"), '.plan-svg .wall.selected')
    const give = json => store(`p => p.getState().commit(pl => ({ ...pl, ...(${json})(pl) }))`)
    await dragged('A sketch line', async () => {
      await give("pl => ({ sketch: [...(pl.sketch ?? []), { id: 'speed-sketch', level: p0(pl), kind: 'line', pts: [[-3, -3], [14, -3]] }] })".replace('p0(pl)', 'pl.levels[0].id'))
      await store("p => p.getState().select({ type: 'sketch', id: 'speed-sketch' })")
    }, '.plan-svg .sketch-line.selected', { fit: 'block' })
    await dragged('A path in the garden', async () => {
      await page.evaluate(async () => {
        const [{ usePlan }, { useSiteStore }, { toSite }] = await Promise.all([import('/src/plan/store.ts'), import('/src/site/store.ts'), import('/src/plan/model.ts')])
        const o = useSiteStore.getState().origin
        const at = q => toSite(q, usePlan.getState().plan.placement, o).map((v, i) => v + o[i])
        usePlan.getState().commit(pl => ({ ...pl, landscape: [...(pl.landscape ?? []), { id: 'speed-path', kind: 'path', pts: [at([-3, -4]), at([12, -4])], width: 1, paving: 'concrete' }] }))
        usePlan.getState().select({ type: 'land', id: 'speed-path' })
      })
    }, '.plan-svg .land-path.selected', { fit: 'block' })
    await dragged('The house’s turn handle', () => tool('move'), '.plan-svg .house-turn circle', { hash: '#/design/ground?view=plan', by: i => [(i + 1) * 6, (i + 1) * 2] })
  }
  if (compare) {
    console.log(`\nCanvas ${WAYS.join(' and ')}: the middle of ${TURNS} (the least to the most), in ms`)
    const mid = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]
    for (const name of new Set(out.moves.map(m => `${m.of}\n${m.label}`))) {
      const cells = [['usual', 'ms'], ['slowest', 'worst'], ['longest stop', 'stop']].map(([word, k]) => {
        const of = WAYS.map(w => {
          const v = out.moves.filter(m => `${m.of}\n${m.label}` === name && m.way === w).map(r => r[k])
          return `${String(mid(v)).padStart(4)} (${Math.min(...v)}–${Math.max(...v)})`.padEnd(16)
        })
        return `${word} ${of.join('')}`
      })
      const [of, label] = name.split('\n')
      console.log(`  ${(of === label ? of : `${of.replace(/ \(.*/, '')} ${label}`).slice(0, 62).padEnd(62)}  ${cells.join('  ')}`)
    }
  } else {
    console.log('\nMoves')
    const lines = await page.evaluate(rows => import('/src/speed/planWork.ts').then(m => m.workLines(rows)), out.moves)
    for (const l of lines) console.log(`  ${l}`)
  }
}
if (jsonFile) writeFileSync(jsonFile, JSON.stringify(out, null, 1))
await browser.close()
if (stuck.length) {
  console.error(`\nDragged, and not moved once: ${stuck.join(', ')}.`)
  process.exitCode = 1
}
if (slow) {
  console.error(`\nOver ${limit} ms for a small change in the plan drawing.`)
  process.exit(1)
}
