// Easements in Review › Checks: the works on an easement drawn under Site › Existing features, as rows to
// confirm. Site › Existing features' "To check" list works them out (src/site/warnings.ts); the rows here
// say the same thing in the same words, so the two lists never disagree about an easement.

import type { SiteWarning } from '../site/warnings'
import type { CheckResult, Pathway, Source } from './types'

const HOUSING_CODE: Source = { clause: 'Housing Code cl 3.2(1)(d)', confidence: 'read', asAt: 'NSW legislation, as at 29 Aug 2025' }
const ON_TITLE: Source = { clause: 'The easement’s terms on the title (ask council)', confidence: 'secondary', asAt: 'Site › Existing features' }

/** The id of the row for an easement feature. */
const easementRowId = (feature: string) => `easement:${feature}`

/** One row to confirm for each easement the works reach onto. */
export function easementRows(warnings: SiteWarning[], pathway: Pathway): CheckResult[] {
  return warnings
    .filter(w => w.kind === 'easement')
    .map((w): CheckResult => ({
      id: easementRowId(w.feature),
      title: w.text,
      status: 'warn',
      value: `${w.overlap >= 10 ? w.overlap.toFixed(0) : w.overlap.toFixed(1)} m² over it`,
      limit: pathway === 'cdc' ? 'Not allowed over a registered easement under the Housing Code' : 'Usually needs the consent of whoever it serves',
      note: w.detail,
      source: pathway === 'cdc' ? HOUSING_CODE : ON_TITLE,
      confirmable: true,
      // A tick holds while the same works cover the same area of it.
      about: `${w.works}|${w.overlap.toFixed(1)}`,
      aboutWhat: 'what sits on the easement',
    }))
}
