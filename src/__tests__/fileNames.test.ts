// Two modules whose names differ only in case (changePreview.ts, ChangePreview.tsx) are one file on
// a Mac or Windows disk: the desktop build breaks there though Linux passes. Keep them apart.

import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

function modules(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) modules(p, out)
    else if (/\.tsx?$/.test(name)) out.push(p.replace(/\.tsx?$/, ''))
  }
  return out
}

describe('module names', () => {
  it('never differ only in case', () => {
    const seen = new Map<string, string>()
    const clashes: string[] = []
    for (const m of modules('src')) {
      const k = m.toLowerCase()
      const other = seen.get(k)
      if (other && other !== m) clashes.push(`${other} / ${m}`)
      seen.set(k, m)
    }
    expect(clashes).toEqual([])
  })
})
