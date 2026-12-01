import { describe, expect, it } from 'vitest'
import { DESIGN_RAIL, EARTHWORKS_RAIL, heldTool, railGroups, railMore, railName, shownTool, TOOL_GROUPS, TOOLS } from '../tools'

describe('the tool rail (HO-32, LF-30)', () => {
  it('shows every drawing tool in Design, each once', () => {
    expect(DESIGN_RAIL.map(t => t.id).sort()).toEqual(TOOLS.filter(t => t.id !== 'move').map(t => t.id).sort())
  })

  it('keeps each group of tools together, in the order the groups are named', () => {
    const groups = DESIGN_RAIL.map(t => TOOL_GROUPS.indexOf(t.group))
    expect(groups.every(g => g >= 0)).toBe(true)
    expect([...groups].sort((a, b) => a - b)).toEqual(groups)
    // The four ways to put a hole in a wall sit side by side.
    const at = (id: string) => DESIGN_RAIL.findIndex(t => t.id === id)
    expect([at('door'), at('window'), at('opening'), at('garage')].sort((a, b) => a - b)).toEqual([at('door'), at('door') + 1, at('door') + 2, at('door') + 3])
  })

  it('says in a few words what each tool is for, and gives each its own key', () => {
    for (const t of TOOLS) expect(t.tip.length, t.id).toBeGreaterThan(8)
    expect(new Set(TOOLS.map(t => t.key)).size).toBe(TOOLS.length)
  })

  it('gives Earthworks the ground’s own tools: Move house, Retaining wall, Driveway, the brush and Measure', () => {
    expect(EARTHWORKS_RAIL).toEqual(['select', 'move', 'retaining', 'driveway', 'brush', 'measure'])
    expect(TOOLS.find(t => t.id === 'move')!.short).toBe('Move house')
  })

  it('names each rail button with the word it shows, so voice control finds it (AP-12)', () => {
    for (const t of [...TOOLS, { label: 'Grading brush', short: 'Brush' }]) expect(railName(t).toLowerCase(), t.label).toContain((t.short ?? t.label).toLowerCase())
    expect(railName(TOOLS.find(t => t.id === 'move')!)).toBe('Move house')
    expect(railName(TOOLS.find(t => t.id === 'retaining')!)).toBe('Retaining wall')
  })

  it('says when tools are hidden below a rail too short for them, and offers the way back at its end (AP-04)', () => {
    // A phone with the sheet up: 206 px of rail for 318 px of tools.
    expect(railMore(0, 206, 318)).toBe('down')
    expect(railMore(112, 206, 318)).toBe('up')
    expect(railMore(0, 320, 318)).toBeNull()
  })
})

describe('Design’s rail, grouped (U10)', () => {
  it('has Select and four groups, each tool in one of them, every key kept', () => {
    const groups = railGroups()
    expect(groups.map(g => g.label)).toEqual(['Select', 'Draw', 'Build', 'Site', 'Notes'])
    expect(groups.flatMap(g => g.tools.map(t => t.id)).sort()).toEqual(DESIGN_RAIL.map(t => t.id).sort())
    const of = (label: string) => groups.find(g => g.label === label)!.tools.map(t => t.id)
    expect(of('Draw')).toEqual(['wall', 'door', 'window', 'opening', 'garage', 'room'])
    expect(of('Build')).toEqual(['roof', 'stair', 'furniture'])
    // The landscaping tools are the site's too (src/landscape).
    expect(of('Site')).toEqual(['retaining', 'area', 'path', 'steps', 'bed', 'fence'])
    expect(of('Notes')).toEqual(['measure', 'note', 'sketch'])
    // Each still has its own key (the keys pick tools whatever the rail shows).
    expect(groups.flatMap(g => g.tools.map(t => t.key)).every(Boolean)).toBe(true)
    const keys = TOOLS.map(t => t.key)
    expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual([])
  })

  it('leaves the sketch out of a phone’s Notes', () => {
    expect(railGroups(true).find(g => g.id === 'notes')!.tools.map(t => t.id)).toEqual(['measure', 'note'])
  })

  it('shows Wall on the Draw button, or the one last picked from its menu, whatever tool is in hand', () => {
    const draw = railGroups().find(g => g.id === 'draw')!
    // The button doesn't follow the tool in hand: Room picked by its key leaves it on Wall.
    expect(shownTool(draw, undefined).id).toBe('wall')
    expect(shownTool(draw, 'door').id).toBe('door')
  })

  it('shows a tool of the group picked by its key on a button of its own while it’s in hand', () => {
    const draw = railGroups().find(g => g.id === 'draw')!
    expect(heldTool(draw, 'room', undefined)?.id).toBe('room')
    expect(heldTool(draw, 'wall', undefined)).toBeNull()
    expect(heldTool(draw, 'select', undefined)).toBeNull()
    // Another group's tool isn't this group's to show.
    expect(heldTool(draw, 'measure', undefined)).toBeNull()
    expect(heldTool(draw, 'door', 'door')).toBeNull()
    expect(heldTool(draw, 'wall', 'door')?.id).toBe('wall')
  })
})
