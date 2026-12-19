// One name per thing (LD-13, LD-40, HO-34, HO-10, HO-26): a level of the house is a "level" and
// its height is the "Floor level (FFL)"; the tab is "Plan" and the view switch "2D | 3D"; the
// section under the plan is the "live section"; a drawn slab, deck, driveway or garden is an
// "outdoor area", so "Area" alone is a size in m²; the guide is "Getting started".

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { TOOLS } from '../../components/tools'
import { TERMS, termById } from '../../guide/glossary'
import { SECTIONS } from '../../guide/sections'
import { selectionCounts } from '../../plan/editing'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { updateLevel } from '../../plan/ops'
import { namePlanStep } from '../../shell/undoSteps'
import features from '../features.json'
import { allPlaces, areaById, HOMES } from '../menu'
import { buildIndex, search } from '../search'
import { MOVED_NOTES } from '../moved'
import { parseHash } from '../route'

const index = buildIndex(features)
const entries = allPlaces().map(p => p.entry)
const entry = (id: string) => entries.find(e => e.id === id)!

/** Every source file's text outside its comments, tests left out. */
function sources(dir = 'src'): { path: string; text: string }[] {
  const out: { path: string; text: string }[] = []
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) {
      if (name !== '__tests__') out.push(...sources(path))
    } else if (/\.tsx?$/.test(name)) {
      const text = readFileSync(path, 'utf8')
        .split('\n')
        .filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l))
        .map(l => l.replace(/\{\/\*.*?\*\/\}/g, '').replace(/\s\/\/ .*$/, ''))
        .join('\n')
      out.push({ path, text })
    }
  }
  return out
}

describe('a level of the house', () => {
  it('has its tab called Levels, at the same address as before', () => {
    const tab = areaById('design')!.tabs.find(t => t.id === 'floors')!
    expect(tab.label).toBe('Levels')
    expect(areaById('design')!.tabs.map(t => t.label)).not.toContain('Floors')
  })

  it('is found first by level and levels in search, and still by floors, FFL and storey', () => {
    // "level" used to list Level area past slab edges and Change level, with the tab not in the first 15.
    for (const q of ['level', 'levels']) expect(search(index, q)[0], q).toMatchObject({ kind: 'tab', label: 'Levels' })
    for (const q of ['floors', 'FFL', 'floor level', 'storey']) expect(search(index, q).slice(0, 6).some(r => r.kind === 'tab' && r.label === 'Levels'), q).toBe(true)
  })

  it('is a level when it is renamed or changed, and a storey only where the rules count them', () => {
    const plan = garageFloor()
    const l = plan.levels[0]
    expect(namePlanStep(plan, updateLevel(plan, l.id, { name: 'Lower' })).what).toBe('rename level')
    expect(termById('storey')!.says).toMatch(/planning rules count/)
    expect(termById('gfa')!.says).toContain('every level')
    expect(SECTIONS.find(s => s.id === 'levels')!.steps[0]).toContain('Design › Levels')
  })

  it('no label, hint or message still says Design › Floors, Floor RL or floor RL', () => {
    const stale = sources().flatMap(f => {
      // The search words keep "floor RL" so people who type it still land on Levels.
      const text = f.path.endsWith('nav/menu.ts') ? f.text.replace(/'floor RL'/g, '') : f.text
      return [...text.matchAll(/Design › Floors|\b[Ff]loor RL\b|change it in Floors/g)].map(m => `${f.path}: ${m[0]}`)
    })
    expect(stale).toEqual([])
  })
})

describe('the versions of the design (SHELL-7)', () => {
  it('has its tab called Versions, at the same address, still found by options', () => {
    const tab = areaById('design')!.tabs.find(t => t.id === 'options')!
    expect(tab.label).toBe('Versions')
    expect(areaById('design')!.tabs.map(t => t.label)).not.toContain('Options')
    for (const q of ['versions', 'options', 'compare']) expect(search(index, q).slice(0, 4).some(r => r.kind === 'tab' && r.label === 'Versions'), q).toBe(true)
    expect(MOVED_NOTES).toContainEqual({ was: 'Design › Options', now: 'Design › Versions', at: 'design/options' })
  })

  it('no label, hint or message still says Design › Options', () => {
    // The moved notes name the old place on purpose.
    const stale = sources().filter(f => !f.path.endsWith('nav/moved.ts')).flatMap(f => [...f.text.matchAll(/Design › Options|Compare options|Copy this option/g)].map(m => `${f.path}: ${m[0]}`))
    expect(stale).toEqual([])
    expect(features.filter(f => /Design › Options/.test(f.where)).map(f => f.id)).toEqual([])
  })
})

describe('Design › More, sorted under small headings (SHELL-3, DRAW-3, DRAW-8, DRAW-9)', () => {
  const more = areaById('design')!.more.items

  it('starts with the four ways to start a plan, then the lists, then the settings', () => {
    expect(more.filter(i => i.heading).map(i => [i.heading, i.id])).toEqual([
      ['Start a plan', 'starter-houses'],
      ['Lists', 'rooms'],
      ['Settings', 'flip-plan'],
    ])
    expect(more.slice(0, 4).map(i => i.label)).toEqual(['Start from a house', 'Fit a builder’s plan', 'Trace a plan picture', 'House plan file'])
    expect(more.slice(4, 6).map(i => i.label)).toEqual(['Room sizes & floor area', 'Walls, doors, windows & stairs'])
    // A heading only ever sits in More.
    expect(entries.filter(e => e.heading).every(e => more.includes(e))).toBe(true)
  })

  it('no longer repeats the Wall and Stair cards: their words find the tools, and old links land on the plan', () => {
    expect(more.map(i => i.id)).not.toContain('wall-preset')
    expect(more.map(i => i.id)).not.toContain('stair-defaults')
    for (const [q, tool] of [['wall presets', 'tool:wall'], ['brick veneer', 'tool:wall'], ['L-shaped stair', 'tool:stair'], ['landing', 'tool:stair']]) expect(search(index, q).slice(0, 4).some(r => r.action === tool), q).toBe(true)
    expect(parseHash('#/design/more/wall-preset')).toMatchObject({ area: 'design', tab: 'plan' })
    expect(parseHash('#/design/more/stair-defaults')).toMatchObject({ area: 'design', tab: 'plan' })
  })

  it('finds the lists by their old names too', () => {
    for (const [q, label] of [['rooms & areas', 'Room sizes & floor area'], ['walls & doors', 'Walls, doors, windows & stairs']]) expect(search(index, q).slice(0, 3).some(r => r.label === label), q).toBe(true)
  })
})

describe('small drawing names (DRAW-2, DRAW-10, DRAW-11, DRAW-12, DRAW-13)', () => {
  const code = () => sources().map(f => f.text).join('\n')

  it('a gap with no door is an Opening (no door) on the rail, its card and the keys; search finds every kind of door', () => {
    expect(TOOLS.find(t => t.id === 'opening')!.label).toBe('Opening (no door)')
    expect(code()).not.toMatch(/'Wall opening'/)
    for (const [q, tool] of [['pocket door', 'tool:door'], ['cavity slider', 'tool:door'], ['garage door', 'tool:garage'], ['opening', 'tool:opening']]) expect(search(index, q).slice(0, 4).some(r => r.action === tool), q).toBe(true)
  })

  it('Show the framing has a home in Design › Levels, and search finds it', () => {
    expect(features.find(f => f.id === 'floor-framing-show')?.where).toBe('Design › Levels')
    expect(search(index, 'show the framing').slice(0, 4).some(r => r.label === 'Levels' || r.featureId === 'floor-framing-show')).toBe(true)
  })

  it('keeping the live section is said one way everywhere', () => {
    expect(code()).not.toMatch(/Add to drawings|Add the live section’s line|Use the live section under the plan/)
    expect(features.find(f => f.id === 'section-strip-keep')!.name).toMatch(/^Keep this section/)
  })

  it('the Room tool names rooms, and its card points to drawing one in a go', () => {
    expect(TOOLS.find(t => t.id === 'room')!.label).toBe('Name room')
    expect(readFileSync('src/components/PlanSections.tsx', 'utf8')).toContain('To draw a room in one go: Wall › Rectangle room (Shift+W).')
  })

  it('each roof action has one phrase: Roof the whole house, Roof one building, Draw a roof outline', () => {
    // The search words keep the old phrases so people who type them still find the Roof tool.
    const text = code().replace(/'roof this building', 'draw roof outline', 'roof the house'/g, '')
    expect(text).not.toMatch(/Roof this building|Draw roof outline|Roof the house\b/)
    for (const q of ['roof this building', 'draw roof outline', 'roof one building']) expect(search(index, q).slice(0, 4).some(r => r.action === 'tool:roof'), q).toBe(true)
  })
})

describe('the plan and the view of it', () => {
  it('the view switch says 2D and 3D beside the Plan tab', () => {
    expect(areaById('design')!.tabs[0].label).toBe('Plan')
    expect(entry('view-plan').label).toBe('Show in 2D (the plan)')
    expect(entry('view-3d').label).toBe('Show in 3D')
    for (const q of ['2D', 'plan view', 'show the plan']) expect(search(index, q).slice(0, 3).some(r => r.action === 'view-plan'), q).toBe(true)
    // The switch itself, in the top bar, the shared view and on a phone.
    const switches = sources().filter(f => /AppShell\.tsx$|SharedView\.tsx$|CanvasChrome\.tsx$/.test(f.path))
    expect(switches).toHaveLength(3)
    for (const f of switches) {
      expect(f.text, f.path).toMatch(/'2D'/)
      expect(f.text, f.path).not.toMatch(/\? 'Plan' : '3D'|\? '3D' : 'Plan'/)
    }
  })

  it('the house plan’s own file is told apart from the project file that holds everything', () => {
    const menu = HOMES.find(h => h.id === 'project-menu')!.items.map(i => i.label)
    expect(menu).toContain('Download a backup (project file)')
    // The plan-only file lives in Design › More › House plan file (SHARE-3); ⌘K takes you there and offers it.
    expect(menu).not.toContain('Export the house plan only')
    expect(menu).not.toContain('Start the plan again')
    const commands = HOMES.find(h => h.id === 'commands')!.items
    for (const id of ['export-plan', 'new-plan']) expect(commands.find(i => i.id === id), id).toMatchObject({ run: 'offer', at: 'design/more/plan-file' })
    expect(areaById('design')!.more.items.map(i => i.label)).toContain('House plan file')
    for (const q of ['export plan', 'plan file']) expect(search(index, q).slice(0, 4).some(r => r.action === 'export-plan' || r.label === 'House plan file'), q).toBe(true)
  })
})

describe('the live section and the sections you draw', () => {
  it('the one under the plan is the live section everywhere it is named', () => {
    expect(entry('section-strip').label).toBe('Show or fold the live section under the plan')
    expect(entry('draw-section').label).toBe('Draw a section line')
    const strip = sources().filter(f => /sectionStrip\/(SectionStrip|useSectionStrip)\.tsx$/.test(f.path))
    expect(strip).toHaveLength(2)
    for (const f of strip) expect(f.text, f.path).not.toMatch(/>\s*Section\s*<|Show the section|the section line\b/)
  })

  it('a section is never called a cut, which is earth dug out (HO-10)', () => {
    for (const e of entries) for (const s of [e.label, e.hint ?? '']) expect(s, e.id).not.toMatch(/\bthe cut’s\b|\bCuts through\b/)
    const tab = areaById('design')!.tabs.find(t => t.id === 'sections')!
    expect(tab.subtitle).toBe('Sections through the house and the slope, and the four elevations.')
    const stale = sources().flatMap(f => [...f.text.matchAll(/[Tt]he cut runs|where you want to cut through/g)].map(m => `${f.path}: ${m[0]}`))
    expect(stale).toEqual([])
  })
})

describe('an outdoor area and an area in m²', () => {
  it('the tool, its key and what it draws are an outdoor area', () => {
    expect(TOOLS.find(t => t.id === 'area')).toMatchObject({ label: 'Outdoor area', short: 'Outdoor', key: 'A' })
    expect(entry('tool-area').label).toBe('Outdoor area tool')
    expect(entry('inspect-area').label).toBe('Selected outdoor area')
    expect(selectionCounts([{ type: 'area', id: 'a' }, { type: 'area', id: 'b' }, { type: 'room', id: 'r' }])).toMatch(/2 outdoor areas/)
    for (const q of ['area', 'outdoor area', 'deck']) expect(search(index, q).slice(0, 8).some(r => r.action === 'tool:area'), q).toBe(true)
    const stale = sources().flatMap(f => [...f.text.matchAll(/\bArea tool, kind\b|with the Area tool\b|<h2>Area<\/h2>/g)].map(m => `${f.path}: ${m[0]}`))
    expect(stale).toEqual([])
  })
})

describe('plain words', () => {
  it('a slope is written 1 in 2 in the glossary, as the app writes it (HO-26)', () => {
    const batter = termById('batter')!.says
    expect(batter).toContain('1 in 2')
    for (const t of TERMS) expect(t.says, t.id).not.toMatch(/\b\d:1 means\b/)
  })

  it('a wall’s length says where it is measured, without "centreline" (HO-41)', () => {
    const stale = sources().flatMap(f => [...f.text.matchAll(/Length \(centreline\)|label="Ground against it"/g)].map(m => `${f.path}: ${m[0]}`))
    expect(stale).toEqual([])
    const inspector = sources().find(f => f.path.endsWith('components/PlanSections.tsx'))!.text
    expect(inspector).toContain('Length is measured along the middle of the wall')
    expect(inspector).toContain('label="Earth against this wall"')
  })

  it('the guide has one name, Getting started', () => {
    expect(entry('guide').label).toBe('Getting started guide')
    for (const q of ['how it works', 'help', 'getting started']) expect(search(index, q).slice(0, 3).some(r => r.action === 'guide'), q).toBe(true)
    const stale = sources().flatMap(f => [...f.text.matchAll(/How it works/g)].map(m => `${f.path}: ${m[0]}`))
    expect(stale).toEqual([])
  })
})

describe('the 3D view’s own things (Site › 3D went)', () => {
  it('say in search that they are in the 3D view, not on a tab', () => {
    for (const q of ['walk through', 'reset the 3d camera']) expect(search(index, q)[0], q).toMatchObject({ where: 'In the 3D view' })
    const contours = search(index, 'show contours').find(r => r.featureId === 'show-contours-3d')
    expect(contours?.where).toBe('In the 3D view › Show')
    // Its old name still finds the 3D view.
    expect(search(index, 'site 3d').slice(0, 3).some(r => r.entry.in3d)).toBe(true)
    expect(areaById('site')!.tabs.map(t => t.id)).toEqual(['block', 'features', 'map', 'sun'])
  })
})
