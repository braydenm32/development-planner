// The PDF plans someone with a share link gets: the owner's paper, pages, floor plan scale, furniture
// and sketch, as they left them in Share › Plans (PDF). The choices travel with the link.

import { pdfChoices, type PdfInput } from '../components/printFiles'
import type { PrintPrefs } from '../print/prefs'
import { planPages } from '../share/pages'

/** What the PDF is drawn from. Throws a plain message when the owner left every page out: only they can tick one. */
export function sharedPdfInput(p: Pick<PdfInput, 'plan' | 'survey' | 'terrain' | 'earth' | 'up'>, print: PrintPrefs): PdfInput {
  const pages = planPages(p.plan)
  if (pages.every(x => !x.drawn || print.leaveOut?.includes(x.key))) throw new Error('The owner has left every page out of the PDF plans. Ask them to tick the ones you need.')
  return { ...p, ...pdfChoices(print) }
}
