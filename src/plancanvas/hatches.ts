// Hatches the stylesheets fill things of the plan with by name (App.css): a floor on piers, a retaining
// wall. In the plan's own drawing (PlanEditor) for what is SVG, and here for the sheets (sheet.ts).

import type { Defs, Hatch } from './picture'

export const PLAN_HATCHES: Defs & { items: Hatch[] } = {
  t: 'defs',
  items: [
    { t: 'hatch', id: 'piers-hatch', gap: 7, transform: 'rotate(45)', ground: '#f4efe4', ink: '#ddd2bd', width: 2 },
    { t: 'hatch', id: 'retaining-hatch', gap: 5, transform: 'rotate(45)', ground: '#cbbfa8', ink: '#8a7a62', width: 1.6 },
  ],
}
