// Every stylesheet is in src/styles.ts and nowhere else, which fixes the order they apply in. One
// imported by its component would load with that panel, after the rest, and override rules it
// used to sit under.

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const src = fileURLToPath(new URL('..', import.meta.url))

function cssIn(dir: string): string[] {
  let out: string[] = []
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) out = out.concat(cssIn(p))
    else if (name.endsWith('.css')) out.push(relative(src, p).split(sep).join('/'))
  }
  return out
}

describe('the stylesheets', () => {
  const listed = [...readFileSync(join(src, 'styles.ts'), 'utf8').matchAll(/^import '\.\/(.+\.css)'$/gm)].map(m => m[1])

  it('are all listed in src/styles.ts, once each', () => {
    expect(cssIn(src).filter(f => !listed.includes(f))).toEqual([])
    expect(listed.filter((f, i) => listed.indexOf(f) !== i)).toEqual([])
    expect(listed.filter(f => !cssIn(src).includes(f))).toEqual([])
  })

  it('are imported nowhere else', () => {
    const elsewhere: string[] = []
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name)
        if (statSync(p).isDirectory()) walk(p)
        else if (/\.tsx?$/.test(name) && p !== join(src, 'styles.ts') && /^import\s+['"][^'"]+\.css['"]/m.test(readFileSync(p, 'utf8'))) elsewhere.push(relative(src, p).split(sep).join('/'))
      }
    }
    walk(src)
    expect(elsewhere).toEqual([])
  })

  it('never put inherit (or another CSS-wide word) in a font shorthand with other parts, which browsers drop', () => {
    // The build's CSS minifier folds a font-family after it into the one bad line, so it goes too.
    const bad = cssIn(src).flatMap(f =>
      [...readFileSync(join(src, f), 'utf8').matchAll(/(?:^|[;{\s])font:\s*([^;}]+)/g)]
        .map(m => m[1].trim())
        .filter(v => /\b(inherit|initial|unset|revert)\b/.test(v) && v.split(/\s+/).length > 1)
        .map(v => `${f}: font: ${v}`),
    )
    expect(bad).toEqual([])
  })

  it('load before the app, from src/main.tsx', () => {
    const main = readFileSync(join(src, 'main.tsx'), 'utf8')
    // The first of the app's own files that main.tsx imports.
    const first = main.match(/^import (?:[^'\n]* from )?'\.[^'\n]*'$/m)?.[0]
    expect(first).toBe("import './styles'")
  })
})
