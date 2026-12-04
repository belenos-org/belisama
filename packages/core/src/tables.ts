// SPDX-License-Identifier: CECILL-C
// The tables entry, @belisama/core/tables (ADR 0010, sections 1, 5, 6 and 7): GFM tables as five
// node definitions that prosemirror-tables understands (`tableRole`), their whole-table check, their
// Markdown, their HTML and paste normalisation, `insertTable` and the slash entry "Table". The
// editing feature (the rebuilt table plugin, keys, other commands, cell selections, read-only
// region) is M6-T27's. Importing prosemirror-tables registers its selection JSON id `cell`.
import {
  type DOMOutputSpec,
  Fragment,
  type Node,
  type NodeSpec,
  type NodeType,
  type ParseRule,
  type Schema,
  DOMParser as SchemaParser,
} from 'prosemirror-model'
import type { Command, EditorState } from 'prosemirror-state'
import { tableNodeTypes } from 'prosemirror-tables'
import {
  type CustomMarkdown,
  defineNode,
  insertBlock,
  type MarkdownWriterState,
  type NodeDefinition,
} from './definitions.ts'
import type { Feature } from './editor.ts'
import { ConfigurationError } from './errors.ts'
import { inlineFor } from './paste.ts'

/** The texts of the entry; not part of core's `Strings` (ADR 0010, section 7). */
export type TableStrings = {
  /** The name of a read-only table's scrolling region. */
  readonly tableRegion: (rows: number, columns: number) => string
  /** Announced when a row is added (its number, from 1, the header row included) or deleted. */
  readonly tableRowAdded: (row: number) => string
  readonly tableRowDeleted: string
  /** Announced when a column is added (its number, from 1) or deleted. */
  readonly tableColumnAdded: (column: number) => string
  readonly tableColumnDeleted: string
  /** Announced when a table command is refused. */
  readonly tableRefused: string
  /** The label of the slash entry that inserts a table. */
  readonly slashTable: string
}

export type TablesOptions = {
  /** The most rows a table may have, its header row included: 100 by default, at least 2. */
  readonly maxRows?: number
  /** The most columns a table may have: 20 by default, at least 1. */
  readonly maxColumns?: number
  /** Texts merged over `defaultTableStrings`. */
  readonly strings?: Partial<TableStrings>
}

/** What `tables()` gives: the definitions for `extensions`, the feature for `features`. */
export type Tables = {
  readonly definitions: readonly NodeDefinition[]
  readonly feature: Feature
}

export const defaultTableStrings: Readonly<TableStrings> = Object.freeze({
  tableRegion: (rows: number, columns: number) => `Table, ${rows} rows, ${columns} columns`,
  tableRowAdded: (row: number) => `Row ${row} added`,
  tableRowDeleted: 'Row deleted',
  tableColumnAdded: (column: number) => `Column ${column} added`,
  tableColumnDeleted: 'Column deleted',
  tableRefused: 'Not possible in this table',
  slashTable: 'Table',
})

type Align = 'left' | 'center' | 'right' | null
const ALIGNS: readonly unknown[] = [null, 'left', 'center', 'right']
const STYLE_ALIGN = /(?:^|;)\s*text-align\s*:\s*(left|center|right)\s*(?:;|$)/i
const DELIMITERS: Readonly<Record<string, string>> = { left: ':--', center: ':-:', right: '--:' }

const validAlign = (value: unknown): Align => (ALIGNS.includes(value) ? (value as Align) : null)

/** A cell's alignment in HTML: `data-align`, a `text-align` declaration or `align`, validated. */
const alignOf = (cell: Element): Align =>
  validAlign(
    (
      cell.getAttribute('data-align') ??
      STYLE_ALIGN.exec(cell.getAttribute('style') ?? '')?.[1] ??
      cell.getAttribute('align')
    )?.toLowerCase() ?? null,
  )

/** A cell's alignment in a markdown-it token: its `style="text-align:…"`, validated. */
const alignAttrs = (token: { attrs?: [string, string][] | null }) => ({
  align: validAlign(
    STYLE_ALIGN.exec(token.attrs?.find(([name]) => name === 'style')?.[1] ?? '')?.[1],
  ),
})

/**
 * A cell's content from any HTML: one paragraph, its blocks joined with hard breaks; a nested
 * table, list or figure keeps its text. As the rule of an oversize table, the paragraph's content.
 */
function cellContent(dom: globalThis.Node, schema: Schema): Fragment {
  const paragraph = schema.nodes.paragraph as NodeType
  const slice = SchemaParser.fromSchema(schema).parseSlice(dom)
  const { content } = inlineFor(
    slice,
    paragraph.create(),
    schema,
    schema.nodes.hard_break?.create(),
  )
  const valid = paragraph.validContent(content)
  if ((dom as Element).localName === 'table') return valid ? content : Fragment.empty
  return Fragment.from(paragraph.create(null, valid ? content : null))
}

/** The rows of an HTML table, its sections' included, nested tables' not. */
const rowsOf = (table: Element): Element[] =>
  [...table.children].flatMap((child) =>
    child.localName === 'tr'
      ? [child]
      : /^t(head|body|foot)$/.test(child.localName)
        ? [...child.children].filter((row) => row.localName === 'tr')
        : [],
  )

/** A `colspan` or `rowspan` read as HTML does (`0` and junk are 1), at most `most`. */
function spanOf(cell: Element, name: string, most: number): number {
  const span = Number.parseInt(cell.getAttribute(name) ?? '', 10)
  return span >= 1 ? Math.min(span, most) : 1
}

/**
 * The grid of an HTML table, each spanned cell split into its own place (`null` for the empty
 * ones), or `null` when it has more rows or columns than allowed.
 */
function layout(table: Element, maxRows: number, maxColumns: number): (Element | null)[][] | null {
  const rows = rowsOf(table)
  if (rows.length > maxRows) return null
  const grid: (Element | null)[][] = rows.map(() => [])
  for (const [r, row] of rows.entries()) {
    const line = grid[r] as (Element | null)[]
    let column = 0
    for (const cell of [...row.children].filter((c) => /^t[dh]$/.test(c.localName))) {
      while (line[column] !== undefined) column++
      const across = spanOf(cell, 'colspan', maxColumns + 1)
      if (column + across > maxColumns) return null
      for (let down = spanOf(cell, 'rowspan', rows.length - r) - 1; down >= 0; down--) {
        for (let i = 0; i < across; i++) {
          ;(grid[r + down] as (Element | null)[])[column + i] = i + down === 0 ? cell : null
        }
      }
      column += across
    }
  }
  return grid
}

/**
 * A GFM table in Markdown: header row, delimiter row from the header cells' alignment, body rows,
 * one line per cell (ADR 0010, section 5). Each cell is rendered by the serializer and read back.
 */
function writeTable(state: MarkdownWriterState, table: Node): void {
  state.write() // pending blank lines and the indentation of an enclosing list or quote
  const start = state.out.length
  /** The cell as rendered: hard breaks as spaces, trimmed, `|` escaped (code spans too). */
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
  table.forEach((row) => {
    const cells: string[] = []
    row.forEach((cell) => {
      cells.push(cellMarkdown(cell))
    })
    lines.push(`| ${cells.join(' | ')} |`)
  })
  const delimiters: string[] = []
  table.firstChild?.forEach((cell) => {
    delimiters.push(DELIMITERS[cell.attrs.align as string] ?? '---')
  })
  lines.splice(1, 0, `| ${delimiters.join(' | ')} |`)
  lines.forEach((line, index) => {
    if (index > 0) state.ensureNewLine()
    state.write(line)
  })
  state.closeBlock(table)
}

type Token = { type: string; attrs?: [string, string][] | null }

/**
 * markdown-it's table tokens as the nodes' tokens: the header's row becomes `table_head`, the
 * sections go, each cell's inline content gets a paragraph, and a table without body rows gets
 * one empty row (ADR 0010, section 6).
 */
function tableTokens(tokens: unknown[]): unknown[] {
  const out: unknown[] = []
  const paragraph = (type: string) => ({ type, tag: 'p', attrs: null, children: null, content: '' })
  let head = false
  let rows = 0
  let header: Token[] = []
  for (const token of tokens as Token[]) {
    const { type } = token
    if (type === 'thead_open' || type === 'thead_close') head = type === 'thead_open'
    if (/^t(head|body)_/.test(type)) continue
    if (type === 'table_open') [rows, header] = [0, []]
    if (type === 'tr_open') rows++
    if (type === 'th_open') header.push(token)
    if (type === 'table_close' && rows === 1) {
      out.push({ type: 'tr_open' })
      for (const cell of header) {
        out.push({ ...cell, type: 'td_open' }, paragraph('paragraph_open'))
        out.push(paragraph('paragraph_close'), { type: 'td_close' })
      }
      out.push({ type: 'tr_close' })
    }
    if (/^t[dh]_close$/.test(type)) out.push(paragraph('paragraph_close'))
    out.push(
      head && /^tr_/.test(type) ? { ...token, type: type.replace('tr', 'table_head') } : token,
    )
    if (/^t[dh]_open$/.test(type)) out.push(paragraph('paragraph_open'))
  }
  return out
}

/** The parts of a table, written by the table's writer. */
const PART: CustomMarkdown = { parse: {}, serialize: () => {} }

const cellSpec = (role: string, tag: 'th' | 'td'): NodeSpec => ({
  content: 'paragraph',
  isolating: true,
  tableRole: role,
  // prosemirror-tables reads `colspan`, `rowspan` and `colwidth`; belisama keeps them at 1, 1, null.
  attrs: {
    colspan: { default: 1 },
    rowspan: { default: 1 },
    colwidth: { default: null },
    align: { default: null },
  },
  parseDOM: [
    {
      tag,
      getAttrs: (dom) => ({ align: alignOf(dom) }),
      getContent: cellContent,
    },
  ],
  toDOM: (node): DOMOutputSpec => [
    tag,
    {
      ...(tag === 'th' && { scope: 'col' }),
      ...(node.attrs.align !== null && { 'data-align': node.attrs.align }),
    },
    0,
  ],
})

/** Cells are 1 × 1, without width, aligned left, centre, right or not at all. */
const validateCell = (attrs: Readonly<Record<string, unknown>>): string | null =>
  attrs.colspan !== 1 || attrs.rowspan !== 1
    ? 'colspan and rowspan must be 1'
    : attrs.colwidth !== null
      ? 'colwidth must be null'
      : ALIGNS.includes(attrs.align)
        ? null
        : 'align must be null, "left", "center" or "right"'

/** Whether a table may go at the caret, up to its nearest isolating ancestor (ADR 0010, 2.3). */
function tableFits({ selection: { $from }, schema }: EditorState): boolean {
  const type = schema.nodes.table as NodeType
  for (let depth = $from.depth - 1; depth >= 0; depth--) {
    const [node, at] = [$from.node(depth), $from.index(depth)]
    if ([at, at + 1].some((index) => node.canReplaceWith(index, index, type))) return true
    if (node.type.spec.isolating) return false
  }
  return false
}

const isCount = (value: unknown, least: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= least

/**
 * GFM tables for `createEditor({ extensions: definitions, features: [feature] })`. Throws a
 * `ConfigurationError` for bounds that are not whole numbers (at least 2 rows and 1 column) or
 * strings of the wrong kind.
 */
export function tables(options: TablesOptions = {}): Tables {
  if (typeof options !== 'object' || options === null) {
    throw new ConfigurationError('tables: give an options object')
  }
  const { maxRows = 100, maxColumns = 20 } = options
  if (!isCount(maxRows, 2) || !isCount(maxColumns, 1)) {
    throw new ConfigurationError(
      'tables: maxRows and maxColumns are whole numbers, at least 2 and 1',
    )
  }
  const strings: TableStrings = { ...defaultTableStrings, ...options.strings }
  for (const [key, value] of Object.entries(defaultTableStrings)) {
    if (typeof strings[key as keyof TableStrings] !== typeof value) {
      throw new ConfigurationError(`tables: strings.${key}: give a ${typeof value}`)
    }
  }

  /** Inserts an empty table, header row included, the caret in its first cell. */
  const insertTable = (rows: unknown = 3, columns: unknown = 3): Command =>
    insertBlock((schema) => {
      if (!isCount(rows, 2) || !isCount(columns, 1) || rows > maxRows || columns > maxColumns) {
        return null
      }
      const types = tableNodeTypes(schema)
      const line = (row: NodeType, cell: NodeType) =>
        row.create(
          null,
          Array.from({ length: columns }, () => cell.createAndFill() as Node),
        )
      const head = line(schema.nodes.table_head as NodeType, types.header_cell)
      const body = Array.from({ length: rows - 1 }, () => line(types.row, types.cell))
      return types.table.create(null, [head, ...body])
    }, 'inside')

  /** The rule of an HTML table that fits the bounds: its grid as rows of cells. */
  const tableRule: ParseRule = {
    tag: 'table',
    getAttrs: (dom) => (layout(dom, maxRows, maxColumns) ? null : false),
    getContent(dom, schema) {
      const grid = layout(dom as Element, maxRows, maxColumns) ?? []
      const width = Math.max(1, ...grid.map((line) => line.length))
      if (grid.length === 1) grid.push([])
      const types = tableNodeTypes(schema)
      return Fragment.from(
        grid.map((line, r) =>
          (r ? types.row : (schema.nodes.table_head as NodeType)).create(
            null,
            Array.from({ length: width }, (_, c) => {
              const source = line[c]
              return (r ? types.cell : types.header_cell).create(
                { align: source ? alignOf(source) : null },
                source
                  ? cellContent(source, schema)
                  : (schema.nodes.paragraph as NodeType).create(),
              )
            }),
          ),
        ),
      )
    },
  }
  /** A table above the bounds keeps its text: a paragraph, one line per cell (ADR 0010, section 6). */
  const oversizeRule: ParseRule = { tag: 'table', node: 'paragraph', getContent: cellContent }

  const table = defineNode({
    name: 'table',
    spec: {
      content: 'table_head table_row+',
      group: 'block',
      isolating: true,
      tableRole: 'table',
      parseDOM: [tableRule, oversizeRule],
      toDOM: () => ['div', { class: 'belisama-table' }, ['table', 0]],
    },
    // A table is a rectangle within the bounds (ADR 0010, section 2.4).
    check(node) {
      const width = node.firstChild?.childCount ?? 0
      let even = node.childCount <= maxRows && width <= maxColumns
      node.forEach((row) => {
        even &&= row.childCount === width
      })
      return even
    },
    markdown: {
      enable: ['table'],
      parse: {
        table: { block: 'table' },
        table_head: { block: 'table_head' },
        tr: { block: 'table_row' },
        th: { block: 'table_header', getAttrs: alignAttrs },
        td: { block: 'table_cell', getAttrs: alignAttrs },
      },
      rewrite: tableTokens,
      serialize: writeTable,
    },
    commands: { insertTable },
    slash: [
      {
        id: 'table',
        label: strings.slashTable,
        keywords: ['table', 'grid'],
        icon: 'table',
        command: insertTable(),
        when: tableFits,
      },
    ],
  })
  // table_row after table_head: prosemirror-tables takes the last type of each role.
  const row = (name: string, cells: string, header: boolean) =>
    defineNode({
      name,
      spec: {
        content: `${cells}+`,
        tableRole: 'row',
        parseDOM: header
          ? [
              {
                tag: 'tr',
                priority: 51,
                getAttrs: (dom) =>
                  dom.children.length > 0 && [...dom.children].every((c) => c.localName === 'th')
                    ? null
                    : false,
              },
            ]
          : [{ tag: 'tr' }],
        toDOM: () => ['tr', 0],
      },
      markdown: PART,
    })
  const cell = (name: string, role: string, tag: 'th' | 'td') =>
    defineNode({ name, spec: cellSpec(role, tag), validate: validateCell, markdown: PART })

  return {
    definitions: [
      table,
      row('table_head', 'table_header', true),
      row('table_row', 'table_cell', false),
      cell('table_header', 'header_cell', 'th'),
      cell('table_cell', 'cell', 'td'),
    ],
    feature: { name: 'tables' },
  }
}
