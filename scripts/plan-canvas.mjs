#!/usr/bin/env node
// Whether the plan looks the same drawn on canvases as drawn as SVG (src/plancanvas), by comparing
// pictures of the page: a card with every kind of mark, then the layers converted so far on the
// example, each with the switch off and on, at a plain and a sharp screen. First it puts faults in
// the card, and stops if the comparing doesn't notice them.
//
//   npx vite --host 127.0.0.1 --port 5400 --strictPort &
//   PLAYWRIGHT=/path/to/playwright/index.mjs node scripts/plan-canvas.mjs http://127.0.0.1:5400/ [chromium] [--shots folder]
//
// Needs a dev server (it reaches into the app's own modules), with the fonts it serves. The two are
// never the same to the last pixel: a canvas and an SVG smooth an edge a little differently. So a
// pixel counts as different only when nothing within one pixel of it, in the other picture, comes near
// its colour, or when it lies in a plain patch of colour in both and the two colours aren't the same.
// Exits 1 when more than a few are.

import { mkdirSync, writeFileSync } from 'node:fs'

const args = process.argv.slice(2)
const at = args.indexOf('--shots')
const shots = at < 0 ? null : args.splice(at, 2)[1]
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
          const n = plain <= 48 ? (plain > 5 && plainPatch(A.data, x, y) && plainPatch(B.data, x, y) ? 255 : 0) : Math.max(nearest(A.data, B.data, x, y), nearest(B.data, A.data, x, y))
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
const report = (name, r, a, b) => {
  const share = Math.round((r.far / Math.max(1, r.drawn)) * 1e6)
  const ok = share <= ALLOWED && r.drawn > 100
  if (!ok) bad++
  console.log(`${ok ? 'same     ' : 'DIFFERENT'}  ${name}: ${r.far} of ${r.drawn} pixels drawn on differ`)
  if (shots) for (const [what, png] of [['svg', a], ['canvas', b], ['where', Buffer.from(r.map ?? '', 'base64')]]) writeFileSync(`${shots}/${name.replace(/[^\w]+/g, '-')}-${what}.png`, png)
}

for (const dpr of [1, 2]) {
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
      if (held !== Number(on)) throw new Error(`${name}: ${held} canvases drawn on with the switch ${on ? 'on' : 'off'}.`)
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
await browser.close()
process.exit(bad ? 1 : 0)
