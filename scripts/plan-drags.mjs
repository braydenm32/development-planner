#!/usr/bin/env node
// Does everything that can be dragged on the plan move, in the browser named? By a real pointer, as a
// person would: pick it, press on it, move, let go, undo. Only the page itself is looked at, so it works
// on the built app (what the Mac app holds) as well as on a dev server.
//
//   PLAYWRIGHT=/path/to/playwright/index.mjs node scripts/plan-drags.mjs http://127.0.0.1:5400/ webkit [--canvas | --svg] [--shots folder] [--name words]
//
// Each kind is dragged twice as the app opens, then with all the text of the page selected, then with
// text of a panel selected by dragging over it and on across the plan: WebKit takes a press on selected
// text for the start of a drag of that text, and from then on tells the page of no more pointer moves.
// Exits 1 when any drag didn't move its thing.

import { mkdirSync } from 'node:fs'

const flags = process.argv.slice(2)
const taken = name => {
  const i = flags.indexOf(name)
  return i < 0 ? null : flags.splice(i, 2)[1]
}
const shots = taken('--shots')
const name = taken('--name') ?? 'The app'
const [base = 'http://127.0.0.1:5173/', engine = 'webkit'] = flags.filter(f => !f.startsWith('--'))
const playwright = await import(process.env.PLAYWRIGHT ?? 'playwright')
const browser = await (playwright[engine] ?? playwright.default[engine]).launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
page.on('pageerror', e => console.log(`  page error: ${e.message}`))
await page.addInitScript(way => way && localStorage.setItem('plan-canvas', way), flags.includes('--canvas') ? 'on' : flags.includes('--svg') ? 'off' : null)
// What the page hears while something is dragged.
await page.addInitScript(() => {
  const heard = (window.heardOnPlan = {})
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'gotpointercapture', 'lostpointercapture', 'selectstart', 'dragstart', 'drag', 'dragend']) window.addEventListener(type, () => (heard[type] = (heard[type] ?? 0) + 1), true)
})
await page.goto(base)
await page.getByText('Open an example').first().click()
await page.waitForTimeout(3000)
await page.evaluate(() => (location.hash = '#/design/plan?view=plan'))
await page.waitForTimeout(2500)

const { mouse, keyboard } = page
/** Where each of these stands, and what it looks like: the middle of the first few with nothing over them. */
const spots = sel =>
  page.evaluate(q => {
    const out = []
    for (const el of document.querySelectorAll(q)) {
      const r = el.getBoundingClientRect()
      const [x, y] = [r.left + r.width / 2, r.top + r.height / 2]
      const top = document.elementFromPoint(x, y)
      if (top?.closest('.plan-svg') && r.width) out.push([x, y])
    }
    return out
  }, sel)
const drawn = () => page.evaluate(() => document.querySelector('.plan-svg').innerHTML.replace(/ (class|style|data-[\w-]+|visibility)="[^"]*"/g, ''))
const selected = () => page.evaluate(() => { const s = getSelection(); return s.isCollapsed ? 0 : s.toString().length })

let failed = 0
const kinds = [
  ['A door or window', '.plan-svg .opening'],
  ['A piece of furniture', '.plan-svg .furniture'],
  ['A stair', '.plan-svg .stair'],
  ['A wall', '.plan-svg .wall'],
  ['A room’s name', '.plan-svg .room-label'],
]
const drag = async (what, sel) => {
  let was = null
  for (const [x, y] of (await spots(sel)).slice(0, 20)) {
    await mouse.click(x, y)
    // Not so soon that the press makes a double click of it.
    await page.waitForTimeout(700)
    if (await page.evaluate(q => !!document.querySelector(`${q}.selected`), sel)) {
      was = [x, y]
      break
    }
  }
  if (!was) return console.log(`    ${what}: none to pick`)
  const text = await selected()
  const before = await drawn()
  await page.evaluate(() => { for (const k in window.heardOnPlan) delete window.heardOnPlan[k] })
  const [x, y] = was
  await mouse.move(x, y)
  await mouse.down()
  for (let i = 1; i <= 12; i++) await mouse.move(x + i * 3, y + i * 3)
  if (shots && engine === 'webkit') {
    mkdirSync(shots, { recursive: true })
    if (!failed) await page.screenshot({ path: `${shots}/${name}-${what}.png`.replace(/[^\w./-]+/g, '_') })
  }
  await mouse.up()
  await page.waitForTimeout(400)
  const heard = await page.evaluate(() => ({ ...window.heardOnPlan }))
  const moved = (await drawn()) !== before
  if (!moved) failed++
  console.log(`    ${moved ? 'moved    ' : 'NOT MOVED'}  ${what}: ${JSON.stringify(heard)}, letters selected at the press ${text}, after ${await selected()}`)
  if (moved) await keyboard.press('ControlOrMeta+z')
  await page.waitForTimeout(400)
}
const all = async how => {
  console.log(`  ${how}`)
  for (const [what, sel] of kinds) await drag(what, sel)
}

console.log(`${name}, in ${engine}`)
await all('As it opens')
await all('Again')
await page.evaluate(() => getSelection().selectAllChildren(document.body))
await all('With all the page’s text selected')
await page.evaluate(() => getSelection().removeAllRanges())
// Text in a panel, dragged over and on across the plan.
const box = await page.locator('.plan-editor').boundingBox()
const words = await page.evaluate(() => {
  for (const el of document.querySelectorAll('h1, h2, h3, p, label, .panel *')) {
    if (el.closest('.plan-editor, button, a') || el.children.length || !el.textContent.trim()) continue
    const r = el.getBoundingClientRect()
    if (r.width > 20 && r.height > 8 && document.elementFromPoint(r.left + 4, r.top + r.height / 2) === el) return [r.left + 4, r.top + r.height / 2, el.textContent.trim().slice(0, 40)]
  }
  return null
})
if (words) {
  await mouse.move(words[0], words[1])
  await mouse.down()
  await mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 })
  await mouse.up()
  await all(`With text selected from “${words[2]}” across the plan`)
}
// A trackpad's pinch as WebKit tells of it, which no test tool can make: only that the plan answers one.
if (engine === 'webkit') {
  const wide = () => page.evaluate(() => { const r = document.querySelector('.plan-svg .wall').getBoundingClientRect(); return Math.round(Math.hypot(r.width, r.height)) })
  await page.evaluate(() => getSelection().removeAllRanges())
  const was = await wide()
  const kept = await page.evaluate(async ([x, y]) => {
    const el = document.querySelector('.plan-svg')
    const send = (type, scale) => el.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { scale, clientX: x, clientY: y }))
    const kept = !send('gesturestart', 1)
    for (let i = 1; i <= 10; i++) {
      send('gesturechange', 1 + i * 0.05)
      await new Promise(requestAnimationFrame)
    }
    send('gestureend', 1.5)
    return kept
  }, [box.x + box.width / 2, box.y + box.height / 2])
  await page.waitForTimeout(600)
  console.log(`  A pinch to half as big again (GestureEvent ${await page.evaluate(() => typeof GestureEvent)} here, points of touch ${await page.evaluate(() => navigator.maxTouchPoints)}): a wall ${was} px long is ${await wide()}, the page's own zoom ${kept ? 'stopped' : 'not stopped'}`)
}
await browser.close()
console.log(failed ? `  ${failed} drags did nothing.` : '  Every drag moved its thing.')
if (failed) process.exit(1)
