// nav-phone-08: the phone's list of floors is a list box whose choices are the floors themselves:
// the list items around them are left out of what a screen reader is told (role none), as a list
// box may hold only options, and the arrow keys still move between the options.

import { describe, expect, it } from 'vitest'
import { fakePage, fakePages } from '../../__tests__/fakePage'
import { splitLevels } from '../../plan/__tests__/fixtures'
import { PhoneLevelChip } from '../PlanChips'

describe('the phone’s list of floors', () => {
  fakePages()

  it('holds only options', async () => {
    const plan = splitLevels()
    const page = fakePage()
    await page.render(<PhoneLevelChip plan={plan} level={plan.levels[0].id} rl={10} />)
    await page.box.all().find(n => n.attributes['aria-haspopup'] === 'listbox')!.click()
    const list = page.box.all().find(n => n.attributes.role === 'listbox')!
    const items = list.childNodes
    expect(items.length).toBe(plan.levels.length)
    for (const li of items) {
      expect(li.nodeName).toBe('LI')
      expect(li.attributes.role).toBe('none')
      expect(li.childNodes.map(c => c.attributes.role)).toEqual(['option'])
    }
  })
})
