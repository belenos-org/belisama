// SPDX-License-Identifier: CECILL-C
// Markdown export escapes each character once (belisama-gu0): prosemirror-markdown's start-of-line
// escape and core's own extra characters never both escape the same `>`, so `> x` is written
// `\> x` and not `\\> x`, which would read back with a visible backslash.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { afterEach, describe, expect, it } from 'vitest'
import type { NodeJSON } from '../src/index.ts'
import { getMarkdown, setMarkdown } from '../src/markdown.ts'
import { tables } from '../src/tables.ts'
import {
  br,
  closeAll,
  doc,
  em,
  h,
  li,
  open,
  p,
  quote,
  strong,
  text,
  ul,
} from './support/editing.ts'

afterEach(closeAll)

/** Texts that start with, or hold, a character that Markdown or core's export escapes. */
const TRICKY = [
  '>',
  '> x',
  '>>',
  '> > x',
  '>#-+*',
  '# x',
  '## x',
  '#',
  '- x',
  '-',
  '---',
  '+ x',
  '+',
  '* x',
  '*',
  '1. x',
  '1.',
  '1) x',
  '123456789) x',
  '===',
  '=',
  '<',
  '<b>x</b>',
  '<img src=x onerror=alert(1)>',
  '&',
  '&amp;',
  '&#60;',
  '[x]',
  '[ ] x',
  '[x](y)',
  '![x](y)',
  '`x`',
  '~~x~~',
  '_x_',
  'snake_case_name',
  'a|b',
  '\\',
  '\\>',
  '\\<',
  '\\\\>',
  'x\\',
  '>\\',
  'a > b',
  'a < b & c',
  '> # - + * 1. 1) < & [ ] ` ~ _ | = \\',
]

const cell = (type: string, content: NodeJSON[]): NodeJSON => ({
  type,
  attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null },
  content: [p(...content)],
})
/** A table with one header cell and one body cell. */
const table = (head: NodeJSON[], body: NodeJSON[]): NodeJSON => ({
  type: 'table',
  content: [
    { type: 'table_head', content: [cell('table_header', head)] },
    { type: 'table_row', content: [cell('table_cell', body)] },
  ],
})

/** Each place where text is written, with the editor options it needs. */
const CONTEXTS: Record<string, (s: string) => NodeJSON> = {
  paragraph: (s) => doc(p(s)),
  'mid-line': (s) => doc(p(`a ${s} b`)),
  heading: (s) => doc(h(2, s)),
  'list item': (s) => doc(ul(li(p(s)))),
  quote: (s) => doc(quote(p(s))),
  'after a hard break': (s) => doc(p(text('a'), br, text(s))),
  'two hard breaks': (s) => doc(p(text(s), br, text(s), br, text(s))),
  'after a mark': (s) => doc(p(text('a', em), text(s))),
  'inside a mark': (s) => doc(p(text(s, strong))),
  // A hard break in a cell is written as a space (a documented loss): see the golden test.
  'table cells': (s) => ({ type: 'doc', content: [table([text(s)], [text(`a ${s}`)])] }),
}
const optionsOf = (context: string) =>
  context === 'table cells' ? { extensions: tables().definitions } : {}

/** Markdown read into a fresh editor, as JSON. */
function read(markdown: string, context: string): NodeJSON {
  const editor = open(undefined, optionsOf(context))
  expect(setMarkdown(editor, markdown)).toBe('done')
  return editor.getJSON()
}

/** True when every `<` and `&` follows an odd run of backslashes: no raw HTML, no entity. */
const htmlEscaped = (markdown: string) =>
  [...markdown.matchAll(/(\\*)[<&]/g)].every(([, slashes]) => (slashes ?? '').length % 2 === 1)

describe('Markdown export escapes once (belisama-gu0)', () => {
  for (const [context, make] of Object.entries(CONTEXTS))
    it(`round-trips tricky text exactly: ${context}`, () => {
      for (const tricky of TRICKY) {
        const original = make(tricky)
        const markdown = getMarkdown(open(original, optionsOf(context)))
        const json = read(markdown, context)
        expect(json, `${tricky} → ${markdown}`).toEqual(original)
        const again = getMarkdown(open(json, optionsOf(context)))
        expect(again, tricky).toBe(markdown)
        expect(read(again, context), tricky).toEqual(original)
        expect(htmlEscaped(markdown), markdown).toBe(true)
      }
    })

  it('writes one backslash before a character that starts a line', () => {
    const golden: Array<[NodeJSON, string]> = [
      [doc(p('> x')), '\\> x'],
      [doc(p('>')), '\\>'],
      [doc(p('>>')), '\\>\\>'],
      [doc(p('>#-+*')), '\\>#-+\\*'],
      [doc(p('# x')), '\\# x'],
      [doc(p('- x')), '\\- x'],
      [doc(p('+ x')), '\\+ x'],
      [doc(p('* x')), '\\* x'],
      [doc(p('1. x')), '1\\. x'],
      [doc(p('1) x')), '1\\) x'],
      [doc(p('===')), '\\==='],
      [doc(p('\\>')), '\\\\\\>'],
      [doc(h(2, '> x')), '## \\> x'],
      [doc(ul(li(p('> x')))), '* \\> x'],
      [doc(quote(p('> x'))), '> \\> x'],
      [doc(p(text('a'), br, text('> x'))), 'a\\\n\\> x'],
      [doc(p(text('a', em), text('> x'))), '*a*\\> x'],
    ]
    for (const [content, markdown] of golden) expect(getMarkdown(open(content))).toBe(markdown)
    const cells = { type: 'doc', content: [table([text('> x')], [text('a'), br, text('> b')])] }
    expect(getMarkdown(open(cells, optionsOf('table cells')))).toBe(
      '| \\> x |\n| --- |\n| a \\> b |',
    )
  })

  it('keeps `<`, `>` and `&` escaped everywhere: no raw HTML, no entity', () => {
    expect(getMarkdown(open(doc(p('<b>x</b> &amp; a > b'))))).toBe(
      '\\<b\\>x\\</b\\> \\&amp; a \\> b',
    )
    expect(getMarkdown(open(doc(p('\\<b>'))))).toBe('\\\\\\<b\\>')
  })

  it('reads one backslash as the character itself', () => {
    expect(read('\\> x', 'paragraph')).toEqual(doc(p('> x')))
    expect(read('\\\\> x', 'paragraph')).toEqual(doc(p('\\> x')))
  })
})
