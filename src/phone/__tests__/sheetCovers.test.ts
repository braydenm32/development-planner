// What a phone's sheet and the plan's buttons used to cover (AP-03, AP-05): pinned in the CSS that places them.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { boxesIn, COVERS, cutOff } from '../covers'

const css = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8')

describe('the plan round a phone’s sheet', () => {
  it('lifts the Key and the live section onto an open sheet’s top edge (AP-05)', () => {
    const strip = css('../../sectionStrip/strip.css')
    expect(strip).toMatch(/--sheet-lift: max\(var\(--peek-h, 0px\), min\(var\(--sheet-h, 0px\), 60%\)\)/)
    expect(strip).toMatch(/\.app-shell\.phone \.shell-main \.sstrip \{\s*bottom: var\(--sheet-lift\);/)
    expect(strip).toMatch(/\.app-shell\.phone \.shell-main \.plan-actions,[^{]*\{\s*bottom: calc\(var\(--sheet-lift\) \+ var\(--gap\) \+ var\(--section-strip-h, 0px\)\);/)
  })

  it('keeps the view buttons in two rows by a sheet at the side, off the tool rail (AP-03)', () => {
    expect(css('../phone.css')).toMatch(/\.canvas-plan:is\(\.has-col, \.has-inspector\):not\(\.report\) \.canvas-controls \{[^}]*grid-template-rows: repeat\(2, 36px\);/)
  })

  it('measures what covers the plan, relative to the plan (AP-10)', () => {
    expect(COVERS).toContain('.canvas-controls > *')
    expect(COVERS).toContain('.plan-actions > *')
    const el = (left: number, top: number, w: number, h: number) => ({ getBoundingClientRect: () => ({ left, top, right: left + w, bottom: top + h, width: w, height: h }) })
    expect(boxesIn({ left: 10, top: 100 }, [el(240, 220, 44, 44), el(0, 0, 0, 0)])).toEqual([{ x0: 230, y0: 120, x1: 274, y1: 164 }])
  })
})

describe('the open tab on a phone (AP-20)', () => {
  it('is cut off when the bar narrows past it, and whole inside it', () => {
    // "Retaining w": the bar narrowed to 208 px when Edit brought Undo and Redo in.
    expect(cutOff({ left: 115, right: 237 }, { left: 54, right: 208 })).toBe(true)
    expect(cutOff({ left: 70, right: 192 }, { left: 54, right: 208 })).toBe(false)
  })
})

describe('Tab order round the plan (AP-19)', () => {
  it('reaches the tool rail and the panel before the plan and its section strip, as they sit on the screen', () => {
    const shell = readFileSync(new URL('../../shell/AppShell.tsx', import.meta.url), 'utf8')
    const rail = shell.indexOf('<ToolRail ')
    const panel = shell.indexOf('className={`float-col')
    const canvas = shell.indexOf('<CanvasFrame.Provider')
    expect(rail).toBeGreaterThan(0)
    expect(panel).toBeGreaterThan(rail)
    expect(canvas).toBeGreaterThan(panel)
  })
})
