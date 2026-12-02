# Building up a trade from what it is made of

A built-up line keeps its id, group, label, quantity, target and quote. Only its estimate changes:
the sum of its components (`amount = qty × price`), its rate shown as estimate ÷ quantity, and its
materials and labour split taken from the components. `cladding.ts` is the worked example: copy it.

## The files for trade `<trade>`
- `src/costs/takeoff/<trade>.ts`: `<trade>Takeoff(plan, q)` returns what the trade counts, or null
  with nothing to count. A pure function: reuse `q` (src/plan/quantities.ts), `levelSummaries`,
  `roofGeometry`, `planarFaces`; never copy geometry. If `q` lacks something, add one field to
  `designQuantities` (as `outsideOpenings` was) and leave the existing fields as they are. Keep it
  cheap: it runs with the estimate's quantities (quantitiesFor, memoised by plan), never mid-drag.
- `src/costs/buildup/<trade>.ts`, registered in `index.ts` (add a new trade at the end of `TRADES`). It has:
  - `rates`: the flat rate ids whose lines it builds up (`'wall-brick'` …). Listing a rate here
    hides its flat rate in More › Rates (unless a project changed it) and shows the prices instead.
  - `prices`: a `P` object of `StartingPrice`s, ids starting with the trade's short name
    (`clad-`), then `prices: Object.values(P)`.
  - `build(ctx, takeoff)`: the components for one line, or null to leave it flat. `ctx` has the
    line id, its flat `rate` (which product it is), its `qty`, the `choices` and `price(id)`.
- `src/costs/__tests__/<trade>.test.ts`: your tests (see below).

## A price
`{ id, trade, label, unit, price, kind, source, finish? }`: NSW, GST included, what the trade pays or
charges before the builder's margin, December 2026. Units: `m² m m³ each thousand bag L share`.
`kind` is `'materials'` or `'labour'`. `source` names a page you opened (add it to `PRICE_SOURCES`
in src/costs/prices.ts) or starts "Rough figure:" and says why. `finish: true` scales with
Materials › Finish. Never tune a price to hit a total.

## A component
`part(ctx, P.x, qty, label?)` from `./parts`. Put waste in the quantity and say it in the words:
`part(ctx, P.faceBricks, withWaste(laid, 0.05), 'Face bricks, about 50 a m², with 5% waste')`.
A price used twice in a line needs its own `id` (5th argument). End every trade's list with
`sundries(ctx, P.sundries, parts)`: fixings and sundries as a share of the materials before it.
`nonZero(parts)` drops components with nothing in them.

## What the foundation already does
- The estimate calls your `build` only when the line's qty > 0 and your take-off isn't null.
- A quote replaces the line; a flat rate the project changed wins (the line says so, with Clear it).
- Review › Estimate folds the components under the line; More › Rates lists your prices under
  "<label>: what it's made of"; the CSV puts a row per component under the line, money columns
  empty; per-project prices are saved in `costs.prices` and checked on load (`normalizeCosts`).

## Tests every trade adds
1. A line worked out by hand on a made-up house, quantities from the plan's own numbers, pinned.
2. Each component's amount is qty × price; they add up to the line; rate × qty = estimate.
3. Nothing else moves: every line outside your trade identical with and without the take-off
   (see `nothing else moves` in `__tests__/buildup.test.ts`).
4. The registry test in `__tests__/buildup.test.ts` lists every trade and expects each to have
   rates and prices: add a new trade's id there.
Never put real lot data in a test: use `src/plan/__tests__/fixtures.ts` or the example project.
