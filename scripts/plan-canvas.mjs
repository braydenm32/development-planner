#!/usr/bin/env node
// Whether the plan looks the same drawn on canvases as drawn as SVG (src/plancanvas), by comparing
// pictures of the page: a card with every kind of mark, the setback guide, and then the plan with
// everything its canvases have on them (from the block up to the roofs) on made-up blocks, a phone
// and a shared view, each with the switch off and on. First it puts faults in the card, and stops if
// the comparing doesn't notice them. With each picture of the plan it also asks what is under the
// pointer all over it (its cursor, its tip, whether it answers a press itself) and which labels are
// hidden for want of room: those must be the same to the last one.
//
//   npx vite --host 127.0.0.1 --port 5400 --strictPort &
//   PLAYWRIGHT=/path/to/playwright/index.mjs node scripts/plan-canvas.mjs http://127.0.0.1:5400/ [chromium] [--shots folder] [--only card | example | sketch | spots | corner | phone | shared]
//
// Needs a dev server (it reaches into the app's own modules), with the fonts it serves. The two are
// never the same to the last pixel: a canvas and an SVG smooth an edge a little differently. So a
// pixel counts as different only when nothing within one pixel of it, in the other picture, comes near
// its colour, or when it lies in a plain patch of colour in both and the two colours aren't the same (by
// more than 6 of 255: a faint tint laid in ten layers, or in one go, is rounded that differently).
// Exits 1 when more than a few are.

import { mkdirSync, writeFileSync } from 'node:fs'

const args = process.argv.slice(2)
const at = args.indexOf('--shots')
const shots = at < 0 ? null : args.splice(at, 2)[1]
const onlyAt = args.indexOf('--only')
const only = onlyAt < 0 ? null : args.splice(onlyAt, 2)[1]
const [base = 'http://127.0.0.1:5173/', engine = 'chromium'] = args
if (shots) mkdirSync(shots, { recursive: true })
const playwright = await import(process.env.PLAYWRIGHT ?? 'playwright')
const browser = await (playwright[engine] ?? playwright.default[engine]).launch()

/** Pixels allowed to differ, of every million with something drawn on them. */
const ALLOWED = 300

/** Compare two PNGs in the page: how many pixels are drawn on, and how many differ; with a picture of where. */
const compare = (page, a, b) =>
  page.evaluate(
    async ([a, b]) => {
      const read = async s => {
        const img = new Image()
        img.src = `data:image/png;base64,${s}`
        await img.decode()
        const c = new OffscreenCanvas(img.width, img.height).getContext('2d')
        c.drawImage(img, 0, 0)
        return c.getImageData(0, 0, img.width, img.height)
      }
      const [A, B] = [await read(a), await read(b)]
      const { width: w, height: h } = A
      if (w !== B.width || h !== B.height) return { far: Infinity, drawn: 1 }
      const off = (P, i, Q, j) => Math.max(Math.abs(P[i] - Q[j]), Math.abs(P[i + 1] - Q[j + 1]), Math.abs(P[i + 2] - Q[j + 2]))
      const nearest = (P, Q, x, y) => {
        const i = (y * w + x) * 4
        let best = off(P, i, Q, i)
        for (let dy = -1; dy <= 1 && best > 48; dy++)
          for (let dx = -1; dx <= 1; dx++) if (x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < h) best = Math.min(best, off(P, i, Q, ((y + dy) * w + x + dx) * 4))
        return best
      }
      /** Whether everything round a pixel is its own colour: no edge is near. */
      const plainPatch = (P, x, y) => {
        if (!x || !y || x === w - 1 || y === h - 1) return false
        const i = (y * w + x) * 4
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (off(P, i, P, ((y + dy) * w + x + dx) * 4) > 3) return false
        return true
      }
      const paper = [...A.data.slice(0, 4)]
      const map = new OffscreenCanvas(w, h).getContext('2d')
      const out = map.createImageData(w, h)
      let [far, drawn] = [0, 0]
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4
          if (off(A.data, i, paper, 0) > 8 || off(B.data, i, paper, 0) > 8) drawn++
          const plain = off(A.data, i, B.data, i)
          const n = plain <= 48 ? (plain > 6 && plainPatch(A.data, x, y) && plainPatch(B.data, x, y) ? 255 : 0) : Math.max(nearest(A.data, B.data, x, y), nearest(B.data, A.data, x, y))
          if (n > 48) far++
          out.data.set(n > 48 ? [220, 0, 0, 255] : [255 - plain, 255 - plain, 255 - plain, 255], i)
        }
      map.putImageData(out, 0, 0)
      const png = new Uint8Array(await (await map.canvas.convertToBlob()).arrayBuffer())
      return { far, drawn, map: btoa(png.reduce((s, c) => s + String.fromCharCode(c), '')) }
    },
    [a.toString('base64'), b.toString('base64')],
  )

let bad = 0
const report = (name, r, a, b, known) => {
  const share = Math.round((r.far / Math.max(1, r.drawn)) * 1e6)
  const ok = share <= ALLOWED && r.drawn > 100
  if (!ok && !known) bad++
  console.log(`${ok ? 'same     ' : known ? 'known    ' : 'DIFFERENT'}  ${name}: ${r.far} of ${r.drawn} pixels drawn on differ${known && !ok ? ` (${known})` : ''}`)
  if (shots) for (const [what, png] of [['svg', a], ['canvas', b], ['where', Buffer.from(r.map ?? '', 'base64')]]) writeFileSync(`${shots}/${name.replace(/[^\w]+/g, '-')}-${what}.png`, png)
}

for (const dpr of !only || only === 'card' ? [1, 2] : []) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: dpr })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  const canvasOn = on => page.evaluate(on => import('/src/plancanvas/switch.ts').then(m => m.setPlanCanvas(on)), on)
  await page.goto(base)
  await page.getByText('Open an example').first().click()
  await page.waitForTimeout(3000)
  await page.evaluate(() => (location.hash = '#/design/plan?view=plan'))
  await page.waitForTimeout(2000)

  // ---- The card ----
  await page.evaluate(() => import('/src/plancanvas/testCard.tsx').then(m => (window.card = m.showCard(document.querySelector('.app-shell')))))
  // Its type is in before it is looked at.
  await page.evaluate(() => Promise.all([400, 500, 600, 700].map(w => document.fonts.load(`${w} 12px "IBM Plex Sans"`))))
  const card = async (on, fault = null) => {
    await canvasOn(on)
    await page.evaluate(f => window.card(f), fault)
    await page.waitForTimeout(250)
    return page.locator('#plan-canvas-card').screenshot()
  }
  const svg = await card(false)
  for (const fault of await page.evaluate(() => import('/src/plancanvas/testCard.tsx').then(m => m.cardFaults))) {
    const r = await compare(page, svg, await card(true, fault))
    const noticed = (r.far / r.drawn) * 1e6 > ALLOWED
    console.log(`${noticed ? 'noticed  ' : 'MISSED   '}  ${fault} at ${dpr}x: ${r.far}`)
    if (noticed) continue
    bad++
  }
  const onCanvas = await card(true)
  report(`card at ${dpr}x`, await compare(page, svg, onCanvas), svg, onCanvas)
  await page.evaluate(() => document.getElementById('plan-canvas-card').remove())

  // ---- The setback guide, as walls are drawn past a setback and the boundary ----
  await page.evaluate(() => import('/src/plan/store.ts').then(m => m.usePlan.getState().requestFit('block')))
  await page.waitForTimeout(1200)
  await page.evaluate(() => import('/src/plan/store.ts').then(m => m.usePlan.getState().setTool('wall')))
  const plan = page.locator('.plan-editor')
  const box = await plan.boundingBox()
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  await page.mouse.click(x, y)
  /** The plan both ways: `pose` gets it there each time, with the switch already as it will be. */
  const both = async (name, pose = async () => {}, after = async () => {}, order = [false, true]) => {
    const pics = {}
    for (const on of order) {
      await canvasOn(on)
      await pose()
      await page.waitForTimeout(250)
      const held = await page.evaluate(() => [...document.querySelectorAll('.plan-editor > canvas.plan-canvas')].filter(c => c.width > 1).length)
      // The ground's, its tint's and the house's: the guide is always SVG, over them.
      if (held !== (on ? 3 : 0)) throw new Error(`${name}: ${held} canvases drawn on with the switch ${on ? 'on' : 'off'}.`)
      pics[on] = await plan.screenshot()
      await after()
    }
    await canvasOn(false)
    report(`${name} at ${dpr}x`, await compare(page, pics.false, pics.true), pics.false, pics.true)
  }
  // Up past the block's top side, clear of the buttons over the plan.
  const past = [x + 60, y - box.height * 0.36]
  await page.mouse.move(...past)
  await both('setback guide')
  // Mid-pan, when canvas and drawing are moved as pictures, from the same fit each time.
  await both(
    'setback guide mid-pan',
    async () => {
      await page.evaluate(() => import('/src/plan/store.ts').then(m => m.usePlan.getState().requestFit('block')))
      await page.waitForTimeout(600)
      await page.mouse.move(...past)
      await page.mouse.down({ button: 'middle' })
      await page.mouse.move(past[0] + 50, past[1] + 40, { steps: 3 })
    },
    async () => {
      await page.mouse.up({ button: 'middle' })
    },
  )
  // A smaller window: the sheet made afresh. The canvas goes first, still on from before the change.
  await canvasOn(true)
  await page.setViewportSize({ width: 800, height: 760 })
  await page.waitForTimeout(900)
  await both('setback guide in a smaller window', undefined, undefined, [true, false])
  if (errors.length) {
    bad++
    console.error(errors.join('\n'))
  }
  await page.close()
}

// ---- The plan from the block up to the roofs ----

/** Run a function in the page with the app's modules by name: `use('plan/store')`. */
const inPage = (page, fn, arg) => page.evaluate(`(async arg => { const use = f => import('/src/' + f + (/\\.tsx?$/.test(f) ? '' : '.ts')); return await (${fn})(use, arg) })(${JSON.stringify(arg ?? null)})`)

/** What the pointer finds all over the plan, and the labels hidden for want of room. */
const answers = page =>
  page.evaluate(() => {
    const plan = document.querySelector('.plan-editor')
    const box = plan.getBoundingClientRect()
    const svg = plan.querySelector(':scope > .plan-svg')
    const out = {}
    for (let y = 6; y < box.height; y += 9)
      for (let x = 6; x < box.width; x += 9) {
        const el = document.elementFromPoint(box.left + x, box.top + y)
        if (!el || !svg.contains(el)) continue
        let tip = ''
        let press = false
        for (let e = el; e && e !== svg; e = e.parentElement) {
          tip ||= [...e.children].find(c => c.tagName === 'title')?.textContent ?? ''
          press ||= !!e[Object.keys(e).find(k => k.startsWith('__reactProps$'))]?.onPointerDown
        }
        const says = `${getComputedStyle(el).cursor}${tip && ` "${tip}"`}${press ? ' answers a press' : ''}`
        out[`${x},${y}`] = says
      }
    const hidden = [...svg.querySelectorAll('.crowded')].map(e => e.textContent).sort()
    return { out, hidden }
  })

const HOUSE = {
  version: 1,
  levels: [
    { id: 'g', name: 'Ground floor', elevation: 0, height: 2.7, floorType: 'piers' },
    { id: 'u', name: 'Upper floor', elevation: 3, height: 2.7, floorType: 'framed' },
  ],
  walls: [
    ...[['s', [0, 0], [10, 0]], ['e', [10, 0], [10, 7]], ['n', [10, 7], [0, 7]], ['w', [0, 7], [0, 0]]].flatMap(([id, a, b]) => [
      { id, level: 'g', a, b, thickness: 0.27, kind: 'external' },
      { id: `u${id}`, level: 'u', a: [a[0] ? 8 : 1, a[1]], b: [b[0] ? 8 : 1, b[1]], thickness: 0.27, kind: 'external' },
    ]),
    { id: 'm', level: 'g', a: [5, 0], b: [5, 7], thickness: 0.09, kind: 'internal' },
    { id: 'rw', level: 'g', a: [-3, 9], b: [13, 9], thickness: 0.2, kind: 'retaining', retain: { high: 'left', lowLevel: 'pad', lowBench: 1.5 } },
  ],
  openings: [],
  rooms: [{ id: 'r1', level: 'g', name: 'Living', at: [2.5, 3.5] }, { id: 'r2', level: 'g', name: 'Kitchen', at: [7.5, 3.5] }, { id: 'r3', level: 'u', name: 'Bedroom', at: [4, 3.5] }],
  areas: [
    { id: 'drive', level: 'g', name: 'Driveway', kind: 'driveway', top: 0, pts: [[0.6, -0.2], [4, -0.2], [4, -6], [0.6, -6]] },
    { id: 'deck', level: 'g', name: 'Deck beside the kitchen and the dining room', kind: 'deck', top: 0, pts: [[10.15, 1], [13, 1], [13, 5], [10.15, 5]] },
    { id: 'lawn', level: 'g', site: true, name: 'Side lawn', kind: 'garden', rl: 99.5, pts: [[-5, 0], [-2, 0], [-2, 6], [-5, 6]] },
  ],
  roofs: [],
  stairs: [{ id: 'st', level: 'g', at: [6, 1], angle: 90, width: 1, base: 0, rise: 3, going: 0.25, shape: 'straight', turn: 'left', toLevel: 'u' }],
  furniture: [],
}

/** Ready for pictures: nothing is fetched from outside but a made-up aerial photo, each tile saying which it is. */
async function opened({ size = { width: 1440, height: 900 }, dpr = 2, device } = {}) {
  const { defaultBrowserType: _, ...phone } = device ? (playwright.devices ?? playwright.default.devices)[device] : {}
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: dpr, ...phone })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route(/NSW_Imagery/, r => {
    const [x, y] = r.request().url().split('/').slice(-2).map(Number)
    const body = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="hsl(${(x * 40 + y * 70) % 360} 30% 60%)"/><path d="M0 0L256 256M128 0V256M0 60H256" stroke="#345" stroke-width="3"/><circle cx="70" cy="180" r="40" fill="#7a5"/></svg>`
    return r.fulfill({ status: 200, contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body })
  })
  await page.goto(base)
  await page.waitForTimeout(800)
  return { page, errors, context }
}

/**
 * The plan both ways. `change` is made with the switch on, so a canvas that didn't hear of it would show;
 * the same is then drawn as SVG. With `undo` (a drag, which the switch isn't turned in the middle of) it
 * is taken back and made again. `known` says what is known to differ in this one, which then only has to
 * answer the same.
 */
async function pair(page, name, change = async () => {}, { rest = 700, undo, known } = {}) {
  await inPage(page, "async use => (await use('plancanvas/switch')).setPlanCanvas(true)")
  await change()
  await page.waitForTimeout(rest)
  const seen = {}
  const pics = {}
  for (const on of [true, false]) {
    if (!on) await undo?.()
    await inPage(page, "async (use, on) => (await use('plancanvas/switch')).setPlanCanvas(on)", on)
    if (!on && undo) {
      await page.waitForTimeout(600)
      await change()
    }
    await page.waitForTimeout(450)
    const sheet = await page.evaluate(() => document.querySelector('.plan-editor > canvas.ground')?.width ?? 0)
    if (sheet > 1 !== on) throw new Error(`${name}: the ground's canvas is ${sheet} wide with the switch ${on ? 'on' : 'off'}.`)
    pics[on] = await page.locator('.plan-editor').screenshot()
    seen[on] = await answers(page)
  }
  report(name, await compare(page, pics.false, pics.true), pics.false, pics.true, known)
  const [a, b] = [seen.false, seen.true]
  const other = [...new Set([...Object.keys(a.out), ...Object.keys(b.out)])].filter(k => a.out[k] !== b.out[k])
  if (other.length) {
    bad++
    console.log(`OTHERWISE  ${name}: ${other.length} of ${Object.keys(a.out).length} places on the plan answer otherwise, as at ${other[0]}: ${a.out[other[0]]} / ${b.out[other[0]]}`)
  }
  if (JSON.stringify(a.hidden) !== JSON.stringify(b.hidden)) {
    bad++
    console.log(`OTHERWISE  ${name}: labels hidden: ${a.hidden} / ${b.hidden}`)
  }
}

/** The example, without the note that says so, which would go in its own time. */
async function example(page) {
  await page.getByText('Open an example').first().click()
  await page.waitForTimeout(3000)
  await inPage(page, "async use => (await use('safety/store')).useSafety.setState({ toast: null })")
}
const go = async (page, hash) => {
  await page.evaluate(h => (location.hash = h), hash)
  await page.waitForTimeout(1500)
}
const plan = (page, fn, arg) => inPage(page, `async (use, arg) => { const { usePlan } = await use('plan/store'); return (${fn})(usePlan, arg) }`, arg)
const fit = (page, on = 'house') => plan(page, '(p, on) => p.getState().requestFit(on)', on)

/** The house put on the open block, with its middle at a share of the block across and up it. */
const withHouse = (page, more = {}, [x, y] = [0.35, 0.45]) =>
  inPage(
    page,
    `async (use, { house, x, y }) => {
      const [{ usePlan }, { normalizePlan }] = await Promise.all([use('plan/store'), use('plan/model')])
      const p = usePlan.getState().plan
      const { survey } = (await use('safety/flows')).currentSite()
      const xs = survey.boundary.map(b => b[0]), ys = survey.boundary.map(b => b[1])
      const at = (v, s) => Math.min(...v) + (Math.max(...v) - Math.min(...v)) * s
      usePlan.getState().load(normalizePlan({ ...house, placement: { ...p.placement, e: survey.origin[0] + at(xs, x), n: survey.origin[1] + at(ys, y) }, checks: p.checks }))
    }`,
    { house: { ...HOUSE, ...more }, x, y },
  )

/** Known to differ where the view has been panned since the ground was written, as a card that opens over the plan has it (a wall picked, or a roof). */
const ONITS = 'the hatching stays on its ground through a pan, and an SVG’s on the screen'

const parts = {
  /** The example: everything the ground has on it, and the house. */
  async example() {
    for (const dpr of [1, 2]) {
      const { page, errors, context } = await opened({ dpr })
      await example(page)
      await go(page, '#/design/plan?view=plan')
      const named = n => `example, ${n}, at ${dpr}x`
      await pair(page, named('Design › Plan'))
      await pair(page, named('the block'), () => fit(page, 'block'))
      await pair(page, named('the other level'), async () => {
        await fit(page)
        await plan(page, 'p => p.getState().setActiveLevel(p.getState().plan.levels.at(-1).id)')
      })
      await plan(page, 'p => p.getState().setActiveLevel(p.getState().plan.levels[0].id)')
      await pair(page, named('an area picked'), async () => {
        await fit(page, 'block')
        await plan(page, "p => p.getState().select({ type: 'area', id: p.getState().plan.areas[0].id })")
      })
      await pair(page, named('the Wall tool'), async () => {
        await plan(page, "p => { p.getState().select(null); p.getState().setTool('wall') }")
      })
      await plan(page, "p => p.getState().setTool('select')")
      const grid = on => inPage(page, "async (use, on) => (await use('pointer/snapping')).useSnapping.getState().setGrid(on)", on)
      const crisper = dpr === 1 ? { known: 'a plain screen: the grid’s lines are crisper on the canvas' } : {}
      await pair(page, named('the grid'), () => grid(true), crisper)
      await pair(page, named('grid, zoomed out'), () => fit(page, 'block'), crisper)
      if (dpr === 1) await grid(false)
      await pair(page, named('shadows, framing'), async () => {
        await fit(page)
        await inPage(page, "async use => { (await use('sun/store')).useSun.getState().setPlanShadows(true) }")
        await plan(page, 'p => p.getState().commit(x => ({ ...x, levels: x.levels.map(l => ({ ...l, framing: { ...l.framing, show: true } })) }))')
        await page.waitForTimeout(1500)
      })
      // Zoomed in as far as it goes, and out again.
      const box = await page.locator('.plan-editor').boundingBox()
      const mid = [box.x + box.width * 0.45, box.y + box.height * 0.5]
      await pair(page, named('zoomed right in'), async () => {
        await page.mouse.move(...mid)
        for (let i = 0; i < 40; i++) await page.mouse.wheel(0, -240)
        await page.waitForTimeout(900)
      })
      await pair(page, named('zoomed right out'), async () => {
        for (let i = 0; i < 70; i++) await page.mouse.wheel(0, 240)
        await page.waitForTimeout(900)
      })
      await inPage(page, "async use => (await use('sun/store')).useSun.getState().setPlanShadows(false)")
      await go(page, '#/design/ground/levelling?view=plan')
      await pair(page, named('Cut and fill, with painted ground'), async () => {
        await fit(page, 'block')
        await inPage(page, "async use => { const m = await use('grading/store'); m.beginBrush('cut'); m.setBrushLevel(44) }")
        await page.waitForTimeout(500)
        await page.mouse.move(mid[0] + 60, mid[1] + 100)
        await page.mouse.down()
        await page.mouse.move(mid[0] + 150, mid[1] + 160, { steps: 6 })
        await page.mouse.up()
        await inPage(page, "async use => (await use('grading/store')).stopBrush()")
        await page.waitForTimeout(2500)
      })
      await grid(false)
      // The survey picture, the aerial photo and the lot, and existing features that cover ground.
      await go(page, '#/site/features?view=plan')
      await pair(page, named('survey picture, aerial, easements'), async () => {
        await inPage(
          page,
          `async use => {
            const [{ useSiteStore, addFeatures }, { useMap }, g, { currentSite }] = await Promise.all([use('site/store'), use('map/store'), use('map/geo'), use('safety/flows')])
            const { survey } = currentSite()
            const [e, n] = survey.origin
            const at = p => [p[0] + e, p[1] + n]
            const b = survey.boundary
            const xs = b.map(p => p[0]), ys = b.map(p => p[1])
            const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
            const rect = (a, c, d, f) => [[a, c], [d, c], [d, f], [a, f]].map(at)
            const area = (id, type, pts, more) => ({ id, type, geom: { kind: 'area', pts }, source: 'trace', ...more })
            addFeatures([
              area('e1', 'easement', rect(x1 - 3, y0, x1, y1), { label: '(C)', width: 3 }),
              area('p1', 'paving', rect(x0 + 1, y0 + 1, x0 + 5, y0 + 6), { label: 'Old slab' }),
              area('e2', 'easement', rect(x0, (y0 + y1) / 2, x1, (y0 + y1) / 2 + 2.5), { label: '(D)', width: 2.5 }),
            ])
            const src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600"><rect width="900" height="600" fill="#fffbe8"/><path d="M20 20H880V580H20ZM20 300L880 200" fill="none" stroke="#c33" stroke-width="3"/><text x="60" y="120" font-size="60">SURVEY</text></svg>')
            const s = useSiteStore.getState()
            useSiteStore.setState({
              data: { ...s.data, overlays: [{ id: 'ov', name: 'Survey', kind: 'image', page: 1, width: 900, height: 600, pxPerUnit: 1, scale: null, transform: [0.04, 0.004, -0.004, 0.04, e + x0, n + y0], aligned: true, opacity: 0.6, visible: true, locked: true, include: false, vector: false, added: [] }] },
              images: { ov: src },
            })
            const place = [150.8705, -34.4005]
            const zone = g.zoneOf(place[0])
            const [E, N] = g.toMga(place, zone)
            const [c, sn] = [Math.cos(0.3), Math.sin(0.3)]
            const ring = b.map(([x, y]) => g.fromMga([E + c * x - sn * y, N + sn * x + c * y], zone))
            const placed = (await use('map/store')).placeOnLot({ boundary: b.map(at), origin: survey.origin }, { id: '12//DP1000001', ring })
            useMap.setState({ place: { ...placed, aerial: true, opacity: 0.7 } })
          }`,
        )
        await fit(page, 'block')
        await page.waitForTimeout(2500)
      })
      await pair(page, named('an easement picked'), () => inPage(page, "async use => (await use('site/store')).useSiteStore.setState({ selected: 'e2' })"))
      await inPage(page, "async use => (await use('site/store')).useSiteStore.setState({ selected: null })")
      await pair(page, named('the survey picture being lined up'), async () => {
        await inPage(page, "async use => { const s = (await use('site/store')).useSiteStore; const o = s.getState().data.overlays[0]; s.getState().setTool({ kind: 'align', overlay: o.id, pairs: [{ from: [450, 300] }], start: o.transform, keepScale: false }) }")
        await page.waitForTimeout(800)
        await page.mouse.move(mid[0] + 60, mid[1] + 30)
      }, { known: ONITS })
      await inPage(page, "async use => { const s = (await use('site/store')).useSiteStore; s.getState().setTool(null) }")
      await go(page, '#/design/plan?view=plan')
      // Mid-pan: the canvas moved as a picture with the drawing over it.
      await pair(page, named('mid-pan'), async () => {
        await fit(page)
        await page.waitForTimeout(900)
        await page.mouse.move(...mid)
        await page.mouse.down({ button: 'middle' })
        await page.mouse.move(mid[0] + 90, mid[1] + 50, { steps: 4 })
      })
      await page.mouse.up({ button: 'middle' })
      // Let go: the canvas moved along, with the strips that came in. (Along its hatching, which would else be further on than the SVG's.)
      /** Fitted, and the canvases with the ground written where it is. */
      const afresh = async () => {
        await fit(page)
        await page.waitForTimeout(600)
        for (const on of [false, true]) await inPage(page, "async (use, on) => (await use('plancanvas/switch')).setPlanCanvas(on)", on)
      }
      const panned = async (n, far) => {
        for (let i = 0; i < n; i++) {
          await page.mouse.move(...mid)
          await page.mouse.down({ button: 'middle' })
          await page.mouse.move(mid[0] + far, mid[1] - far, { steps: 4 })
          await page.mouse.up({ button: 'middle' })
          await page.waitForTimeout(250)
        }
      }
      await pair(page, named('panned'), async () => {
        await afresh()
        await panned(1, 130)
      })
      await pair(page, named('panned on, a little at a time'), () => panned(5, -83))
      await pair(page, named('zoomed in, and panned'), async () => {
        await page.mouse.move(...mid)
        for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -240)
        await page.waitForTimeout(900)
        await panned(4, 95)
      })
      await afresh()
      const letGo = async () => {
        await page.mouse.up()
        await page.waitForTimeout(300)
        await plan(page, 'p => p.getState().undo()')
        await page.waitForTimeout(300)
      }
      await pair(page, named('a wall dragged'), async () => {
        await plan(page, "p => p.getState().select({ type: 'wall', id: p.getState().plan.walls.find(w => w.level === p.getState().activeLevel && w.kind === 'external').id })")
        await page.waitForTimeout(400)
        const at = await page.evaluate(() => {
          const r = document.querySelector('.plan-svg .wall.selected').getBoundingClientRect()
          return [r.left + r.width / 2, r.top + r.height / 2]
        })
        await page.mouse.move(...at)
        await page.mouse.down()
        await page.mouse.move(at[0] + 25, at[1] + 25, { steps: 5 })
      }, { undo: letGo, known: ONITS })
      await page.mouse.up()
      await pair(page, named('… and let go'))
      await plan(page, 'p => { p.getState().undo(); p.getState().select(null) }')
      // The rest of the house, each thing picked; and dragged where the drag draws it otherwise.
      const pickOne = (type, list, test = '() => true') => plan(page, `p => { const s = p.getState(); const x = s.plan.${list}.find(x => (x.level === undefined || x.level === s.activeLevel) && (${test})(x, s.plan)); if (!x) throw new Error('No ${type} to pick.'); s.select({ type: '${type}', id: x.id }) }`)
      await pair(page, named('a door picked'), () => pickOne('opening', 'openings', "(o, p) => o.kind === 'door' && p.walls.find(w => w.id === o.wall)?.level === p.levels[0].id"))
      await pair(page, named('a piece of furniture picked'), () => pickOne('furniture', 'furniture'))
      await pair(page, named('a stair picked'), () => pickOne('stair', 'stairs'))
      await pair(page, named('a roof picked'), () => pickOne('roof', 'roofs'), { known: ONITS })
      /** What is picked, dragged by the middle of its first handle, or of itself, and held. */
      const held = async (sel, dx, dy) => {
        const at = await page.evaluate(q => {
          const mids = [...document.querySelectorAll(q)].map(e => e.getBoundingClientRect()).map(r => [r.left + r.width / 2, r.top + r.height / 2])
          return mids.find(([x, y]) => document.elementFromPoint(x, y)?.closest('.plan-svg'))
        }, sel)
        await page.mouse.move(...at)
        await page.mouse.down()
        // Off, and there in one: the live section and the numbers catch up a metre at a time, so where they are then goes by how fast the steps came (src/plan/settled.ts).
        await page.mouse.move(at[0] + dx / 6, at[1] + dy / 6)
        await page.mouse.move(at[0] + dx, at[1] + dy)
      }
      await pair(page, named('a corner dragged'), async () => {
        await pickOne('wall', 'walls', "w => w.kind === 'external'")
        await page.waitForTimeout(400)
        await held('.plan-svg circle.handle', 40, 30)
      }, { undo: letGo })
      await letGo()
      await pair(page, named('a piece of furniture dragged'), async () => {
        await pickOne('furniture', 'furniture')
        await page.waitForTimeout(400)
        await held('.plan-svg .furniture-fill', 30, 25)
      }, { undo: letGo })
      await letGo()
      await pair(page, named('a sketch line and a garden path under the walls, the line picked'), async () => {
        await page.evaluate(async () => {
          const [{ usePlan }, { useSiteStore }, { toSite }] = await Promise.all([import('/src/plan/store.ts'), import('/src/site/store.ts'), import('/src/plan/model.ts')])
          const o = useSiteStore.getState().origin
          const at = q => toSite(q, usePlan.getState().plan.placement, o).map((v, i) => v + o[i])
          usePlan.getState().commit(pl => ({
            ...pl,
            sketch: [{ id: 'l1', level: pl.levels[0].id, kind: 'line', pts: [[-3, 2], [14, 3]] }],
            landscape: [{ id: 'g1', kind: 'path', pts: [at([-3, 4]), at([12, 4])], width: 1, paving: 'concrete' }, { id: 'g2', kind: 'bed', pts: [at([-3, -2]), at([3, -2]), at([3, 1]), at([-3, 1])] }],
          }))
          usePlan.getState().select({ type: 'sketch', id: 'l1' })
        })
      })
      await pair(page, named('the path picked'), () => plan(page, "p => p.getState().select({ type: 'land', id: 'g1' })"))
      await pair(page, named('… and dragged by its end'), () => held('.plan-svg .land-handle', 30, 40), { undo: letGo })
      await letGo()
      // (Without the garden: as SVG the ground's tint comes up over a path while a wall is dragged; on the canvases it stays under it.)
      await plan(page, 'p => { p.getState().undo(); p.getState().select(null) }')
      // The same with the paper moved along by a pan.
      await afresh()
      await pair(page, named('panned, a wall dragged'), async () => {
        await panned(1, 60)
        await page.waitForTimeout(400)
        await pickOne('wall', 'walls', "w => w.kind === 'external'")
        await page.waitForTimeout(400)
        await held('.plan-svg .wall.selected', 25, 25)
      }, {
        undo: async () => {
          await letGo()
          await plan(page, 'p => p.getState().select(null)')
          await page.waitForTimeout(600)
          await afresh()
          await page.waitForTimeout(600)
        },
        known: ONITS,
      })
      await letGo()
      await plan(page, 'p => p.getState().select(null)')
      await afresh()
      await go(page, '#/design/ground?view=plan')
      await pair(page, named('the house being moved'), async () => {
        await plan(page, "p => p.getState().setTool('move')")
        await page.mouse.move(...mid)
        await page.mouse.down()
        await page.mouse.move(mid[0] + 40, mid[1] + 20, { steps: 5 })
      }, { undo: letGo })
      await page.mouse.up()
      await plan(page, "p => { p.getState().undo(); p.getState().setTool('select') }")
      await go(page, '#/review/costs?view=plan')
      await pair(page, named('a line of the estimate pointed out'), async () => {
        const id = await plan(page, 'p => p.getState().plan.walls[0].id')
        await inPage(page, "async (use, id) => (await use('costs/store')).useCosts.setState({ focus: true, hover: { line: 'x', label: 'Walls', what: '', target: { kind: 'walls', ids: [id] } } })", id)
      })
      // A smaller window, while the canvas is on.
      await pair(page, named('a smaller window'), async () => {
        await page.setViewportSize({ width: 1000, height: 720 })
        await page.waitForTimeout(900)
      })
      finish(errors)
      await context.close()
    }
  },

  /** A sketch block that falls two ways. */
  async sketch() {
    const { page, errors, context } = await opened()
    await inPage(page, "async use => (await use('safety/flows')).startSketch({ width: 18, depth: 34, fall: 2.4, cross: 1.1, street: 'S' })")
    await page.waitForTimeout(2500)
    await go(page, '#/design/plan?view=plan')
    await pair(page, 'sketch block, nothing drawn', () => fit(page, 'block'))
    await pair(page, 'sketch block, a house on it', async () => {
      await withHouse(page)
      await page.waitForTimeout(1500)
      await fit(page, 'block')
    })
    await pair(page, 'sketch block, the upper floor', () => plan(page, "p => { p.getState().setActiveLevel('u'); p.getState().requestFit('house') }"))
    await go(page, '#/design/ground/levelling?view=plan')
    await pair(page, 'sketch block, Cut and fill', () => fit(page, 'block'), { rest: 2500 })
    await inPage(page, "async use => { const m = await use('bestspot/store'); m.setHeat(true); const { currentSite } = await use('safety/flows'); const s = currentSite(); void m.startSearch({ plan: (await use('plan/store')).usePlan.getState().plan, survey: s.survey, terrain: s.terrain, trees: [], dem: false }) }")
    for (let i = 0; i < 60 && !(await inPage(page, "async use => !!(await use('bestspot/store')).useBestSpot.getState().result")); i++) await page.waitForTimeout(500)
    await go(page, '#/design/plan?view=plan')
    await pair(page, 'sketch block, best spots', () => inPage(page, "async use => (await use('bestspot/store')).useBestSpot.setState({ preview: 0 })"))
    finish(errors)
    await context.close()
  },

  /** A survey with levels and no contours: they are worked out. */
  async spots() {
    const { page, errors, context } = await opened()
    await page.locator('input[type=file]').first().setInputFiles('samples/sample-block.csv')
    await page.waitForSelector('.app-shell', { timeout: 30000 })
    await page.waitForTimeout(2500)
    await go(page, '#/design/plan?view=plan')
    await pair(page, 'only spot levels, nothing drawn', () => fit(page, 'block'))
    await pair(page, 'only spot levels, a house on it', async () => {
      await withHouse(page)
      await page.waitForTimeout(1500)
      await fit(page, 'house')
    })
    finish(errors)
    await context.close()
  },

  /** A block on two streets, the question of which side is the front, and the answer. */
  async corner() {
    const { page, errors, context } = await opened()
    await inPage(page, "async use => (await use('safety/flows')).startSketch({ width: 22, depth: 28, fall: 1.5, street: 'S' })")
    await page.waitForTimeout(2500)
    await withHouse(page)
    await go(page, '#/design/plan?view=plan')
    await pair(page, 'corner block, both streets', async () => {
      await plan(page, 'p => p.getState().commit(x => ({ ...x, checks: { ...x.checks, secondEdge: 1 } }))')
      await fit(page, 'block')
    })
    await pair(page, 'corner block, the street picked', async () => {
      await inPage(
        page,
        `async use => {
          const { usePlan } = await use('plan/store')
          const { withFrontEdge } = await use('plan/streetSide')
          usePlan.setState({ plan: withFrontEdge(usePlan.getState().plan, undefined) })
          const id = (await use('projects/session')).projectsNow().currentId
          const ask = await use('start/streetQuestion')
          ask.useStreetAsk.setState({ project: id, answering: true, chosen: null })
          ask.answerStreet(true)
        }`,
      )
      await page.waitForTimeout(500)
      await inPage(page, "async use => (await use('start/streetQuestion')).chooseStreetEdge(1)")
    })
    finish(errors)
    await context.close()
  },

  async phone() {
    const { page, errors, context } = await opened({ device: 'iPhone 13' })
    await example(page)
    await go(page, '#/design/plan?view=plan')
    await pair(page, 'phone, View')
    await pair(page, 'phone, the block', () => fit(page, 'block'))
    await pair(page, 'phone, Edit', async () => {
      await inPage(page, "async use => (await use('phone/device')).usePhoneMode.getState().setMode('edit')")
      await fit(page)
    })
    await go(page, '#/design/ground/levelling?view=plan')
    await pair(page, 'phone, Cut and fill', () => fit(page, 'block'), { rest: 2000 })
    finish(errors)
    await context.close()
  },

  /** The example, as somebody sent its link sees it. */
  async shared() {
    for (const device of [undefined, 'iPhone 13']) {
      const { page, errors, context } = await opened({ device })
      await example(page)
      const records = await inPage(
        page,
        `async use => {
          const [{ encodeForCloud }, { usePlan }, { projectsNow }, { useSiteStore }] = await Promise.all([use('cloud/codec'), use('plan/store'), use('projects/session'), use('site/store')])
          const out = {}
          for (const [k, v] of Object.entries({ survey: projectsNow().opened.survey, plan: usePlan.getState().plan })) {
            const { hash, bytes } = await encodeForCloud(v)
            out[k] = { hash, body: btoa([...bytes].map(c => String.fromCharCode(c)).join('')), size: bytes.length }
          }
          return out
        }`,
      )
      const refs = Object.fromEntries(Object.entries(records).map(([k, r]) => [k, { hash: r.hash, size: r.size, parts: 1 }]))
      const json = o => ({ status: 200, contentType: 'application/json', body: JSON.stringify(o) })
      await page.route('**/api/**', r => {
        const path = r.request().url().split('/api/')[1]
        if (path === 'shared') return r.fulfill(json({ sharedBy: 'Alex Example', project: { revision: 1, meta: { name: 'Example' }, records: refs } }))
        const blob = Object.values(records).find(b => path.startsWith(`shared/blobs/${b.hash}`))
        if (blob) return r.fulfill({ status: 200, contentType: 'application/octet-stream', body: Buffer.from(blob.body, 'base64') })
        return r.fulfill({ status: 404, contentType: 'application/json', body: '{}' })
      })
      await page.goto(`${base}#/view/${'a'.repeat(43)}`)
      await page.waitForTimeout(1000)
      await page.reload()
      await page.waitForSelector('.plan-editor')
      await page.waitForTimeout(3500)
      await pair(page, `shared view${device ? ', phone' : ''}`)
      finish(errors)
      await context.close()
    }
  },
}

function finish(errors) {
  if (!errors.length) return
  bad++
  console.error(errors.join('\n'))
}

for (const [name, run] of Object.entries(parts)) if (!only || only === name) await run()
await browser.close()
process.exit(bad ? 1 : 0)
