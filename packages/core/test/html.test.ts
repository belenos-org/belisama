// SPDX-License-Identifier: CECILL-C
// HTML output for the server (M1-T9; ADR 0003, section 7): the same HTML as ProseMirror's
// DOMSerializer on happy-dom, escaped, validated first. FR-H3 (no DOM at all) runs in a child
// process: scripts/test/html-entry.test.ts.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { DOMSerializer } from 'prosemirror-model'
import { afterEach, describe, expect, it } from 'vitest'
import { htmlRenderer, renderHTML } from '../src/html.ts'
import {
  ConfigurationError,
  DocumentError,
  defineMark,
  defineNode,
  type NodeJSON,
} from '../src/index.ts'
import { FIXTURES } from './support/documents.ts'
import { closeAll, doc, em, h, link, open, p, strong, text } from './support/editing.ts'
import { UNSAFE_URLS } from './support/fixtures.ts'
import { testBlock, testMark } from './support/test-block.ts'

afterEach(closeAll)

const extensions = [testBlock, testMark]

/** The serialisation of ProseMirror's DOMSerializer output on happy-dom. */
function expected(json: NodeJSON, options: Parameters<typeof open>[1] = { extensions }): string {
  const { schema } = open(undefined, options).view.state
  const host = document.createElement('div')
  host.append(DOMSerializer.fromSchema(schema).serializeFragment(schema.nodeFromJSON(json).content))
  return host.innerHTML
}

const tricky = '<script>alert("x")</script> & \'single\' "double" > <\u00a0end'

describe('HTML output', () => {
  it('FR-H1: renders every JSON fixture as DOMSerializer does', () => {
    for (const [name, fixture] of Object.entries(FIXTURES)) {
      expect(renderHTML(fixture, { extensions }), name).toBe(expected(fixture))
    }
  })

  it('FR-H1: keeps equal marks open across text nodes, as DOMSerializer does', () => {
    const spanning = doc(
      p(text('a', link('/x'), em), text('b', link('/x'), em, strong), text('c', em)),
    )
    expect(renderHTML(spanning)).toBe(expected(spanning, {}))
  })

  it('FR-H2: escapes text and attribute values', () => {
    const json = doc(p(text(tricky, link('/a?b=1&c="2"', tricky))), {
      type: 'test_block',
      attrs: { title: tricky, tone: 'plain' },
    })
    const html = renderHTML(json, { extensions })
    expect(html).toBe(expected(json))
    // Outside double-quoted attribute values, which escape only & and " as the DOM does.
    const outsideValues = html.replace(/="[^"]*"/g, '=""')
    expect(outsideValues).not.toContain('<script>')
    expect(outsideValues).toContain('&lt;script&gt;')
    expect(html).toContain('&quot;x&quot;')
  })

  it('FR-H2: refuses a hostile document with the typed error, before rendering', () => {
    for (const href of UNSAFE_URLS) {
      expect(() => renderHTML(doc(p(text('x', link(href))))), JSON.stringify(href)).toThrow(
        DocumentError,
      )
    }
    expect(() => renderHTML(doc(h(4, 'Too deep')))).toThrow(DocumentError)
    expect(() => renderHTML({ type: 'paragraph' })).toThrow(DocumentError)
    expect(() =>
      renderHTML(doc({ type: 'test_block', attrs: { title: '', tone: 'plain' } }), { extensions }),
    ).toThrow(/test_block/)
  })

  it('FR-H2: re-checks href and cite, even for a node without a validator', () => {
    const card = defineNode({
      name: 'card',
      spec: {
        group: 'block',
        attrs: { url: { default: '/' } },
        toDOM: (node) => [
          'blockquote',
          { cite: node.attrs.url },
          ['a', { href: node.attrs.url }, 'more'],
        ],
      },
      markdown: 'fenced',
    })
    const ok = doc({ type: 'card', attrs: { url: 'https://example.org/' } })
    expect(renderHTML(ok, { extensions: [card] })).toBe(expected(ok, { extensions: [card] }))
    expect(() =>
      renderHTML(doc({ type: 'card', attrs: { url: 'javascript:alert(1)' } }), {
        extensions: [card],
      }),
    ).toThrow(/card.*href|card.*cite/)
  })

  it('FR-H2: never produces an event handler or a refused element', () => {
    const handler = defineNode({
      name: 'handler',
      spec: {
        group: 'block',
        attrs: { x: { default: false } },
        toDOM: (node) => (node.attrs.x ? ['div', { onclick: 'x()' }] : ['div']),
      },
      markdown: 'fenced',
    })
    expect(() =>
      renderHTML(doc({ type: 'handler', attrs: { x: true } }), { extensions: [handler] }),
    ).toThrow(ConfigurationError)
  })

  it('refuses output specs that DOMSerializer refuses', () => {
    const node = (name: string, spec: object) =>
      defineNode({ name, spec: { group: 'block', ...spec }, markdown: 'fenced' })
    const cases: Array<[ReturnType<typeof node>, RegExp, unknown]> = [
      [
        node('late_hole', { content: 'paragraph', toDOM: () => ['div', ['span'], 0] }),
        /hole/,
        ConfigurationError,
      ],
      [
        node('two_holes', { content: 'paragraph', toDOM: () => ['div', ['p', 0], ['p', 0]] }),
        /holes/,
        ConfigurationError,
      ],
      [node('leaf_hole', { atom: true, toDOM: () => ['div', 0] }), /leaf/, ConfigurationError],
      [node('no_render', { atom: true }), /toDOM/, ConfigurationError],
      [
        node('from_attrs', {
          atom: true,
          attrs: { inner: { default: ['b'] } },
          toDOM: (n: { attrs: { inner: unknown } }) => ['div', n.attrs.inner],
        }),
        /output spec/,
        DocumentError,
      ],
    ]
    for (const [definition, message, type] of cases) {
      const json = doc({
        type: definition.name,
        ...(definition.spec.content ? { content: [p('x')] } : {}),
      })
      expect(() => renderHTML(json, { extensions: [definition] }), definition.name).toThrow(message)
      expect(() => renderHTML(json, { extensions: [definition] }), definition.name).toThrow(
        type as typeof Error,
      )
    }
  })

  it('skips a mark without toDOM, keeping its text', () => {
    const silent = defineMark({ name: 'silent', spec: {}, markdown: { loss: 'text' } })
    const json = doc(p(text('quiet', { type: 'silent' })))
    expect(renderHTML(json, { extensions: [silent] })).toBe('<p>quiet</p>')
  })

  it('takes the schema options of createEditor', () => {
    const deep = doc(h(5, 'Deep'), p(text('call', link('tel:+33100000000'))))
    const options = { headingLevels: [2, 5], linkProtocols: ['tel'] }
    expect(renderHTML(deep, options)).toBe(expected(deep, options))
    expect(() => htmlRenderer({ linkProtocols: ['javascript'] })).toThrow(ConfigurationError)
  })

  it('reuses one renderer for many documents', () => {
    const render = htmlRenderer({ extensions })
    for (const fixture of Object.values(FIXTURES)) expect(render(fixture)).toBe(expected(fixture))
  })
})
