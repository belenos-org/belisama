// SPDX-License-Identifier: CECILL-C
// The Markdown writer of tables (beads belisama-xgb): its work grows with the table, not with the
// Markdown written before it, and its output is byte for byte the one of the first writer, except
// for a link after a cell or segment that ends with `!`, which stays a link (belisama-d2c).
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { MarkdownSerializerState } from 'prosemirror-markdown'
import { Fragment, type Node } from 'prosemirror-model'
import { afterEach, describe, expect, it } from 'vitest'
import type { CustomMarkdown, MarkdownWriterState, NodeDefinition, NodeJSON } from '../src/index.ts'
import { getMarkdown } from '../src/markdown.ts'
import { tables } from '../src/tables.ts'
import {
  br,
  closeAll,
  code,
  doc,
  em,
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

afterEach(closeAll)

type Align = 'left' | 'center' | 'right' | null
const ALIGNS: readonly Align[] = [null, 'left', 'center', 'right']
const cell = (type: string, content: NodeJSON[], align: Align = null): NodeJSON => ({
  type,
  attrs: { colspan: 1, rowspan: 1, colwidth: null, align },
  content: [p(...content)],
})
/** A table whose rows are lists of cell contents; the first row is the header row. */
function table(rows: NodeJSON[][][], aligns: readonly Align[] = []): NodeJSON {
  const [first = [], ...body] = rows
  return {
    type: 'table',
    content: [
      { type: 'table_head', content: first.map((c, i) => cell('table_header', c, aligns[i])) },
      ...body.map((row) => ({
        type: 'table_row',
        content: row.map((c, i) => cell('table_cell', c, aligns[i])),
      })),
    ],
  }
}

/**
 * The writer as it was before belisama-xgb, kept verbatim as the reference of the output. It
 * shortened `state.out` back to the table's start after each cell, copying the whole document
 * written before the table once or twice per cell. With `fixed`, the expected output since
 * belisama-d2c: the same, except that the serializer reads a space last before each segment, as it
 * stands in the line, never the `!` that ended the previous one.
 */
function writerOf(fixed: boolean) {
  return (state: MarkdownWriterState, node: Node): void => referenceWriter(state, node, fixed)
}
function referenceWriter(state: MarkdownWriterState, node: Node, fixed = false): void {
  const DELIMITERS: Record<string, string> = { left: ':--', center: ':-:', right: '--:' }
  state.write()
  const start = state.out.length
  const cellMarkdown = (cell: Node): string => {
    const paragraph = cell.firstChild as Node
    const segments: Node[][] = [[]]
    paragraph.forEach((child) => {
      if (child.type.name === 'hard_break') segments.push([])
      else if (!child.isText) segments.at(-1)?.push(child)
      else
        segments
          .at(-1)
          ?.push(child.type.schema.text(child.text?.replace(/\n/g, ' ') ?? ' ', child.marks))
    })
    return segments
      .map((segment) => {
        if (fixed) (state as MarkdownWriterState & { last: string }).last = ' '
        state.renderInline(paragraph.copy(Fragment.from(segment)))
        const written = state.out.slice(start)
        state.out = state.out.slice(0, start)
        return written
      })
      .join(' ')
      .trim()
      .replace(/\|/g, '\\|')
  }
  const lines: string[] = []
  node.forEach((row) => {
    const cells: string[] = []
    row.forEach((c) => {
      cells.push(cellMarkdown(c))
    })
    lines.push(`| ${cells.join(' | ')} |`)
  })
  const delimiters: string[] = []
  node.firstChild?.forEach((c) => {
    delimiters.push(DELIMITERS[c.attrs.align as string] ?? '---')
  })
  lines.splice(1, 0, `| ${delimiters.join(' | ')} |`)
  lines.forEach((line, index) => {
    if (index > 0) state.ensureNewLine()
    state.write(line)
  })
  state.closeBlock(node)
}

/** The tables' definitions, the table's Markdown writer replaced by `writer` when given. */
function definitions(writer?: (state: MarkdownWriterState, node: Node) => void): NodeDefinition[] {
  const made = tables()
  return made.definitions.map((definition) =>
    writer && definition.name === 'table' && definition.markdown
      ? {
          ...definition,
          markdown: { ...(definition.markdown as CustomMarkdown), serialize: writer },
        }
      : definition,
  ) as NodeDefinition[]
}

/** The Markdown of `content` with the current writer, the reference one and the expected one. */
function both(content: NodeJSON): [string, string, string] {
  const feature = tables().feature
  const [current, reference, expected] = [undefined, writerOf(false), writerOf(true)].map(
    (writer) =>
      getMarkdown(open(content, { extensions: definitions(writer), features: [feature] })),
  ) as [string, string, string]
  return [current, reference, expected]
}

/** An unescaped `!` before `[`: an image, not a link. */
const IMAGE = /(^|[^\\])(\\\\)*!\[/

/**
 * Golden outputs, written by the reference writer on 2026-12-04: tables at the start of the
 * document, after a paragraph, in list items (bullet, ordered, nested) and in quotes, with marks,
 * links, code, hard breaks, pipes, backslashes, block markers, `!` before a link and empty cells.
 */
const GOLDEN: readonly (readonly [string, NodeJSON, string])[] = [
  [
    'a table that starts the document',
    doc(table([[[text('a')]], [[text('1')]]])),
    '| a |\n| --- |\n| 1 |',
  ],
  [
    'a table after a paragraph, aligned',
    doc(
      p('Intro'),
      table(
        [
          [[text('a')], [text('b')]],
          [[text('1')], []],
        ],
        ['left', 'right'],
      ),
    ),
    'Intro\n\n| a | b |\n| :-- | --: |\n| 1 |  |',
  ],
  [
    'marks, links, code, pipes and backslashes',
    doc(
      table([
        [
          [text('A', strong), text(' b', em)],
          [text('x | y', code)],
          [text('s', link('https://example.org/'))],
        ],
        [[text('a\\|b')], [text('\\')], [text('|')]],
      ]),
    ),
    '| **A** *b* | `x \\| y` | [s](https://example.org/) |\n| --- | --- | --- |\n| a\\\\\\|b | \\\\ | \\| |',
  ],
  [
    'hard breaks, block markers and leading spaces',
    doc(
      table([
        [[text('one'), br, text('- two')], [text('# h')], [text('1. x')]],
        [[text('  > q  ')], [text('+ y'), br, br, text('z', strong)], [text('*')]],
      ]),
    ),
    '| one \\- two | \\# h | 1\\. x |\n| --- | --- | --- |\n| \\> q | \\+ y  **z** | \\* |',
  ],
  [
    'a bang before a link and backslashes before it',
    doc(
      table([
        [
          [text('!'), text('l', link('https://example.org/'))],
          [text('\\\\!'), text('m', link('https://example.org/'))],
        ],
        [[text('<b>')], [text('&amp;')]],
      ]),
    ),
    '| \\![l](https://example.org/) | \\\\\\\\\\![m](https://example.org/) |\n| --- | --- |\n| \\<b\\> | \\&amp; |',
  ],
  [
    'tables in a bullet list, an ordered list and a quote',
    doc(
      ul(li(p('item'), table([[[text('a')]], [[text('- 1')]]]))),
      ol(
        li(
          p('one'),
          table([
            [[text('b')], [text('c')]],
            [[text('2')], [text('!')]],
          ]),
        ),
      ),
      quote(table([[[text('h')]], [[text('> x')]]])),
    ),
    '* item\n\n  | a |\n  | --- |\n  | \\- 1 |\n\n1. one\n\n   | b | c |\n   | --- | --- |\n   | 2 | ! |\n\n> | h |\n> | --- |\n> | \\\\> x |',
  ],
  [
    'nested lists and quotes, two tables in a row',
    doc(
      ul(
        li(
          p('outer'),
          ul(li(p('inner'), table([[[text('n')]], [[text('1')]]]), table([[[text('m')]], [[]]]))),
        ),
      ),
      quote(ul(li(p('q'), table([[[text('q', em)]], [[text('* z')]]])))),
    ),
    '* outer\n  * inner\n\n    | n |\n    | --- |\n    | 1 |\n\n    | m |\n    | --- |\n    |  |\n\n> * q\n>\n>   | *q* |\n>   | --- |\n>   | \\* z |',
  ],
]

describe('the table writer and the document before it (belisama-xgb)', () => {
  it('copies about the table, not the Markdown before it, once per cell', () => {
    // Every string that the serializer state holds in `out` is wrapped in a `String` object that
    // counts the characters returned by its `slice`, `substring` and `substr`: the copies that a
    // writer makes of what it reads back from `out`. Concatenation (`out += text`) is not counted:
    // engines append without copying the left side (V8's cons strings). The empty string stays a
    // primitive, so `!state.out` keeps its meaning. A writer that copies `out` once per cell, as
    // the reference one did, copies 200 KB × 200 cells here, about 40 MB; one that reads back only
    // the cells' own text copies about the table's size.
    let copied = 0
    class Counted extends String {
      override slice(from?: number, to?: number): string {
        return count(super.slice(from, to))
      }
      override substring(from: number, to?: number): string {
        return count(super.substring(from, to))
      }
      override substr(from: number, length?: number): string {
        return count(super.substr(from, length))
      }
    }
    const count = (part: string): string => {
      copied += part.length
      return part
    }
    const held = new WeakMap<object, string | Counted>()
    const prototype = MarkdownSerializerState.prototype as object
    Object.defineProperty(prototype, 'out', {
      configurable: true,
      get(this: object) {
        return held.get(this) ?? ''
      },
      set(this: object, value: string | Counted) {
        held.set(this, value === '' ? '' : new Counted(value))
      },
    })
    try {
      const words = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor'
      const before = Array.from({ length: 2_000 }, (_, i) => p(`${i} ${words} ${words}`))
      const rows = Array.from({ length: 20 }, (_, r) =>
        Array.from({ length: 10 }, (_, c) => [text(`r${r}c${c}`, ...(c % 2 ? [strong] : []))]),
      )
      const editor = open(doc(...before, table(rows)), {
        extensions: definitions(),
        features: [tables().feature],
      })
      copied = 0
      const markdown = String(getMarkdown(editor))
      const written = markdown.slice(markdown.indexOf('| r0c0 |'))
      expect(markdown.length - written.length).toBeGreaterThan(200_000)
      expect(written.split('\n')).toHaveLength(21)
      expect(written.startsWith('| r0c0 | **r0c1** | r0c2 |')).toBe(true)
      expect(copied).toBeLessThanOrEqual(2 * written.length)
    } finally {
      delete (prototype as { out?: unknown }).out
    }
  })

  it('writes the golden outputs, the same as the reference writer', () => {
    for (const [name, content, golden] of GOLDEN) {
      const [current, reference, expected] = both(content)
      expect(reference, name).toBe(golden)
      expect(expected, name).toBe(reference)
      expect(current, name).toBe(reference)
    }
  })

  it('never changes the Markdown before the table, nor makes an image of a link (belisama-d2c)', () => {
    // A segment that starts with a link, after one that ends with `!`: the serializer escapes the
    // `!` that it believes precedes the link, the last character of its output. The reference
    // writer had cut its output back to the table's start, so that character was the last one
    // before the table: here the indentation of the list item, turned into a backslash. The
    // writer of belisama-xgb turned it into the `!` of an image, `![l](…)`.
    const bang = [text('!')]
    const linked = [text('l', link('https://example.org/'))]
    const broken = [text('a!'), br, ...linked]
    const content = doc(
      ul(
        li(
          p('item'),
          table([
            [bang, linked],
            [broken, [text('2')]],
          ]),
        ),
      ),
    )
    const [current, reference, expected] = both(content)
    expect(reference.startsWith('* item\n\n \\| ! |')).toBe(true)
    expect(current).toBe(expected)
    expect(current.split('\n')).toEqual([
      '* item',
      '',
      '  | ! | [l](https://example.org/) |',
      '  | --- | --- |',
      '  | a! [l](https://example.org/) | 2 |',
    ])
  })

  it('writes what the reference writer wrote, but links after a `!`, for 200 seeded random documents', () => {
    // A seeded generator (mulberry32): the same documents on every run.
    let seed = 0x5eed
    const random = (): number => {
      seed = (seed + 0x6d2b79f5) | 0
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T
    // After a segment that ends with `!`, a link differs from the reference writer's (see the test
    // above): the expected writer is the reference one with that fixed.
    const PIECES = [
      '!',
      'a!',
      'a',
      'word',
      ' ',
      '|',
      '\\',
      '\\|',
      '!a',
      '- ',
      '# ',
      '1. ',
      '* ',
      '> ',
      '`',
      '<i>',
      '&',
      '_x_',
      '  ',
    ]
    const MARKS = [[], [], [strong], [em], [strong, em], [code], [link('https://example.org/')]]
    const content = (): NodeJSON[] =>
      Array.from({ length: Math.floor(random() * 4) }, () =>
        random() < 0.15
          ? br
          : text(
              Array.from({ length: 1 + Math.floor(random() * 3) }, () => pick(PIECES)).join(''),
              ...pick(MARKS),
            ),
      )
    const randomTable = (): NodeJSON => {
      const columns = 1 + Math.floor(random() * 4)
      const rows = 2 + Math.floor(random() * 3)
      const aligns = Array.from({ length: columns }, () => pick(ALIGNS))
      return table(
        Array.from({ length: rows }, () => Array.from({ length: columns }, content)),
        aligns,
      )
    }
    const PLACES = [
      (t: NodeJSON) => doc(t),
      (t: NodeJSON) => doc(p('before'), t, p('after')),
      (t: NodeJSON) => doc(ul(li(p('item'), t))),
      (t: NodeJSON) => doc(ol(li(p('one'), t))),
      (t: NodeJSON) => doc(quote(t, t)),
      (t: NodeJSON) => doc(quote(ul(li(p('x'), ul(li(p('y'), t)))))),
    ]
    let differ = 0
    for (let i = 0; i < 200; i++) {
      const document = pick(PLACES)(randomTable())
      const [current, reference, expected] = both(document)
      expect(current, JSON.stringify(document)).toBe(expected)
      expect(current, JSON.stringify(document)).not.toMatch(IMAGE)
      if (reference !== expected) differ++
    }
    expect(differ).toBeGreaterThan(0)
    expect(differ).toBeLessThan(200)
  })
})
