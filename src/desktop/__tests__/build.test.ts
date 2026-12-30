// What the desktop app is built with, read from its own files: the kinds of file its Rust side lets
// it save cover every download the app makes; its workflows run only actions pinned to a commit,
// and build the web part where no secret is; and the Mac app asks for the macOS it needs.

import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(path, 'utf8')

describe('the kinds of file the desktop app may save', () => {
  it('are all the kinds the app has a download for', () => {
    const list = /const SAVE_KINDS[^=]*= &\[([^\]]*)\]/.exec(read('src-tauri/src/allow.rs'))![1]
    const allowed = [...list.matchAll(/"(\w+)"/g)].map(m => m[1])
    // Every file that saves something, and one that only names what is saved.
    const sources = readdirSync('src', { recursive: true, encoding: 'utf8' })
      .map(f => `src/${f.replaceAll('\\', '/')}`)
      .filter(f => /\.tsx?$/.test(f) && !f.includes('__tests__'))
      .filter(f => /\bsaveFile\(/.test(read(f)) || f === 'src/basix/basix.ts')
    expect(sources.length).toBeGreaterThan(8)
    const made = new Set<string>()
    for (const f of sources)
      for (const line of read(f).split('\n'))
        if (!/\bimport\b|^\s*(\/\/|\*)|https?:/.test(line)) for (const m of line.matchAll(/(?<![\d.])\.(?!com\b)([a-z\d]{2,5})[`'"]/g)) made.add(m[1])
    expect([...made].sort()).toEqual(expect.arrayContaining(['3mf', 'csv', 'dae', 'dxf', 'glb', 'ifc', 'json', 'pdf', 'stl', 'txt', 'zip']))
    expect([...made].filter(k => !allowed.includes(k))).toEqual([])
  })
})

describe('the workflows', () => {
  const files = readdirSync('.github/workflows').map(f => ({ f, text: read(`.github/workflows/${f}`) }))

  it('run only actions pinned to a full commit, with the version beside it', () => {
    const uses = files.flatMap(({ f, text }) => [...text.matchAll(/uses: *(.*)/g)].map(m => `${f}: ${m[1]}`))
    expect(uses.length).toBeGreaterThan(10)
    expect(uses.filter(u => !/@[0-9a-f]{40} # v\d[\d.]*$/.test(u.trim()))).toEqual([])
  })

  it('build the desktop app’s web part once, in a step with no secrets', () => {
    const text = files.find(x => x.f === 'desktop.yml')!.text
    const steps = text.split(/\n {6}- /)
    const web = steps.filter(s => s.includes('npm run build'))
    expect(web).toHaveLength(1)
    expect(web[0]).not.toContain('secrets.')
    // Tauri would run npm run build again, beside the secrets, unless it is told not to.
    const builds = text.split('\n').filter(l => /^\s*npx tauri build/.test(l))
    expect(builds).toHaveLength(4)
    for (const b of builds) expect(b).toContain('--config "$WEB_BUILT"')
    expect(text.match(/WEB_BUILT: '\{"build":\{"beforeBuildCommand":""\}\}'/g)).toHaveLength(2)
  })
})

describe('the Mac app', () => {
  it('asks for macOS 13.3, whose web engine the app’s code needs, and says so where it is offered', () => {
    expect(JSON.parse(read('src-tauri/tauri.conf.json')).bundle.macOS.minimumSystemVersion).toBe('13.3')
    expect(read('README.md')).toContain('The Mac app needs macOS 13.3 or later')
    expect(read('.github/workflows/desktop.yml')).toContain('body: The Mac app needs macOS 13.3 or later.')
  })
})
