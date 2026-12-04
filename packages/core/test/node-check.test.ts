// SPDX-License-Identifier: CECILL-C
// Node checks (M6-T21; ADR 0010, section 2 point 4): a definition may check a whole node, on every
// path where attributes are validated: registration, JSON, insertion, paste, HTML and Markdown
// import, and suggestion payloads.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { afterEach, describe, expect, it } from 'vitest'
import {
  ConfigurationError,
  DocumentError,
  defineMark,
  defineNode,
  insertBlock,
  type NodeJSON,
  nodeRefusal,
  parseHTML,
} from '../src/index.ts'
import { setMarkdown } from '../src/markdown.ts'
import { type SuggestionEvent, suggestions } from '../src/suggestions.ts'
import { closeAll, doc, open, p } from './support/editing.ts'

afterEach(closeAll)

/** A container of paragraphs whose check refuses more than two of them. */
const testPair = defineNode({
  name: 'test_pair',
  spec: {
    group: 'block',
    content: 'paragraph+',
    parseDOM: [{ tag: 'section.test-pair' }],
    toDOM: () => ['section', { class: 'test-pair' }, 0],
  },
  check: (node) => node.childCount <= 2,
  markdown: {
    parse: { test_pair: { block: 'test_pair' } },
    // Quotes become pairs, so that Markdown can make one with three paragraphs.
    rewrite: (tokens) =>
      (tokens as Array<{ type: string }>).map((token) =>
        token.type.startsWith('blockquote_')
          ? { ...token, type: token.type.replace('blockquote', 'test_pair') }
          : token,
      ),
    serialize: () => undefined,
  },
})

const pair = (...texts: string[]): NodeJSON => ({
  type: 'test_pair',
  content: texts.map((value) => p(value)),
})

const withPair = (content?: NodeJSON) => open(content, { extensions: [testPair] })

describe('node checks', () => {
  it('FR-X2: refuses a check that is not a function, or a check on a mark', () => {
    const notAFunction = defineNode({
      name: 'bad_check',
      spec: { group: 'block', content: 'paragraph', toDOM: () => ['div', 0] },
      check: 'no' as never,
      markdown: 'fenced',
    })
    expect(() => open(undefined, { extensions: [notAFunction] })).toThrow(ConfigurationError)
    const onMark = { ...defineMark({ name: 'bad_mark', spec: {}, markdown: { loss: 'text' } }) }
    const checked = Object.freeze({ ...onMark, check: () => true })
    expect(() => open(undefined, { extensions: [checked] })).toThrow(ConfigurationError)
  })

  it('FR-J3: a document whose node fails its check is refused on load and by setJSON, the editor unchanged', () => {
    expect(() => withPair(doc(pair('a', 'b', 'c')))).toThrow(DocumentError)
    const editor = withPair(doc(pair('a', 'b')))
    const before = editor.getJSON()
    expect(() => editor.setJSON(doc(pair('a', 'b', 'c')))).toThrow(/test_pair/)
    expect(() => editor.setJSON(doc(pair('a', 'b', 'c')))).toThrow(DocumentError)
    expect(editor.getJSON()).toEqual(before)
  })

  it('FR-J3: a check that throws counts as a failure', () => {
    const throwing = defineNode({
      name: 'throwing',
      spec: { group: 'block', content: 'paragraph', toDOM: () => ['div', 0] },
      check: () => {
        throw new Error('boom')
      },
      markdown: 'fenced',
    })
    const editor = open(undefined, { extensions: [throwing] })
    expect(() => editor.setJSON(doc({ type: 'throwing', content: [p('x')] }))).toThrow(/boom/)
  })

  it('FR-X1: nodeRefusal and insertion refuse a node that fails its check', () => {
    const editor = withPair(doc(p('Here')))
    const { schema } = editor.view.state
    const make = (count: number) =>
      schema.nodes.test_pair?.create(
        null,
        Array.from({ length: count }, (_, i) =>
          schema.node('paragraph', null, schema.text(`${i}`)),
        ),
      ) ?? null
    expect(nodeRefusal(make(3) as never)).toMatch(/test_pair/)
    expect(nodeRefusal(make(2) as never)).toBeNull()
    const { view } = editor
    expect(insertBlock(() => make(3))(view.state, view.dispatch)).toBe(false)
    expect(insertBlock(() => make(2))(view.state, view.dispatch)).toBe(true)
  })

  it('FR-P1: paste and parseHTML keep the text of a node that fails its check', () => {
    const editor = withPair(doc(p()))
    const html = '<section class="test-pair"><p>a</p><p>b</p><p>c</p></section>'
    // As any refused block: a paragraph of its text, its blocks joined by spaces (M6-T26).
    expect(parseHTML(editor, html)).toEqual(doc(p('a b c')))
    expect(parseHTML(editor, '<section class="test-pair"><p>a</p><p>b</p></section>')).toEqual(
      doc(pair('a', 'b')),
    )
    editor.view.pasteHTML(html)
    const json = JSON.stringify(editor.getJSON())
    expect(json).not.toContain('test_pair')
    expect(editor.view.state.doc.textContent).toBe('a b c')
  })

  it('FR-M2: Markdown import keeps the text of a node that fails its check, and never throws', () => {
    const editor = withPair()
    expect(setMarkdown(editor, '> a\n>\n> b\n')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(pair('a', 'b')))
    expect(setMarkdown(editor, '> a\n>\n> b\n>\n> c\n')).toBe('done')
    const json = JSON.stringify(editor.getJSON())
    expect(json).not.toContain('test_pair')
    for (const kept of ['a', 'b', 'c']) expect(editor.view.dom.textContent).toContain(kept)
  })

  it('FR-SU6: a suggestion payload whose node fails its check is refused with "schema"', () => {
    const events: SuggestionEvent[] = []
    const editor = open(doc(p('One')), {
      extensions: [testPair],
      features: [suggestions({ onEvent: (event) => events.push(event) })],
    })
    const payload = (id: string, content: NodeJSON) => ({
      id,
      range: { from: 0, to: 5 },
      expected: 'One',
      replacement: { blocks: [content] },
    })
    editor.run('addSuggestions', [payload('three', pair('a', 'b', 'c'))])
    expect(events).toEqual([{ id: 'three', state: 'refused', reason: 'schema' }])
    editor.run('addSuggestions', [payload('two', pair('a', 'b'))])
    expect(events[1]).toEqual({ id: 'two', state: 'pending' })
  })
})
