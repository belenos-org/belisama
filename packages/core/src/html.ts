// SPDX-License-Identifier: CECILL-C
// The HTML entry, @belisama/core/html (ADR 0003, section 7): a pure renderer for the server. It
// validates the document as setJSON does, then interprets the array form of each toDOM with the
// rules of ProseMirror's DOMSerializer, and escapes as the DOM's HTML serialisation does. No DOM.
import type { Mark, Node } from 'prosemirror-model'
import type { SchemaOptions } from './builtins.ts'
import type { Definition } from './definitions.ts'
import { ConfigurationError, DocumentError } from './errors.ts'
import { documentFromJSON } from './json.ts'
import { register } from './registry.ts'
import { imageCheck, linkCheck } from './urls.ts'

/** The options of `createEditor` that shape the schema. */
export type HTMLOptions = SchemaOptions & {
  /** Node and mark definitions to add after the built-ins, as given to `createEditor`. */
  readonly extensions?: readonly Definition[]
}

/** Turns canonical JSON into HTML; throws a `DocumentError` for a document `setJSON` would refuse. */
export type HTMLRenderer = (json: unknown) => string

const VOID = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'track',
  'wbr',
])
/** Attributes that hold a link target, re-checked against the link list (ADR 0003, section 2). */
const LINK_ATTRIBUTES = new Set(['href', 'cite'])

const escapeText = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\u00a0/g, '&nbsp;')
const escapeAttribute = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')

/** An element being written: its opening tag, its children, and where the content hole is. */
type Element = { tag: string; open: string; children: Array<string | Element> }

const close = (element: Element): string =>
  VOID.has(element.tag)
    ? element.open
    : `${element.open}${element.children.map((child) => (typeof child === 'string' ? child : close(child))).join('')}</${element.tag}>`

/** Arrays found inside attributes: an output spec must not be one of them (`blockArraysIn`). */
function attributeArrays(attrs: Readonly<Record<string, unknown>>): unknown[] {
  const found: unknown[] = []
  const scan = (value: unknown) => {
    if (Array.isArray(value)) {
      if (typeof value[0] === 'string') found.push(value)
      else value.forEach(scan)
    } else if (value !== null && typeof value === 'object') Object.values(value).forEach(scan)
  }
  scan(attrs)
  return found
}

/** Builds an htmlRenderer for these options once, for many documents. */
export function htmlRenderer(options: HTMLOptions = {}): HTMLRenderer {
  const { schema } = register(options.extensions ?? [], {}, options)
  const check = linkCheck(options.linkProtocols)
  const image = imageCheck(options.imageProtocols)

  /** The element of an output spec, and the element whose children receive the content, if any. */
  function build(
    owner: string,
    spec: unknown,
    blocked: unknown[],
  ): { element: Element; content?: Element } {
    if (!Array.isArray(spec) || typeof spec[0] !== 'string') {
      throw new ConfigurationError(`${owner}: toDOM must return an array`)
    }
    if (blocked.includes(spec)) {
      throw new DocumentError(`${owner}: an attribute value is used as an output spec`)
    }
    const tag = spec[0].toLowerCase()
    let open = `<${tag}`
    let start = 1
    const attrs = spec[1]
    if (attrs && typeof attrs === 'object' && !Array.isArray(attrs)) {
      start = 2
      for (const [name, value] of Object.entries(attrs as Record<string, unknown>)) {
        if (value === null || value === undefined) continue
        const text = String(value)
        if (LINK_ATTRIBUTES.has(name.toLowerCase()) && !check(text)) {
          throw new DocumentError(`${owner}: ${name} is not an allowed address`)
        }
        // Registration allows src only on img and checks it; checked again before it is written.
        if (name.toLowerCase() === 'src' && (tag !== 'img' || !image(text))) {
          throw new DocumentError(`${owner}: src is not an allowed image source`)
        }
        open += ` ${name.toLowerCase()}="${escapeAttribute(text)}"`
      }
    }
    const element: Element = { tag, open: `${open}>`, children: [] }
    let content: Element | undefined
    for (let i = start; i < spec.length; i++) {
      const child: unknown = spec[i]
      if (child === 0) {
        if (i < spec.length - 1 || i > start) {
          throw new ConfigurationError(
            `${owner}: the content hole must be the only child of its element`,
          )
        }
        return { element, content: element }
      }
      if (typeof child === 'string') {
        element.children.push(escapeText(child))
        continue
      }
      const inner = build(owner, child, blocked)
      element.children.push(inner.element)
      if (inner.content) {
        if (content) throw new ConfigurationError(`${owner}: toDOM has several content holes`)
        content = inner.content
      }
    }
    return content ? { element, content } : { element }
  }

  const renderMark = (mark: Mark, inline: boolean) => {
    const toDOM = mark.type.spec.toDOM
    return toDOM
      ? build(mark.type.name, toDOM(mark, inline), attributeArrays(mark.attrs))
      : undefined
  }

  function renderNode(node: Node): string | Element {
    if (node.isText) return escapeText(node.text ?? '')
    const toDOM = node.type.spec.toDOM
    if (!toDOM) throw new ConfigurationError(`${node.type.name}: no toDOM to render it`)
    const { element, content } = build(node.type.name, toDOM(node), attributeArrays(node.attrs))
    if (content) {
      if (node.isLeaf)
        throw new ConfigurationError(`${node.type.name}: a leaf node has a content hole`)
      content.children.push(...renderFragment(node))
    }
    return element
  }

  /** The children of `parent`, with marks kept open across them as DOMSerializer does. */
  function renderFragment(parent: Node): Array<string | Element> {
    const top: Array<string | Element> = []
    let target = top
    const active: Array<[Mark, Array<string | Element>]> = []
    parent.forEach((node) => {
      if (active.length > 0 || node.marks.length > 0) {
        let keep = 0
        let rendered = 0
        while (keep < active.length && rendered < node.marks.length) {
          const next = node.marks[rendered] as Mark
          if (!next.type.spec.toDOM) {
            rendered++
            continue
          }
          const [open] = active[keep] as [Mark, unknown]
          if (!next.eq(open) || next.type.spec.spanning === false) break
          keep++
          rendered++
        }
        while (keep < active.length) target = (active.pop() as [Mark, Array<string | Element>])[1]
        while (rendered < node.marks.length) {
          const add = node.marks[rendered++] as Mark
          const wrap = renderMark(add, node.isInline)
          if (wrap) {
            active.push([add, target])
            target.push(wrap.element)
            target = (wrap.content ?? wrap.element).children
          }
        }
      }
      target.push(renderNode(node))
    })
    return top
  }

  return (json) => {
    const doc = documentFromJSON(schema, json) // validated as setJSON does, render checks included
    return renderFragment(doc)
      .map((child) => (typeof child === 'string' ? child : close(child)))
      .join('')
  }
}

/** Renders canonical JSON as HTML with the schema options of `createEditor`. */
export const renderHTML = (json: unknown, options: HTMLOptions = {}): string =>
  htmlRenderer(options)(json)
