import { describe, expect, it } from 'vitest'
import { easementRows } from '../easements'
import { fixOf } from '../targets'
import { topicOf, WORD_OF } from '../topics'
import { notChecked } from '../rules'
import type { SiteWarning } from '../../site/warnings'

const onEasement: SiteWarning = { id: 'e1|easement', kind: 'easement', severity: 'attn', feature: 'e1', works: 'The house', text: 'The house on easement A', detail: 'The house covers 4.2 m² of easement. Check with council.', overlap: 4.2 }
const tree: SiteWarning = { ...onEasement, id: 't1|tpz', kind: 'tree', feature: 't1', text: 'A tree’s root zone · 12%' }

// REVIEW-5: what Site › Features flags about an easement is a row in Review › Checks, in the same words.
describe('easements in the checks', () => {
  it('lists works on an easement as a row to confirm, in Site’s words, and leaves the trees to their own rows', () => {
    const rows = easementRows([onEasement, tree], 'cdc')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ id: 'easement:e1', title: 'The house on easement A', note: onEasement.detail, confirmable: true })
    expect(WORD_OF[rows[0].status]).toBe('confirm')
    expect(rows[0].source.clause).toContain('cl 3.2(1)(d)')
    expect(topicOf(rows[0].id)).toBe('land')
    expect(fixOf(rows[0])).toMatchObject({ area: 'site', tab: 'features', feature: 'e1' })
  })

  it('no longer says easements are not checked', () => {
    expect(notChecked('cdc', null).join(' ')).not.toMatch(/easement/i)
  })
})
