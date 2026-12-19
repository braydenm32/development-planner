// The share builder's moves from the navigation audit: Share › More's two print items are folds at
// the foot of Share › 3D print (SHARE-9); old links still land, and the move is in MOVED_NOTES.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import features from '../features.json'
import { areaById, HOMES, TAB_FOLDS, TAB_PARTS } from '../menu'
import { HELP_ROWS, helpRows } from '../../shell/helpRows'
import { FOLDED_INTO_ABOUT, PROJECT_MENU_GROUPS } from '../../shell/projectMenuGroups'
import { MOVED_NOTES } from '../moved'
import { helpSheetOf, parseHash, unknownHash } from '../route'
import { buildIndex, search } from '../search'

const index = buildIndex(features)

describe('Share › 3D print (SHARE-9)', () => {
  it('has the fine tuning and the printing help as folds, and Share has no More', () => {
    expect(TAB_FOLDS['share/3d-print']).toEqual(['fine-tuning', 'print-instructions'])
    expect(TAB_PARTS['share/3d-print'].map(p => p.label)).toEqual(['3D print fine tuning', 'How to print the parts'])
    expect(areaById('share')!.more.items).toEqual([])
    const tab = areaById('share')!.tabs.find(t => t.id === '3d-print')!
    for (const p of TAB_PARTS['share/3d-print']) for (const f of p.features) expect(tab.features, f).toContain(f)
  })

  it('lands old links on the folds', () => {
    expect(parseHash('#/share/more/fine-tuning')).toMatchObject({ area: 'share', tab: '3d-print', item: 'fine-tuning' })
    expect(parseHash('#/share/more/print-instructions')).toMatchObject({ area: 'share', tab: '3d-print', item: 'print-instructions' })
    expect(parseHash('#/share/more')).toMatchObject({ area: 'share', tab: '3d-print' })
    expect(unknownHash('#/share/more/fine-tuning')).toBe(false)
  })

  it('finds them by their names, in their new place', () => {
    for (const q of ['fine tuning', 'how to print the parts']) expect(search(index, q)[0].where, q).toBe('Share › 3D print')
  })

  it('says where they went', () => {
    expect(MOVED_NOTES.map(n => n.at)).toEqual(expect.arrayContaining(['share/3d-print/fine-tuning', 'share/3d-print/print-instructions']))
  })
})

describe('Help (SHELL-4, DRAW-7)', () => {
  const help = HOMES.find(h => h.id === 'help')!
  it('lists the seven rows, each a Help entry that runs the same thing', () => {
    expect(HELP_ROWS.map(r => r.label)).toEqual(['Getting started', 'Guide me through a first house', 'Words explained', 'Keyboard shortcuts', 'Show tips again', 'Speed', 'What has moved'])
    for (const r of HELP_ROWS) expect(help.items.find(i => i.id === r.id)?.action, r.id).toBe(r.action)
    // A touch screen has no keys to list.
    expect(helpRows(true).map(r => r.id)).not.toContain('keyboard-shortcuts')
    expect(helpRows(false)).toHaveLength(7)
  })

  it('took Speed and Keyboard shortcuts out of Design › More, and their old links open them', () => {
    expect(areaById('design')!.more.items.map(i => i.id)).not.toEqual(expect.arrayContaining(['speed']))
    expect(areaById('design')!.more.items.map(i => i.id)).not.toContain('keyboard-shortcuts')
    expect(helpSheetOf('#/design/more/speed')).toBe('speed')
    expect(helpSheetOf('#/design/more/keyboard-shortcuts?view=plan')).toBe('keyboard-help')
    expect(parseHash('#/design/more/speed')).toMatchObject({ area: 'design', tab: 'plan' })
    expect(unknownHash('#/design/more/keyboard-shortcuts')).toBe(false)
    expect(features.find(f => f.id === 'live-calculations')!.where).toBe('Help › Speed')
    expect(MOVED_NOTES.map(n => n.at)).toEqual(expect.arrayContaining(['design/more/speed', 'design/more/keyboard-shortcuts']))
  })

  it('finds help and settings there, and names places as they are on screen (SHELL-13)', () => {
    expect(search(index, 'settings')[0].label).toBe('Speed')
    expect(search(index, 'settings').slice(0, 3).map(r => r.label)).toContain('Keyboard shortcuts')
    expect(search(index, 'help').slice(0, 4).every(r => r.where === 'Help' || r.where === 'Project menu')).toBe(true)
    expect(search(index, 'tips')[0]).toMatchObject({ label: 'Show tips again', where: 'Help' })
    const shown = new Set(index.map(i => i.where.split(' › ')[0]))
    for (const internal of ['Commands', 'On the canvas', 'Tab panel', 'Selection inspector', 'Tool rail', 'Summary strip']) expect(shown.has(internal), internal).toBe(false)
  })
})

describe('the project menu (SHARE-5, SHARE-3, SHARE-6)', () => {
  const menu = HOMES.find(h => h.id === 'project-menu')!
  it('shows every row under one heading, Privacy and Terms through About', () => {
    expect(PROJECT_MENU_GROUPS.map(g => g.heading)).toEqual(['Projects', 'This project', 'Files', 'About'])
    const shown = PROJECT_MENU_GROUPS.flatMap(g => g.ids)
    expect([...shown, ...FOLDED_INTO_ABOUT].sort()).toEqual(menu.items.map(i => i.id).sort())
    expect(new Set(shown).size).toBe(shown.length)
  })

  it('has one Open, for every kind of file, and finds the old name', () => {
    expect(menu.items.find(i => i.id === 'open-file')!.label).toBe('Open a file…')
    expect(search(index, 'open a project file').slice(0, 2).map(r => r.action)).toContain('open-file')
    expect(features.find(f => f.id === 'open-project-file')!.where).toBe('Project menu › Open a file…')
  })

  it('still finds the plan-only rows, in Design › More › House plan file', () => {
    expect(search(index, 'export the house plan only')[0]).toMatchObject({ action: 'export-plan', where: 'Design › More › House plan file' })
    expect(search(index, 'start the plan again')[0]).toMatchObject({ action: 'new-plan', where: 'Design › More › House plan file' })
  })
})

describe('the two PDF tabs (SHARE-7, SHARE-8)', () => {
  const share = areaById('share')!
  const sub = (id: string) => share.tabs.find(t => t.id === id)!.subtitle
  it('say who each is for', () => {
    expect(sub('plans')).toMatch(/builder/)
    expect(sub('da-pack')).toMatch(/council/)
  })

  it('show the DA pack’s paper and scale, and drop the stale lines', () => {
    const src = (p: string) => readFileSync(p, 'utf8')
    const tabs = src('src/shell/tabs/ShareTabs.tsx')
    const pack = src('src/da/DaPackSection.tsx')
    const daTab = tabs.slice(tabs.indexOf('export function DaPackTab'))
    expect(daTab).toMatch(/<PaperSelect/)
    expect(daTab).toMatch(/<FloorScaleSelect/)
    for (const stale of ['It’s with the checks now', 'Open Share › DA pack', 'whatever is ticked above']) expect(tabs + pack, stale).not.toContain(stale)
    expect(features.find(f => f.id === 'pdf-paper')!.where).toContain('Share › DA pack')
  })
})

describe('Share › Send and comments (SHARE-10, SHARE-1)', () => {
  const send = areaById('share')!.tabs.find(t => t.id === 'send')!
  it('is named for both, keeps its address and its old name', () => {
    expect(send.label).toBe('Send and comments')
    expect(send.keywords).toContain('send')
    expect(TAB_FOLDS['share/send']).toEqual(['comments'])
    expect(parseHash('#/share/send/comments')).toMatchObject({ area: 'share', tab: 'send', item: 'comments' })
    expect(MOVED_NOTES).toContainEqual({ was: 'Share › Send', now: 'Share › Send and comments', at: 'share/send' })
    expect(features.filter(f => /Share › Send(?! and comments)/.test(f.where)).map(f => f.id)).toEqual([])
  })

  it('names the place search takes the backup to', () => {
    expect(index.find(i => i.key === 'command:save-project')!.where).toBe('Share › Send and comments')
  })
})

describe('file words and the Export tab (SHARE-2, SHARE-4, SHARE-11, SHARE-12, SHARE-14, SHARE-16)', () => {
  it('says Download for every file out, and finds the old verbs', () => {
    const commands = HOMES.find(h => h.id === 'commands')!.items
    const files = commands.filter(i => i.icon === 'download')
    expect(files.length).toBeGreaterThan(8)
    for (const i of files) expect(i.label, i.id).toMatch(/^Download /)
    expect(search(index, 'save the 3d model')[0].action).toBe('download-glb')
    expect(search(index, 'export the house plan only')[0].action).toBe('export-plan')
  })

  it('shows each download once', () => {
    for (const q of ['download', 'stl', 'save']) {
      const labels = search(index, q).map(r => r.label)
      for (const dup of ['Download 3MF', 'Download STLs', 'Download project file', 'Download the door and window schedule']) expect(labels, `${q}: ${dup}`).not.toContain(dup)
    }
  })

  it('puts the schedule first and folds the format list and the desktop folders', () => {
    const tab = readFileSync('src/export/ExportTab.tsx', 'utf8')
    const at = (s: string) => tab.indexOf(s)
    expect(at('<h3>Door and window schedule</h3>')).toBeLessThan(at('<h3>DXF for your surveyor or engineer</h3>'))
    expect(at('<h3>DXF for your surveyor or engineer</h3>')).toBeLessThan(at('<h3>3D model</h3>'))
    expect(at('<h3>3D model</h3>')).toBeLessThan(at('<h3>Pictures</h3>'))
    expect(at('model-formats')).toBeGreaterThan(at('<summary>What’s in it</summary>'))
    expect(tab).toContain('For a 3D printer use Share › 3D print.')
    expect(tab).toContain('<DesktopFolders folded />')
  })

  it('names the Share tabs as they are', () => {
    expect(features.find(f => f.id === 'mode-print-share')!.name).toBe('Share area: Plans (PDF), DA pack, Export, Send and comments, and 3D print')
    expect(areaById('share')!.tabs.find(t => t.id === 'send')!.offlineSubtitle).toMatch(/View-only links need the online version/)
  })
})
