// The share builder's moves from the navigation audit: Share › More's two print items are folds at
// the foot of Share › 3D print (SHARE-9); old links still land, and the move is in MOVED_NOTES.

import { describe, expect, it } from 'vitest'
import features from '../features.json'
import { areaById, TAB_FOLDS, TAB_PARTS } from '../menu'
import { MOVED_NOTES } from '../moved'
import { parseHash, unknownHash } from '../route'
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
