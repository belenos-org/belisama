// SPDX-License-Identifier: CECILL-C
// GFM in the Markdown entry (M6-T22; ADR 0010, sections 4 and 5): rules enabled per codec through
// `CustomMarkdown.enable`, writers that render from another entry through the serializer state,
// and task items (`* [ ] a`, `1. [x] b`) on the built-in list item.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { defaultMarkdownParser } from 'prosemirror-markdown'
import type { Node } from 'prosemirror-model'
import { afterEach, describe, expect, it } from 'vitest'
import {
  ConfigurationError,
  defineNode,
  type MarkdownWriterState,
  type NodeJSON,
} from '../src/index.ts'
import { getMarkdown, markdownCodec, setMarkdown } from '../src/markdown.ts'
import { closeAll, doc, em, li, ol, open, p, quote, text, ul } from './support/editing.ts'

afterEach(closeAll)

const TABLE = '| a | b |\n| - | - |\n| 1 | 2 |\n'

type Token = { type: string; content: string }

/** A test-only block that takes a GFM table's tokens and keeps its cells as one line of text. */
const grid = defineNode({
  name: 'test_grid',
  spec: { group: 'block', content: 'text*', marks: '', toDOM: () => ['div', 0] },
  markdown: {
    enable: ['table'],
    parse: { test_grid: { block: 'test_grid', noCloseToken: true } },
    rewrite: (tokens) => {
      const out: unknown[] = []
      let cells: string[] | null = null
      for (const token of tokens as Token[]) {
        if (token.type === 'table_open') cells = []
        else if (token.type === 'table_close' && cells) {
          out.push({ type: 'test_grid', content: cells.join(' / ') })
          cells = null
        } else if (cells) {
          if (token.type === 'inline') cells.push(token.content)
        } else out.push(token)
      }
      return out
    },
    serialize: (state: MarkdownWriterState, node: Node) => {
      state.write(node.textContent)
      state.closeBlock(node)
    },
  },
})

type Tokenizer = typeof defaultMarkdownParser.tokenizer
type TokenizerClass = new (preset: string, options: { html: boolean }) => Tokenizer

describe('GFM rules per codec', () => {
  it('FR-M1: a definition that enables tables receives their tokens; other codecs keep pipes as text', () => {
    const editor = open(undefined, { extensions: [grid] })
    expect(setMarkdown(editor, `${TABLE}\nAfter`)).toBe('done')
    expect(editor.getJSON()).toEqual(
      doc({ type: 'test_grid', content: [text('a / b / 1 / 2')] }, p('After')),
    )
    const plain = markdownCodec(open().view.state.schema).parse(TABLE)
    expect(plain.childCount).toBe(1)
    expect(plain.firstChild?.type.name).toBe('paragraph')
    expect(plain.textContent).toContain('| a | b |')
  })

  it('NFR-S2: leaves the shared tokenizer of prosemirror-markdown untouched', () => {
    markdownCodec(open(undefined, { extensions: [grid] }).view.state.schema)
    const shared = defaultMarkdownParser.tokenizer
    expect(shared.parse(TABLE, {}).some((t: Token) => t.type === 'table_open')).toBe(false)
    expect(shared.options.html).toBe(false)
  })

  it('pins the shared tokenizer constructor: a markdown-it with raw HTML off and enable()', () => {
    const Constructor = defaultMarkdownParser.tokenizer.constructor as TokenizerClass
    const own = new Constructor('commonmark', { html: false })
    expect(own).toBeInstanceOf(Constructor)
    expect(own.options.html).toBe(false)
    expect(own.enable(['table', 'strikethrough'])).toBe(own)
    const tokens: Array<Token & { children: Token[] | null }> = own.parse(
      `<div>raw</div>\n\n<b>x</b> ~~y~~\n\n${TABLE}`,
      {},
    )
    const types = tokens.flatMap((t) => [t.type, ...(t.children ?? []).map((c) => c.type)])
    expect(types).toContain('table_open')
    expect(types).toContain('s_open')
    expect(types.filter((type) => type.startsWith('html'))).toEqual([])
  })

  it('refuses rules other than table and strikethrough', () => {
    for (const enable of [['footnote'], 'table', [1]]) {
      const odd = defineNode({
        name: 'test_odd',
        spec: { group: 'block', content: 'text*', toDOM: () => ['div', 0] },
        markdown: { parse: {}, serialize: () => undefined, enable: enable as never },
      })
      expect(() => open(undefined, { extensions: [odd] })).toThrow(ConfigurationError)
    }
  })

  it('lets a writer render inline content and post-process what it wrote', () => {
    const cells = defineNode({
      name: 'test_cells',
      spec: { group: 'block', content: 'text*', toDOM: () => ['div', 0] },
      markdown: {
        parse: {},
        serialize: (state: MarkdownWriterState, node: Node) => {
          state.write('')
          const start = state.out.length
          state.renderInline(node, false)
          const written = state.out.slice(start).replace(/\|/g, '\\|')
          state.out = state.out.slice(0, start)
          state.write(`| ${written} |`)
          state.ensureNewLine()
          state.closeBlock(node)
        },
      },
    })
    const editor = open(
      doc(p('Before'), { type: 'test_cells', content: [text('a|b '), text('c', em)] }, p('After')),
      { extensions: [cells] },
    )
    expect(getMarkdown(editor)).toBe('Before\n\n| a\\|b *c* |\n\nAfter')
  })
})

const task = (checked: boolean | null, ...content: NodeJSON[]): NodeJSON => ({
  ...li(...content),
  attrs: { checked },
})

/** Imports `markdown`, checks the document, exports it and imports the export again. */
function roundTrip(markdown: string, expected: NodeJSON, written: string) {
  const editor = open()
  expect(setMarkdown(editor, markdown)).toBe('done')
  expect(editor.getJSON()).toEqual(expected)
  expect(getMarkdown(editor)).toBe(written)
  const again = open()
  setMarkdown(again, written)
  expect(again.getJSON()).toEqual(expected)
}

describe('task items in Markdown', () => {
  it('FR-M1: imports and exports unchecked and checked tasks, with either x', () => {
    roundTrip('- [ ] a', doc(ul(task(false, p('a')))), '* [ ] a')
    roundTrip('- [x] b', doc(ul(task(true, p('b')))), '* [x] b')
    roundTrip('- [X] c', doc(ul(task(true, p('c')))), '* [x] c')
    roundTrip('1. [x] d', doc(ol(task(true, p('d')))), '1. [x] d')
    roundTrip('- [x] *e*', doc(ul(task(true, p(text('e', em))))), '* [x] *e*')
    // GFM: a whitespace character between the brackets, a tab included, is an unchecked box.
    roundTrip('- [\t] f', doc(ul(task(false, p('f')))), '* [ ] f')
  })

  it('FR-M1: nested, mixed and quoted task lists', () => {
    roundTrip(
      '- [ ] a\n  - [x] b\n',
      doc(ul(task(false, p('a'), ul(task(true, p('b')))))),
      '* [ ] a\n  * [x] b',
    )
    roundTrip(
      '- a\n- [x] b\n- c\n',
      doc(ul(li(p('a')), task(true, p('b')), li(p('c')))),
      '* a\n* [x] b\n* c',
    )
    roundTrip('> - [ ] a', doc(quote(ul(task(false, p('a'))))), '> * [ ] a')
  })

  it('FR-M1: a marker followed by a line break', () => {
    roundTrip('- [x]\n  more', doc(ul(task(true, p('more')))), '* [x] more')
  })

  it('FR-M2: an escaped marker, a marker not at the start and a plain item that looks like one stay text', () => {
    roundTrip('- \\[ ] e', doc(ul(li(p('[ ] e')))), '* \\[ \\] e')
    roundTrip('- a [ ] b', doc(ul(li(p('a [ ] b')))), '* a \\[ \\] b')
    roundTrip('- [x] a [ ] b', doc(ul(task(true, p('a [ ] b')))), '* [x] a \\[ \\] b')
    roundTrip('[ ] f', doc(p('[ ] f')), '\\[ \\] f')
    const plain = open(doc(ul(li(p('[x] g')))))
    const other = open()
    setMarkdown(other, getMarkdown(plain))
    expect(other.getJSON()).toEqual(doc(ul(li(p('[x] g')))))
  })

  it('FR-M2: documented loss: an empty task comes back as a plain item holding "[ ]"', () => {
    const empty = open(doc(ul(task(false, p()))))
    const other = open()
    setMarkdown(other, getMarkdown(empty))
    expect(other.getJSON()).toEqual(doc(ul(li(p('[ ]')))))
  })

  it('FR-M2: hostile: a marker glued to raw HTML stays text, and no HTML gets in', () => {
    const editor = open()
    setMarkdown(editor, '- [x]<script>alert(1)</script>')
    expect(editor.getJSON()).toEqual(doc(ul(li(p('[x]<script>alert(1)</script>')))))
  })
})
