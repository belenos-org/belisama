// SPDX-License-Identifier: CECILL-C
// The base schema (M1-T6; ADR 0003, sections 2 and 3): built-in definitions, heading levels and
// canonical JSON round trips.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { DOMParser, DOMSerializer, type MarkSpec, type NodeSpec, Schema } from 'prosemirror-model'
import { afterEach, describe, expect, it } from 'vitest'
import {
  baseDefinitions,
  ConfigurationError,
  type Definition,
  DocumentError,
  type NodeJSON,
} from '../src/index.ts'
import {
  br,
  closeAll,
  code,
  doc,
  em,
  h,
  hr,
  li,
  link,
  ol,
  open,
  p,
  quote,
  strong,
  text,
  ul,
} from './support/editing.ts'
import { testBlock, testMark } from './support/test-block.ts'

afterEach(closeAll)

const NODES = [
  'doc',
  'paragraph',
  'heading',
  'blockquote',
  'bullet_list',
  'ordered_list',
  'list_item',
  'horizontal_rule',
  'hard_break',
  'text',
]
const MARKS = ['link', 'em', 'strong', 'code']

/** One fixture per built-in node and mark, and the test block. */
const FIXTURES: Record<string, NodeJSON> = {
  paragraph: doc(p('Plain text')),
  heading: doc(h(1, 'One'), h(2, 'Two'), h(3, 'Three')),
  blockquote: doc(quote(p('Quoted'), p('Twice'))),
  bullet_list: doc(ul(li(p('First')), li(p('Second'), ul(li(p('Nested')))))),
  ordered_list: doc(ol(li(p('One'))), { ...ol(li(p('Five'))), attrs: { order: 5 } }),
  horizontal_rule: doc(p('Above'), hr, p('Below')),
  hard_break: doc(p('Line', br, 'Next line')),
  strong: doc(p(text('Bold', strong))),
  em: doc(p(text('Emphasis', em))),
  code: doc(p(text('inline()', code))),
  link: doc(
    p(
      text('Site', link('https://example.org/', 'Example')),
      text('mail', link('mailto:a@example.org')),
    ),
  ),
  marks: doc(p(text('all', link('/relative'), em, strong, code))),
  test_block: doc(p('Before'), { type: 'test_block', attrs: { title: 'Kept', tone: 'loud' } }),
}

describe('the default schema', () => {
  it('FR-S1: has exactly the built-in nodes and marks', () => {
    const { schema } = open().view.state
    expect(Object.keys(schema.nodes)).toEqual(NODES)
    expect(Object.keys(schema.marks)).toEqual(MARKS)
  })

  it('FR-S1, FR-J1: loads each fixture and saves it unchanged', () => {
    for (const [name, fixture] of Object.entries(FIXTURES)) {
      const editor = open(undefined, { extensions: [testBlock, testMark] })
      expect(editor.setJSON(fixture), name).toBe('done')
      expect(editor.getJSON(), name).toEqual(fixture)
      expect(open(fixture, { extensions: [testBlock, testMark] }).getJSON(), name).toEqual(fixture)
    }
  })

  it('FR-J2: a mutated copy, attributes included, leaves the editor unchanged', () => {
    const fixture = doc(h(2, text('Site', link('https://example.org/'))), ol(li(p('One'))))
    const editor = open(fixture)
    const copy = editor.getJSON()
    const heading = copy.content?.[0]
    const list = copy.content?.[1]
    if (heading?.attrs) heading.attrs.level = 3
    const mark = heading?.content?.[0]?.marks?.[0]
    if (mark?.attrs) mark.attrs.href = 'javascript:alert(1)'
    if (list?.attrs) list.attrs.order = 9
    expect(editor.getJSON()).toEqual(fixture)
    expect(editor.view.state.doc.firstChild?.attrs.level).toBe(2)
  })

  it('FR-X3: is rebuilt from the exported definitions alone', () => {
    const definitions = baseDefinitions()
    for (const definition of definitions) expect(Object.isFrozen(definition)).toBe(true)
    const specs = (kind: Definition['kind']): Record<string, NodeSpec & MarkSpec> =>
      Object.fromEntries(
        definitions
          .filter((d) => d.kind === kind)
          .map((d) => [d.name, d.spec as NodeSpec & MarkSpec]),
      )
    const rebuilt = new Schema({
      nodes: { doc: { content: 'block+' }, ...specs('node'), text: { group: 'inline' } },
      marks: specs('mark'),
    })
    const { schema } = open().view.state
    expect(Object.keys(schema.nodes)).toEqual(Object.keys(rebuilt.nodes))
    expect(Object.keys(schema.marks)).toEqual(Object.keys(rebuilt.marks))
    // Equal values; functions compare by source, as `heading` and `link` are made anew for their
    // options. The
    // registry wraps every toDOM in its render check, so rendering is compared on the fixtures.
    const same = (value: unknown) =>
      JSON.stringify(value, (_, inner: unknown) =>
        typeof inner === 'function' ? String(inner) : inner,
      )
    for (const type of [...Object.values(schema.nodes), ...Object.values(schema.marks)]) {
      const twin = rebuilt.nodes[type.name] ?? rebuilt.marks[type.name]
      const keys = Object.keys(type.spec).filter((key) => key !== 'toDOM')
      expect(keys, type.name).toEqual(
        Object.keys(twin?.spec ?? {}).filter((key) => key !== 'toDOM'),
      )
      for (const key of keys)
        expect(same(type.spec[key]), `${type.name}.${key}`).toEqual(same(twin?.spec[key]))
    }
    const html = (target: Schema, json: NodeJSON) => {
      const host = document.createElement('div')
      host.append(
        DOMSerializer.fromSchema(target).serializeFragment(target.nodeFromJSON(json).content),
      )
      return host.innerHTML
    }
    for (const [name, fixture] of Object.entries(FIXTURES)) {
      if (name !== 'test_block') expect(html(schema, fixture), name).toBe(html(rebuilt, fixture))
    }
  })

  it('FR-X2: reserves the names of every built-in definition', () => {
    for (const { name } of baseDefinitions()) {
      const twin = { ...testBlock, name } as Definition
      expect(() => open(undefined, { extensions: [twin] }), name).toThrow(/built-in/)
    }
  })

  it('FR-J3: refuses an ordered list whose start is not a whole number', () => {
    const editor = open()
    for (const order of [-1, 1.5, '2', null]) {
      expect(() => editor.setJSON(doc({ ...ol(li(p('x'))), attrs: { order } }))).toThrow(
        /ordered_list/,
      )
    }
  })

  it('FR-J3: refuses a link whose address is not allowed', () => {
    const editor = open()
    for (const href of ['javascript:alert(1)', ' https://example.org', '', 42]) {
      expect(() => editor.setJSON(doc(p(text('x', link(href as string)))))).toThrow(DocumentError)
    }
    expect(() =>
      editor.setJSON(doc(p(text('x', { type: 'link', attrs: { href: '/', title: 3 } })))),
    ).toThrow(/link/)
  })
})

describe('heading levels (ADR 0003, section 2)', () => {
  it('default to 1, 2 and 3', () => {
    const editor = open()
    expect(() => editor.setJSON(doc(h(4, 'Four')))).toThrow(/heading/)
  })

  it('follow the headingLevels option, which JSON load enforces', () => {
    const editor = open(undefined, { headingLevels: [2, 3, 4] })
    expect(editor.setJSON(doc(h(4, 'Four')))).toBe('done')
    expect(() => editor.setJSON(doc(h(1, 'One')))).toThrow(DocumentError)
    expect(() => editor.setJSON(doc(h(5, 'Five')))).toThrow(/heading/)
  })

  it('map a pasted level to the nearest allowed level that is not shallower, else to the deepest', () => {
    const { schema } = open(undefined, { headingLevels: [2, 4] }).view.state
    const levels = [1, 2, 3, 4, 5, 6].map((level) => {
      const html = document.createElement('div')
      html.innerHTML = `<h${level}>x</h${level}>`
      return DOMParser.fromSchema(schema).parse(html).firstChild?.attrs.level
    })
    expect(levels).toEqual([2, 2, 4, 4, 4, 4])
  })

  it('read a pasted list start, falling back to 1 when it is empty or not a number', () => {
    const { schema } = open().view.state
    const orders = ['', 'abc', '3', '-2', '1.5'].map((start) => {
      const html = document.createElement('div')
      html.innerHTML = `<ol start="${start}"><li><p>x</p></li></ol>`
      return DOMParser.fromSchema(schema).parse(html).firstChild?.attrs.order
    })
    expect(orders).toEqual([1, 1, 3, 1, 1])
  })

  it('refuse an invalid list with a configuration error', () => {
    for (const headingLevels of [[], [0], [7], [2, 1], [1, 1], [1.5]]) {
      expect(() => open(undefined, { headingLevels }), JSON.stringify(headingLevels)).toThrow(
        ConfigurationError,
      )
      expect(() => baseDefinitions({ headingLevels })).toThrow(/headingLevels/)
    }
  })
})
