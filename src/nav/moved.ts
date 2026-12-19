// Tabs and More items that moved or were renamed, for the one-time "this has moved" notice.
// Append only.

export const MOVED_NOTES: { was: string; now: string; at: string }[] = [
  { was: 'Review › Estimate', now: 'Review › Costs', at: 'review/costs/estimate' },
  { was: 'Review › Quotes', now: 'Review › Costs, under Quotes', at: 'review/costs/quotes' },
  { was: 'Review › Materials', now: 'the Materials fold in Review › Costs', at: 'review/costs/materials' },
  { was: 'Review › More › Rates', now: 'the Rates fold at the foot of Review › Costs', at: 'review/costs/cost-rates' },
  { was: 'Review › More › About the estimate', now: 'the About the estimate fold at the foot of Review › Costs', at: 'review/costs/cost-about' },
]
