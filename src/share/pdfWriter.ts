/**
 * A small vector PDF writer: lines, filled shapes and Helvetica text, which is all a
 * plan drawing needs. Units are millimetres from the bottom-left of the page.
 */

// Helvetica and Helvetica-Bold advance widths (per 1000 em) for characters 32 to 126.
const HELV = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584,
  584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667,
  611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500,
  722, 500, 500, 500, 334, 260, 334, 584,
]
const HELV_BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584,
  584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667,
  611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556,
  778, 556, 556, 500, 389, 280, 389, 584,
]
// The same for the rest of the fonts' WinAnsi set, codes 128 to 255: accents, curly quotes, fractions
// and signs. Codes 160 to 255 are the character's own number; these are the ones at 128 to 159.
const WIN_128 = '€\0‚ƒ„…†‡ˆ‰Š‹Œ\0Ž\0\0‘’“”•–—˜™š›œ\0žŸ'
const HELV_128 = [
  556, 350, 222, 556, 333, 1000, 556, 556, 333, 1000, 667, 333, 1000, 350, 611, 350, 350, 222, 222, 333, 333, 350, 556, 1000, 333, 1000, 500, 333,
  944, 350, 500, 667, 278, 333, 556, 556, 556, 556, 260, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 556, 537, 278, 333,
  333, 365, 556, 834, 834, 834, 611, 667, 667, 667, 667, 667, 667, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278, 722, 722, 778, 778, 778, 778,
  778, 584, 778, 722, 722, 722, 722, 667, 667, 611, 556, 556, 556, 556, 556, 556, 889, 500, 556, 556, 556, 556, 278, 278, 278, 278, 556, 556, 556,
  556, 556, 556, 556, 584, 611, 556, 556, 556, 556, 500, 556, 500,
]
const HELV_BOLD_128 = [
  556, 350, 278, 556, 500, 1000, 556, 556, 333, 1000, 667, 333, 1000, 350, 611, 350, 350, 278, 278, 500, 500, 350, 556, 1000, 333, 1000, 556, 333,
  944, 350, 500, 667, 278, 333, 556, 556, 556, 556, 280, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 611, 556, 278, 333,
  333, 365, 556, 834, 834, 834, 611, 722, 722, 722, 722, 722, 722, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278, 722, 722, 778, 778, 778, 778,
  778, 584, 778, 722, 722, 722, 722, 667, 667, 611, 556, 556, 556, 556, 556, 556, 889, 556, 556, 556, 556, 556, 278, 278, 278, 278, 611, 611, 611,
  611, 611, 611, 611, 584, 611, 611, 611, 611, 611, 556, 611, 556,
]

// Characters the fonts don't have, as the nearest they do.
const NEAREST: Record<string, string> = {
  '−': '-', '‐': '-', '‑': '-', '‒': '–', '―': '—',
  '≤': '<=', '≥': '>=', '≈': '~', '→': '->', '←': '<-',
  '′': "'", '″': '"', 'ʼ': '’', '‛': '‘', '‟': '“', '⁄': '/', '∕': '/',
  'Ł': 'L', 'ł': 'l', 'Đ': 'D', 'đ': 'd', 'ı': 'i', 'Ħ': 'H', 'ħ': 'h', 'ẞ': 'SS',
  '⌀': 'Ø', '∅': 'Ø', '●': '•', '▪': '•', '■': '•', '◦': '•', '∙': '·', '⋅': '·',
}

/** A character's WinAnsi code, or 0 when the fonts don't have it. */
function winCode(ch: string): number {
  const c = ch.codePointAt(0)!
  if ((c >= 32 && c <= 126) || (c >= 160 && c <= 255)) return c
  const i = c > 255 ? WIN_128.indexOf(ch) : -1
  return i < 0 ? 0 : 128 + i
}

/**
 * Text as the page's fonts can write it, in WinAnsi codes. A character they don't have is written
 * as its nearest (⅓ as 1/3, ő as o); one with no Latin near it (a Greek or Chinese letter, an
 * emoji) can't be written and stays a "?".
 */
function winAnsi(s: string): number[] {
  const out: number[] = []
  const put = (t: string): boolean => {
    const codes = [...t].map(winCode)
    if (codes.some(c => !c)) return false
    out.push(...codes)
    return true
  }
  for (const ch of s.normalize('NFC')) {
    if (put(ch)) continue
    // Marks on their own, joiners and emoji variants show nothing by themselves.
    if (/[\p{Mn}\p{Cf}]/u.test(ch)) continue
    if (/\s/.test(ch)) out.push(32)
    else if (NEAREST[ch]) put(NEAREST[ch])
    else {
      // The letter without its marks, a ligature as its letters, a fraction as its figures (2⅓ as 2 1/3).
      const near = ch.normalize('NFKD').replace(/\p{Mn}/gu, '').replace(/⁄/g, '/')
      const last = out[out.length - 1]
      if (!put(near.includes('/') && last >= 48 && last <= 57 ? ` ${near}` : near)) out.push(63)
    }
  }
  return out
}

export type Font = 'regular' | 'bold'

export function textWidth(s: string, size: number, font: Font = 'regular'): number {
  const [low, high] = font === 'bold' ? [HELV_BOLD, HELV_BOLD_128] : [HELV, HELV_128]
  let w = 0
  for (const c of winAnsi(s)) w += c < 128 ? low[c - 32] : high[c - 128]
  return (w / 1000) * size
}

/** Break `s` into lines no wider than `width` mm at `size`, at spaces (a word longer than the line stays whole). */
export function wrapText(s: string, width: number, size: number, font: Font = 'regular'): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of s.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (line && textWidth(next, size, font) > width) {
      lines.push(line)
      line = word
    } else line = next
  }
  if (line) lines.push(line)
  return lines
}

/**
 * Words set to fit a space: in at most `max` lines no wider than `width`, a size or two smaller
 * where that is what it takes, and ending in "…" where even that won't hold them.
 */
export function fitText(s: string, width: number, size: number, font: Font = 'regular', max = 1): { size: number; lines: string[] } {
  const wide = (l: string, at: number) => textWidth(l, at, font) > width + 1e-6
  for (const k of [1, 0.9, 0.8, 0.72]) {
    const lines = wrapText(s, width, size * k, font)
    if (lines.length <= max && !lines.some(l => wide(l, size * k))) return { size: size * k, lines }
  }
  const small = size * 0.72
  const lines = wrapText(s, width, small, font)
  const cut = lines.length > max
  return {
    size: small,
    lines: lines.slice(0, max).map((l, i) => {
      if (!wide(l, small) && !(cut && i === max - 1)) return l
      let t = l
      while (t && wide(`${t}…`, small)) t = t.slice(0, -1).trimEnd()
      return `${t.replace(/[\s,]+$/, '')}…`
    }),
  }
}

const PT = 72 / 25.4
const n = (v: number) => {
  const s = v.toFixed(2)
  return s === '-0.00' ? '0' : s.replace(/\.?0+$/, '')
}

function encodeText(s: string): string {
  let out = ''
  for (const c of winAnsi(s)) {
    const ch = String.fromCharCode(c)
    if (ch === '(' || ch === ')' || ch === '\\') out += `\\${ch}`
    else out += c < 128 ? ch : `\\${c.toString(8)}`
  }
  return out
}

/** The document's title, for the viewer's window: any character at all, in UTF-16 when it isn't plain ASCII. */
function encodeTitle(s: string): string {
  if (/^[\x20-\x7e]*$/.test(s)) return `(${encodeText(s)})`
  let hex = 'FEFF'
  for (let i = 0; i < s.length; i++) hex += s.charCodeAt(i).toString(16).padStart(4, '0')
  return `<${hex.toUpperCase()}>`
}

export type RGB = [number, number, number]

/** A JPEG to place on a page (the aerial photo under the site plan). */
export interface PdfImage {
  jpeg: Uint8Array
  width: number
  height: number
}

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))
/** Written as hex, so the file stays plain text like the rest of it. */
const hexOf = (b: Uint8Array) => {
  const out: string[] = []
  for (let i = 0; i < b.length; i += 40) {
    let line = ''
    for (let j = i; j < Math.min(i + 40, b.length); j++) line += HEX[b[j]]
    out.push(line)
  }
  return out.join('\n')
}

export interface TextOptions {
  size?: number
  font?: Font
  align?: 'left' | 'center' | 'right'
  /** Degrees anticlockwise. */
  angle?: number
  color?: RGB
  /** Vertical placement of `y`: the baseline, or the middle of capital letters. */
  baseline?: 'alphabetic' | 'middle'
  /** A patch of this colour under the words, so lines they cross don't strike them through. */
  back?: RGB
}

/** A box on the paper (mm): [x0, y0, x1, y1]. */
export type Box = [number, number, number, number]

export interface TextPlace {
  font?: Font
  align?: 'left' | 'center' | 'right'
  baseline?: 'alphabetic' | 'middle'
  /** Degrees anticlockwise. */
  angle?: number
}

/**
 * The boxes a line of text takes as PdfPage.text places it: one when it runs level or straight up,
 * a run of small ones along it when it is turned, so a sloping label isn't taken for the whole box around it.
 */
export function textBoxes(x: number, y: number, s: string, size: number, o: TextPlace = {}): Box[] {
  const w = textWidth(s, size, o.font)
  const dx = o.align === 'center' ? -w / 2 : o.align === 'right' ? -w : 0
  const dy = o.baseline === 'middle' ? -size * 0.35 : 0
  const a = ((o.angle ?? 0) * Math.PI) / 180
  const c = Math.cos(a)
  const sn = Math.sin(a)
  const n = Math.min(Math.abs(c), Math.abs(sn)) < 0.02 ? 1 : Math.max(1, Math.ceil(w / size))
  return Array.from({ length: n }, (_, i): Box => {
    const xs: number[] = []
    const ys: number[] = []
    for (const [u, v] of [
      [dx + (w * i) / n, dy - size * 0.2],
      [dx + (w * (i + 1)) / n, dy - size * 0.2],
      [dx + (w * (i + 1)) / n, dy + size * 0.75],
      [dx + (w * i) / n, dy + size * 0.75],
    ]) {
      xs.push(x + u * c - v * sn)
      ys.push(y + u * sn + v * c)
    }
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
  })
}

export class PdfPage {
  readonly width: number
  readonly height: number
  private ops: string[] = []
  /** The images this page draws, by their resource name. */
  readonly images = new Map<string, PdfImage>()
  /** The box of each line of text on it (mm), so a label can keep clear of the ones before it (./labels.ts). */
  readonly words: Box[] = []

  constructor(width: number, height: number) {
    this.width = width
    this.height = height
  }

  get content(): string {
    return this.ops.join('\n')
  }

  save() {
    this.ops.push('q')
    return this
  }
  restore() {
    this.ops.push('Q')
    return this
  }
  lineWidth(mm: number) {
    this.ops.push(`${n(mm * PT)} w`)
    return this
  }
  stroke(c: RGB) {
    this.ops.push(`${c.map(n).join(' ')} RG`)
    return this
  }
  fill(c: RGB) {
    this.ops.push(`${c.map(n).join(' ')} rg`)
    return this
  }
  dash(pattern: number[] = []) {
    this.ops.push(`[${pattern.map(v => n(v * PT)).join(' ')}] 0 d`)
    return this
  }
  /** Round joins and caps look better on plans. */
  round() {
    this.ops.push('1 J 1 j')
    return this
  }

  private path(pts: [number, number][], close: boolean) {
    if (pts.length < 2) return false
    this.ops.push(`${n(pts[0][0] * PT)} ${n(pts[0][1] * PT)} m`)
    for (let i = 1; i < pts.length; i++) this.ops.push(`${n(pts[i][0] * PT)} ${n(pts[i][1] * PT)} l`)
    if (close) this.ops.push('h')
    return true
  }

  polyline(pts: [number, number][]) {
    if (this.path(pts, false)) this.ops.push('S')
    return this
  }
  line(a: [number, number], b: [number, number]) {
    return this.polyline([a, b])
  }
  /** Close and draw one or more rings; `mode` is stroke, fill, or both. Holes need even-odd rings. */
  shape(rings: [number, number][][], mode: 'stroke' | 'fill' | 'both') {
    let any = false
    for (const r of rings) any = this.path(r, true) || any
    if (any) this.ops.push(mode === 'stroke' ? 'S' : mode === 'fill' ? 'f*' : 'B*')
    return this
  }
  /** Draw only inside these rings until the matching restore(). */
  clip(rings: [number, number][][]) {
    let any = false
    for (const r of rings) any = this.path(r, true) || any
    if (any) this.ops.push('W n')
    return this
  }
  rect(x: number, y: number, w: number, h: number, mode: 'stroke' | 'fill' | 'both') {
    return this.shape(
      [
        [
          [x, y],
          [x + w, y],
          [x + w, y + h],
          [x, y + h],
        ],
      ],
      mode,
    )
  }
  /** A circle as a polygon of `n` sides (more for big circles that would show their facets). */
  circle(cx: number, cy: number, r: number, mode: 'stroke' | 'fill' | 'both', n = 24) {
    const pts: [number, number][] = []
    for (let i = 0; i < n; i++) pts.push([cx + r * Math.cos((i / n) * 2 * Math.PI), cy + r * Math.sin((i / n) * 2 * Math.PI)])
    return this.shape([pts], mode)
  }

  /**
   * Draw a JPEG: its bottom-left corner at `at`, its bottom edge along `right` and its left edge
   * along `up` (paper millimetres), so a picture can go on turned and stretched to fit a drawing.
   */
  image(img: PdfImage, at: [number, number], right: [number, number], up: [number, number]) {
    const name = `Im${this.images.size + 1}`
    this.images.set(name, img)
    this.ops.push('q', `${[right[0], right[1], up[0], up[1], at[0], at[1]].map(v => n(v * PT)).join(' ')} cm`, `/${name} Do`, 'Q')
    return this
  }

  text(x: number, y: number, s: string, o: TextOptions = {}) {
    const size = o.size ?? 3
    const font = o.font ?? 'regular'
    const w = textWidth(s, size, font)
    const dx = o.align === 'center' ? -w / 2 : o.align === 'right' ? -w : 0
    const dy = o.baseline === 'middle' ? -size * 0.35 : 0
    const a = ((o.angle ?? 0) * Math.PI) / 180
    const c = Math.cos(a)
    const sn = Math.sin(a)
    const tx = x + dx * c - dy * sn
    const ty = y + dx * sn + dy * c
    if (o.back && w > 0) {
      const at = (u: number, v: number): [number, number] => [tx + u * c - v * sn, ty + u * sn + v * c]
      const [m, low, high] = [size * 0.15, -size * 0.24, size * 0.84]
      this.save().fill(o.back).shape([[at(-m, low), at(w + m, low), at(w + m, high), at(-m, high)]], 'fill').restore()
    }
    if (w > 0) this.words.push(...textBoxes(x, y, s, size, o))
    this.ops.push(
      'q',
      'BT',
      `/${font === 'bold' ? 'F2' : 'F1'} ${n(size * PT)} Tf`,
      `${(o.color ?? [0.12, 0.14, 0.17]).map(n).join(' ')} rg`,
      `${n(c)} ${n(sn)} ${n(-sn)} ${n(c)} ${n(tx * PT)} ${n(ty * PT)} Tm`,
      `(${encodeText(s)}) Tj`,
      'ET',
      'Q',
    )
    return this
  }
}

export class PdfDocument {
  private pages: PdfPage[] = []
  readonly title: string

  constructor(title: string) {
    this.title = title
  }

  addPage(widthMm: number, heightMm: number): PdfPage {
    const p = new PdfPage(widthMm, heightMm)
    this.pages.push(p)
    return p
  }

  output(): Uint8Array {
    const objects: string[] = []
    const add = (body: string) => {
      objects.push(body)
      return objects.length
    }
    const catalog = add('') // filled in below
    const pagesId = add('')
    const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
    const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')
    const kids: number[] = []
    for (const p of this.pages) {
      const stream = p.content
      const contents = add(`<< /Length ${new TextEncoder().encode(stream).length} >>\nstream\n${stream}\nendstream`)
      const xobjects = [...p.images].map(([name, img]) => {
        const data = `${hexOf(img.jpeg)}>`
        const id = add(
          `<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length ${data.length} >>\nstream\n${data}\nendstream`,
        )
        return `/${name} ${id} 0 R`
      })
      const xobj = xobjects.length ? ` /XObject << ${xobjects.join(' ')} >>` : ''
      kids.push(
        add(
          `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${n(p.width * PT)} ${n(p.height * PT)}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >>${xobj} >> /Contents ${contents} 0 R >>`,
        ),
      )
    }
    // The language, so a screen reader says the words with the right voice, and the title in the
    // viewer's window instead of the file name (WCAG 3.1.1 and 2.4.2 for documents). The pages are
    // not tagged: drawings are pictures, and the text sheets have no structure tree yet.
    objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R /Lang (en-AU) /ViewerPreferences << /DisplayDocTitle true >> >>`
    objects[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map(k => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`
    const info = add(`<< /Title ${encodeTitle(this.title)} /Producer (Contour and Gable) >>`)

    const enc = new TextEncoder()
    let body = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'
    const offsets: number[] = []
    let length = enc.encode(body).length
    const parts: string[] = [body]
    objects.forEach((o, i) => {
      offsets.push(length)
      const chunk = `${i + 1} 0 obj\n${o}\nendobj\n`
      parts.push(chunk)
      length += enc.encode(chunk).length
    })
    const xref = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`, ...offsets.map(o => `${String(o).padStart(10, '0')} 00000 n \n`)].join('')
    parts.push(xref, `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${length}\n%%EOF\n`)
    body = parts.join('')
    return enc.encode(body)
  }
}
