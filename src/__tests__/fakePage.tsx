// Just enough of a page for react-dom to mount a component and run its effects, as the app does,
// with no browser: the tests run without a DOM. Text and the tree are kept; attributes, styles and
// events are not. Call fakePages() in a describe, then fakePage() in its tests.

import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, vi } from 'vitest'

export class FakeNode {
  childNodes: FakeNode[] = []
  parentNode: FakeNode | null = null
  nodeValue: string | null = null
  namespaceURI = 'http://www.w3.org/1999/xhtml'
  style = {}
  nodeType: number
  nodeName: string
  ownerDocument: FakeNode | null
  constructor(nodeType: number, nodeName: string, ownerDocument: FakeNode | null) {
    this.nodeType = nodeType
    this.nodeName = nodeName
    this.ownerDocument = ownerDocument
  }
  get tagName() {
    return this.nodeName
  }
  get firstChild(): FakeNode | null {
    return this.childNodes[0] ?? null
  }
  get lastChild(): FakeNode | null {
    return this.childNodes.at(-1) ?? null
  }
  get textContent(): string {
    return this.nodeType === 3 ? (this.nodeValue ?? '') : this.childNodes.map(c => c.textContent).join('')
  }
  set textContent(t: string) {
    this.childNodes = []
    if (t) this.appendChild(Object.assign(new FakeNode(3, '#text', this.ownerDocument), { nodeValue: t }))
  }
  appendChild(c: FakeNode) {
    c.parentNode?.removeChild(c)
    this.childNodes.push(c)
    c.parentNode = this
    return c
  }
  insertBefore(c: FakeNode, before: FakeNode) {
    c.parentNode?.removeChild(c)
    this.childNodes.splice(this.childNodes.indexOf(before), 0, c)
    c.parentNode = this
    return c
  }
  contains(n: FakeNode | null): boolean {
    return n === this || this.childNodes.some(c => c.contains(n))
  }
  removeChild(c: FakeNode) {
    this.childNodes = this.childNodes.filter(x => x !== c)
    c.parentNode = null
    return c
  }
  setAttribute() {}
  removeAttribute() {}
  addEventListener() {}
  removeEventListener() {}
}

const roots: Root[] = []

/** Stubs what react-dom reads from the window, and unmounts each test's pages after it. */
export function fakePages() {
  beforeEach(() => {
    vi.stubGlobal('window', globalThis)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  })
  afterEach(() => {
    for (const root of roots.splice(0)) act(() => root.unmount())
    vi.unstubAllGlobals()
  })
}

/** A page with one root, to render into, read the text of and unmount; `box` holds what is rendered. */
export function fakePage() {
  const doc = Object.assign(new FakeNode(9, '#document', null), {
    defaultView: {} as object,
    createElement: (tag: string) => new FakeNode(1, tag.toUpperCase(), doc),
    createTextNode: (t: string) => Object.assign(new FakeNode(3, '#text', doc), { nodeValue: t }),
  })
  doc.defaultView = { document: doc, HTMLIFrameElement: class {} }
  const box = new FakeNode(1, 'DIV', doc)
  const root = createRoot(box as unknown as Element)
  roots.push(root)
  return {
    box,
    render: (ui: ReactNode) => act(() => root.render(ui)),
    unmount: () => act(() => root.unmount()),
    text: () => box.textContent,
  }
}
