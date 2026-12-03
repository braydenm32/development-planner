#!/usr/bin/env node
// Exports nothing uses: every function, const, class or other value exported from src/ or
// worker/src/ must be imported by some other file (a test counts), or it should stop being
// exported (if its own file uses it) or go (if nothing does). Types and interfaces may stay
// exported. Lists each one as file:line name and exits 1 if there is any.
//
//   node scripts/check-exports.mjs          (part of `npm run lint`)
//   node scripts/check-exports.mjs --json   (the same list as JSON, for a script to work through)
//
// It reads the code with the TypeScript package's own parser (typescript/unstable/sync, the API
// of TypeScript 7, which package.json pins to 7.0.x), so it needs nothing installed. A name
// counts as used when another file reaches it in any of these ways:
//   - import { x }, import x (default), or import type { x }, from any file, tests included
//   - export { x } from or export * from, followed through to whoever imports it from there
//   - import('…'), vi.importActual('…') or typeof import('…'), whose result has .x read or { x }
//     taken from it anywhere in that file (a superset: it doesn't follow which variable holds it)
//   - import * as ns, with ns.x read (ns used any other way counts as every name)
//   - a part of the app the build or the Worker starts from: the page's <script> in index.html,
//     wrangler.toml's main, a file a Vite plugin names (the service worker), new Worker(new URL(…))
//     and ?worker imports. Every name in those counts.
//   - a script in scripts/ or worker/ that loads the file (scripts reach into the running app
//     with import('/src/…')), when the name appears anywhere in the script
//   - src/nav/features.json or src/nav/menu.ts naming the file and the name together, as in
//     "src/projects/session.ts (boot)"
// Exports in src/desktop/ aren't checked for now (what it imports still counts): a pull request
// that changes the desktop shell's files starts a desktop build.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import { API } from 'typescript/unstable/sync'
import { ModifierFlags, SyntaxKind } from 'typescript/unstable/ast'

const ROOT = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/')
const CONFIGS = ['tsconfig.app.json', 'tsconfig.test.json', 'tsconfig.worker.json', 'tsconfig.node.json']
/** Where an exported value must have a user. */
const CHECKED = /^(src|worker\/src)\//
const SKIPPED = /^src\/desktop\//
const WORD = /[A-Za-z_$][\w$]*/g

const read = rel => (existsSync(ROOT + rel) ? readFileSync(ROOT + rel, 'utf8') : '')
/** A path inside the repo, relative to it, or null (node_modules, or outside). */
function relative(name) {
  const n = name.replaceAll('\\', '/')
  if (n.includes('/node_modules/') || n.slice(0, ROOT.length).toLowerCase() !== ROOT.toLowerCase()) return null
  return n.slice(ROOT.length)
}

/** A module specifier to the file it names, or null for a package or anything not in the projects. */
function resolve(from, spec) {
  const bare = spec.replace(/[?#].*$/, '')
  let p
  if (bare.startsWith('.')) p = posix.join(posix.dirname(from), bare)
  else if (bare.startsWith('/')) p = bare.slice(1)
  else return null
  const stem = p.replace(/\.(m?js|jsx)$/, '')
  for (const c of [p, `${stem}.ts`, `${stem}.tsx`, `${p}/index.ts`, `${p}/index.tsx`]) if (files.has(c)) return c
  return null
}

const lineOf = (text, pos) => {
  let n = 1
  for (let i = text.indexOf('\n'); i !== -1 && i < pos; i = text.indexOf('\n', i + 1)) n++
  return n
}
const has = (node, flag) => ((node.modifierFlags ?? 0) & flag) !== 0
const nameOf = node => node.text ?? node.escapedText

/** Every name a binding (const { a, b: [c] } = …) declares. */
function bindingNames(name, out = []) {
  if (name.kind === SyntaxKind.Identifier) out.push(nameOf(name))
  else for (const el of name.elements ?? []) if (el.name) bindingNames(el.name, out)
  return out
}

/**
 * What a file exports and what it takes from other files.
 * exports: name -> { value, line, local?, from?: { spec, name } | { spec, all } }
 * uses: { spec, names?: string[], all?, props?, entry? }; props means "the names read off it in this file".
 */
function readModule(sf) {
  const text = sf.text
  const exports = new Map()
  const stars = []
  const uses = []
  const locals = new Map() // declared here: name -> is it a value
  const imported = new Map() // local name -> { spec, name }
  const namespaces = []
  const add = (name, e, node) => exports.has(name) || exports.set(name, { ...e, line: lineOf(text, node.end) })

  for (const st of sf.statements) {
    switch (st.kind) {
      case SyntaxKind.ImportDeclaration: {
        const spec = st.moduleSpecifier.text
        const clause = st.importClause
        const names = []
        if (clause?.name) {
          names.push('default')
          imported.set(nameOf(clause.name), { spec, name: 'default' })
        }
        const b = clause?.namedBindings
        if (b?.kind === SyntaxKind.NamespaceImport) {
          if (/^[./]/.test(spec)) namespaces.push({ spec, name: nameOf(b.name) }) // not a package's (three)
        } else
          for (const el of b?.elements ?? []) {
            const name = nameOf(el.propertyName ?? el.name)
            names.push(name)
            imported.set(nameOf(el.name), { spec, name })
          }
        uses.push({ spec, names, entry: /\?(shared)?worker\b/.test(spec) })
        break
      }
      case SyntaxKind.ExportDeclaration: {
        const spec = st.moduleSpecifier?.text
        const clause = st.exportClause
        if (!clause) stars.push(spec)
        else if (clause.kind === SyntaxKind.NamespaceExport) add(nameOf(clause.name), { value: !st.isTypeOnly, from: { spec, all: true } }, clause.name)
        else
          for (const el of clause.elements) {
            const value = !st.isTypeOnly && !el.isTypeOnly
            const local = nameOf(el.propertyName ?? el.name)
            add(nameOf(el.name), spec ? { value, from: { spec, name: local } } : { value, local }, el.name)
          }
        break
      }
      case SyntaxKind.ExportAssignment:
        if (!st.isExportEquals) add('default', { value: true, local: st.expression.kind === SyntaxKind.Identifier ? nameOf(st.expression) : undefined }, st.expression)
        break
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.ClassDeclaration:
      case SyntaxKind.EnumDeclaration:
      case SyntaxKind.ModuleDeclaration:
      case SyntaxKind.InterfaceDeclaration:
      case SyntaxKind.TypeAliasDeclaration: {
        if (st.name?.kind === SyntaxKind.StringLiteral) break // declare module '…'
        const value = st.kind !== SyntaxKind.InterfaceDeclaration && st.kind !== SyntaxKind.TypeAliasDeclaration
        const name = st.name && nameOf(st.name)
        if (name) locals.set(name, value || locals.get(name) === true)
        if (has(st, ModifierFlags.Export)) add(has(st, ModifierFlags.Default) ? 'default' : name, { value, local: name }, st.name ?? st)
        break
      }
      case SyntaxKind.VariableStatement:
        for (const d of st.declarationList.declarations)
          for (const name of bindingNames(d.name)) {
            locals.set(name, true)
            if (has(st, ModifierFlags.Export)) add(name, { value: true, local: name }, d.name)
          }
        break
    }
  }
  // export { x }: a value unless x is only a type here; an imported x is passed on from its file.
  for (const e of exports.values()) {
    if (e.from || !e.local) continue
    if (imported.has(e.local)) e.from = imported.get(e.local)
    else if (locals.get(e.local) === false) e.value = false
  }

  // Imports made inside the code: import('…') and typeof import('…').
  let readsProps = namespaces.length > 0
  for (const lit of sf.imports ?? []) {
    const p = lit.parent
    if (p.kind === SyntaxKind.CallExpression) {
      // Handed on from an exported function: whoever calls it may read anything.
      let top = p
      while (top.parent && top.parent.kind !== SyntaxKind.SourceFile) top = top.parent
      if (has(top, ModifierFlags.Export)) uses.push({ spec: lit.text, all: true })
      else uses.push({ spec: lit.text, props: true })
      readsProps = true
    } else if (p.kind === SyntaxKind.LiteralType && p.parent?.kind === SyntaxKind.ImportType) {
      let q = p.parent.qualifier
      while (q?.kind === SyntaxKind.QualifiedName) q = q.left
      if (q) uses.push({ spec: lit.text, names: [nameOf(q)] })
      else {
        uses.push({ spec: lit.text, props: true })
        readsProps = true
      }
    }
  }
  for (const m of text.matchAll(/\bimportActual\s*(?:<[^>]*>)?\s*\(\s*(['"])([^'"]+)\1/g)) {
    uses.push({ spec: m[2], props: true })
    readsProps = true
  }
  for (const m of text.matchAll(/\bnew\s+URL\(\s*(['"])([^'"]+)\1\s*,\s*import\.meta\.url/g)) uses.push({ spec: m[2], entry: true })

  // The names read off something in this file: .x, ['x'], { x } = and the strings handed to a call
  // (vi.spyOn(ns, 'x')). Only needed where a module object is in hand.
  const props = new Set()
  if (readsProps) {
    const nsNames = new Set(namespaces.map(n => n.name))
    const wholeNs = new Set()
    const visit = node => {
      switch (node.kind) {
        case SyntaxKind.PropertyAccessExpression:
          props.add(nameOf(node.name))
          break
        case SyntaxKind.QualifiedName:
          props.add(nameOf(node.right))
          break
        case SyntaxKind.ElementAccessExpression:
          if (node.argumentExpression?.kind === SyntaxKind.StringLiteral) props.add(node.argumentExpression.text)
          break
        case SyntaxKind.BindingElement:
          if (node.parent?.kind === SyntaxKind.ObjectBindingPattern) {
            const key = node.propertyName ?? node.name
            if (key.kind === SyntaxKind.Identifier || key.kind === SyntaxKind.StringLiteral) props.add(nameOf(key))
          }
          break
        case SyntaxKind.CallExpression:
          for (const a of node.arguments) if (a.kind === SyntaxKind.StringLiteral) props.add(a.text)
          break
        case SyntaxKind.Identifier: {
          const p = node.parent
          const inName = (p.kind === SyntaxKind.PropertyAccessExpression || p.kind === SyntaxKind.QualifiedName) && (p.name ?? p.right) === node
          const asObject = (p.kind === SyntaxKind.PropertyAccessExpression && p.expression === node) || (p.kind === SyntaxKind.QualifiedName && p.left === node)
          if (nsNames.has(nameOf(node)) && !inName && !asObject && p.kind !== SyntaxKind.NamespaceImport) wholeNs.add(nameOf(node))
        }
      }
      node.forEachChild(visit)
    }
    visit(sf)
    for (const n of namespaces) uses.push(wholeNs.has(n.name) ? { spec: n.spec, all: true } : { spec: n.spec, props: true })
  }
  return { exports, stars, uses, props, text }
}

// ---------------------------------------------------------------------------
// Reading every file the four projects hold.

const api = new API({ cwd: ROOT })
const files = new Map()
try {
  const snapshot = api.updateSnapshot({ openProjects: CONFIGS.map(c => ROOT + c) })
  for (const project of snapshot.getProjects()) {
    for (const name of project.program.getSourceFileNames()) {
      const rel = relative(name)
      if (rel && !files.has(rel)) files.set(rel, readModule(project.program.getSourceFile(name)))
    }
  }
} finally {
  api.close()
}

// ---------------------------------------------------------------------------
// Marking what is used, following re-exports to where each name is made.

const used = new Set() // `${file}\0${name}`

function markName(file, name, seen = new Set()) {
  const mod = files.get(file)
  const key = `${file}\0${name}`
  if (!mod || seen.has(key)) return
  seen.add(key)
  const e = mod.exports.get(name)
  if (e) {
    used.add(key)
    if (e.from) {
      const target = resolve(file, e.from.spec)
      if (e.from.all) markAll(target, seen)
      else markName(target, e.from.name, seen)
    }
    return
  }
  if (name !== 'default') for (const s of mod.stars) markName(resolve(file, s), name, seen)
}

function markAll(file, seen = new Set()) {
  const mod = files.get(file)
  if (!mod || seen.has(file)) return
  seen.add(file)
  for (const name of mod.exports.keys()) markName(file, name, seen)
  for (const s of mod.stars) markAll(resolve(file, s), seen)
}

/** Every name a module offers, its own and those it passes on with export *. */
function offered(file, seen = new Set()) {
  const mod = files.get(file)
  if (!mod || seen.has(file)) return []
  seen.add(file)
  return [...mod.exports.keys(), ...mod.stars.flatMap(s => offered(resolve(file, s), seen).filter(n => n !== 'default'))]
}

/** Mark each name of `file` that appears in `words`. */
const markWords = (file, words) => {
  for (const name of offered(file)) if (words.has(name)) markName(file, name)
}

for (const [file, mod] of files) {
  for (const u of mod.uses) {
    const target = resolve(file, u.spec)
    if (!target || target === file) continue
    if (u.all || u.entry) markAll(target)
    else if (u.props) markWords(target, mod.props)
    for (const name of u.names ?? []) markName(target, name)
  }
}

// What the build and the Worker start from.
const entries = new Set()
for (const m of read('index.html').matchAll(/<script\b[^>]*\bsrc="\/?([^"]+)"/g)) entries.add(m[1])
for (const m of read('wrangler.toml').matchAll(/^main\s*=\s*"([^"]+)"/gm)) entries.add(m[1])
for (const file of files.keys())
  if (file === 'vite.config.ts' || file.startsWith('scripts/'))
    for (const m of files.get(file).text.matchAll(/['"`]((?:src|worker\/src)\/[\w./-]+\.tsx?)['"`]/g)) entries.add(m[1])
for (const e of entries) markAll(e)

// Scripts outside the projects that load the app's files.
const scripts = ['scripts', 'worker/deploy', 'worker/test'].flatMap(dir =>
  existsSync(ROOT + dir) ? readdirSync(ROOT + dir).filter(f => /\.(mjs|cjs|js)$/.test(f)).map(f => `${dir}/${f}`) : [],
)
for (const script of scripts) {
  const text = read(script)
  const words = new Set(text.match(WORD))
  for (const m of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*)(['"])([^'"]+)\1/g)) {
    const target = resolve(script, m[2])
    if (target) markWords(target, words)
  }
}

// The feature list and the menu, naming a file and a name in it together. The file's own path
// names no export, so its words don't count.
const PATH = /\b(?:src|worker)\/[\w./-]*\w/g
const cited = text => {
  const words = new Set(text.replace(PATH, ' ').match(WORD))
  for (const m of text.matchAll(PATH)) {
    const target = resolve('', `./${m[0]}`)
    if (target) markWords(target, words)
  }
}
for (const f of JSON.parse(read('src/nav/features.json') || '[]')) cited(f.source ?? '')
for (const line of read('src/nav/menu.ts').split('\n')) cited(line)

// ---------------------------------------------------------------------------
// The report.

const unused = []
for (const [file, mod] of files) {
  if (!CHECKED.test(file) || SKIPPED.test(file) || file.endsWith('.d.ts')) continue
  for (const [name, e] of mod.exports) if (e.value && !used.has(`${file}\0${name}`)) unused.push({ file, line: e.line, name, reexport: !!e.from })
}
unused.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)

if (process.argv.includes('--json')) console.log(JSON.stringify(unused, null, 1))
else if (unused.length) {
  for (const u of unused) console.log(`${u.file}:${u.line}  ${u.name}`)
  console.log(`\n${unused.length} exported value(s) that no other file imports. Remove the export if its own file uses it, or the code if nothing does.`)
} else console.log(`Every exported value is imported somewhere (${files.size} files).`)
process.exit(unused.length ? 1 : 0)
