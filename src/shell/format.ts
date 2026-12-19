// Number formats the strip and the Overview share with the panels (CALM 8).
//
// The house rules, so a figure can be matched by eye from one screen to the next (AX-35, LD-27,
// LF-21):
// - Floor and room areas: m² to 2 decimals (`m2`), headings and chips included.
// - The block's own area: whole m² (`siteM2`), as Site › Block, the Overview and the PDF write it.
// - Heights, depths and distances read off the design: metres to 2 decimals (`metres`). Millimetres
//   are for what is typed or built to (number boxes, wall and opening sizes, lengths drawn on the
//   plan): `mm`, or `mmText` with its unit.
// - Levels: always "RL" first, to 2 decimals (`rlText`).
// - Grades: "1 in 7.9 (13%)" (gradeText in src/lib/drape.ts); batters stay "1 in 2".
// - Money: src/costs/format.ts.

/** Floor areas, as the Rooms & areas panel shows them. */
export const m2 = (v: number) => `${v.toFixed(2)} m²`

/** The block's area, in whole square metres: "810 m²". */
export const siteM2 = (v: number) => `${Math.round(v)} m²`

/** A height, depth or distance read off the design: "1.25 m". */
export const metres = (v: number) => `${v.toFixed(2)} m`

/** A length in whole millimetres, as typed or built to: "1250". */
export const mm = (m: number) => String(Math.round(m * 1000))

/** A length in whole millimetres with its unit: "1250 mm". */
export const mmText = (m: number) => `${mm(m)} mm`

/** A level: "RL 12.34". */
export const rlText = (v: number) => `RL ${v.toFixed(2)}`

/** "east, north and west" */
export const andList = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)

/** Which boundaries, in words: "the south boundary", "the north and east boundaries". */
export const boundaryText = (sides: string[]) => `the ${andList(sides)} boundar${sides.length > 1 ? 'ies' : 'y'}`

/** Today's date in long form, as files and printouts are dated: "2 December 2026". */
export const todayText = () => new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' })

/** The earth left over when it's no more than the slab's own bed: said plainly, never as a warning. */
export const slabBedText = (net: number, bed: number) => `${Math.abs(net).toFixed(1)} m³ to take away is the slab’s own ${mmText(bed)} bed (the site scrape under it)`

/** What's left over after levelling, as the Ground panel words it: "160.2 m³ to take away". */
export const netText = (net: number) => `${Math.abs(net).toFixed(1)} m³ ${net >= 0 ? 'to take away' : 'to bring in'}`

/**
 * Cut and fill within the balance tolerance, in the one sentence every place uses (Design › Ground ›
 * Cut and fill, Overview, the strip): "Cut and fill about balance: 1.3 m³ to bring in."
 */
export const aboutBalanceText = (net: number) => `C${balanceWords(net).slice(1)}.`

/** The same, inside a line: "cut and fill about balance: 1.3 m³ to bring in", or "cut and fill balance". */
export const balanceWords = (net: number) => `cut and fill ${aboutWords(net)}`

/** After the cut and fill's own figures (Place): "about balance: 1.3 m³ to bring in", or "balance". */
export const aboutWords = (net: number) => (Math.abs(net) < 0.05 ? 'balance' : `about balance: ${netText(net)}`)

/** Earth taken away or brought in on purpose (Design › Ground › Cut and fill's tick), as Cut and fill says it: "83.9 m³ to take away, as you mean to". */
export const keptText = (net: number) => `${netText(net)}, as you mean to`
