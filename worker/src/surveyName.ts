// A shared survey without its file's name. The survey record (the app's SavedProject) starts with
// the name of the file it came from, which is often the block's street address, and a share link
// never shows it. Records are kept as the owner's app sent them, so the name is taken out as the
// record goes to a viewer, for old links too: `"fileName":"12 Example St.dxf"` goes as
// `"fileName":""` with spaces after it, the same number of bytes, so sizes and parts still agree.
// The record can be many MB, so it's done as it streams past, and stops looking once it's done.

const QUOTE = 0x22
const SLASH = 0x5c
const SPACE = 0x20
/** The key, after its opening quote. A quote inside a JSON string has a slash before it, so the survey's own text can't hold this. */
const KEY = new TextEncoder().encode('fileName":"')

/** Blanks the first `"fileName"` in JSON text given to it chunk by chunk, wherever the chunks fall. Changes the chunks in place. */
export function fileNameBlanker(): (chunk: Uint8Array) => void {
  let state: 'seek' | 'open' | 'name' | 'done' = 'seek'
  /** How much of KEY has matched; -1 before an opening quote. */
  let at = -1
  let escaped = false
  return chunk => {
    for (let i = 0; i < chunk.length && state !== 'done'; i++) {
      if (state === 'seek') {
        if (at < 0) {
          i = chunk.indexOf(QUOTE, i)
          if (i < 0) return
          at = 0
        } else if (chunk[i] === KEY[at]) {
          if (++at === KEY.length) state = 'open'
        } else at = chunk[i] === QUOTE ? 0 : -1
        continue
      }
      const c = chunk[i]
      const closes = c === QUOTE && !escaped
      escaped = c === SLASH && !escaped
      // The closing quote moves up to where the name began.
      chunk[i] = state === 'open' ? QUOTE : SPACE
      state = closes ? 'done' : 'name'
    }
  }
}

/** The reply with the survey file's name taken out. */
export function withoutFileName(res: Response): Response {
  const blank = fileNameBlanker()
  const body = res.body!.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, out) {
        const copy = chunk.slice()
        blank(copy)
        out.enqueue(copy)
      },
    }),
  )
  return new Response(body, { status: res.status, headers: res.headers })
}
