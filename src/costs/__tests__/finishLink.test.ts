import { describe, expect, it } from 'vitest'
import { lookForPrice, lookText, priceForLook, pricedText } from '../finishLink'

// REVIEW-3, DRAW-6: Finishes and Materials each name the other's choice and offer to match it, never by themselves.
describe('Finishes and Materials, linked', () => {
  it('says each side in words', () => {
    expect(pricedText({ walls: 'brick', roof: 'colorbond' })).toBe('brick veneer walls and a Colorbond roof')
    expect(lookText({ walls: 'weatherboard', roof: 'tiles' })).toBe('weatherboard walls and a tiled roof')
  })

  it('offers to price the look only where the cladding or roof differ and have a partner', () => {
    expect(priceForLook({ walls: 'weatherboard', roof: 'metal' }, { walls: 'brick', roof: 'colorbond' })).toEqual({ walls: 'weatherboard' })
    expect(priceForLook({ walls: 'brick', roof: 'tiles' }, { walls: 'double-brick', roof: 'terracotta' })).toEqual({})
    // A plain or rendered look has no one price to match.
    expect(priceForLook({ walls: 'render', roof: 'plain' }, { walls: 'brick', roof: 'colorbond' })).toEqual({})
  })

  it('offers to show what’s priced only where it differs and has a partner', () => {
    expect(lookForPrice({ walls: 'brick', roof: 'terracotta' }, { walls: 'plain', roof: 'metal' })).toEqual({ walls: 'brick', roof: 'tiles' })
    expect(lookForPrice({ walls: 'fibre-cement', roof: 'colorbond' }, { walls: 'render', roof: 'metal' })).toEqual({})
  })
})
