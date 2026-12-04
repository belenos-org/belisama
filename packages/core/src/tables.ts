// SPDX-License-Identifier: CECILL-C
// The tables entry, @belisama/core/tables (ADR 0010, sections 1, 5, 6 and 7): GFM tables as five
// node definitions that prosemirror-tables understands (`tableRole`), their whole-table check, their
// Markdown, their HTML and paste normalisation, and the editing feature: prosemirror-tables' plugin
// rebuilt behind core's guards, cell selections that collapse before an input method types, the
// commands, keys and slash entries, and the read-only region (M6-T27). Importing prosemirror-tables
// registers its selection JSON id `cell`.
import { closeHistory } from 'prosemirror-history'
import { keydownHandler } from 'prosemirror-keymap'
import {
  type DOMOutputSpec,
  DOMSerializer,
  Fragment,
  type Node,
  type NodeSpec,
  type NodeType,
  type ParseRule,
  type Schema,
  DOMParser as SchemaParser,
  Slice,
} from 'prosemirror-model'
import {
  type Command,
  type EditorState,
  Plugin,
  PluginKey,
  Selection,
  TextSelection,
  type Transaction,
} from 'prosemirror-state'
import {
  addColumn,
  addRow,
  CellSelection,
  cellAround,
  deleteColumn,
  deleteRow,
  findTable,
  goToNextCell,
  isInTable,
  selectedRect,
  TableMap,
  type TableRect,
  tableEditing,
  tableNodeTypes,
} from 'prosemirror-tables'
import type { EditorProps, EditorView, NodeView } from 'prosemirror-view'
import {
  type CustomMarkdown,
  defineNode,
  insertBlock,
  type MarkdownWriterState,
  type NodeDefinition,
} from './definitions.ts'
import type { Feature, FeatureContext } from './editor.ts'
import { ConfigurationError } from './errors.ts'
import { inlineFor } from './paste.ts'
import { isBlockMode } from './plugins.ts'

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
  /** The labels of the slash entries: "Table" where a table may go, the others in a table. */
  readonly slashTable: string
  readonly slashAddRowBefore: string
  readonly slashAddRowAfter: string
  readonly slashAddColumnBefore: string
  readonly slashAddColumnAfter: string
  readonly slashDeleteRow: string
  readonly slashDeleteColumn: string
  readonly slashDeleteTable: string
  readonly slashAlignLeft: string
  readonly slashAlignCenter: string
  readonly slashAlignRight: string
  readonly slashAlignNone: string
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
  slashAddRowBefore: 'Insert row above',
  slashAddRowAfter: 'Insert row below',
  slashAddColumnBefore: 'Insert column before',
  slashAddColumnAfter: 'Insert column after',
  slashDeleteRow: 'Delete row',
  slashDeleteColumn: 'Delete column',
  slashDeleteTable: 'Delete table',
  slashAlignLeft: 'Align column left',
  slashAlignCenter: 'Align column centre',
  slashAlignRight: 'Align column right',
  slashAlignNone: 'Clear column alignment',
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
 * one line per cell (ADR 0010, section 5). Each cell's segments (its text between hard breaks) are
 * rendered by the serializer on their own, after a space, as they stand in the line after `| ` or a
 * space, and only their own text is read back (belisama-xgb). So each cell costs its own length,
 * not that of the document, and a `!` that ends the previous cell or segment can never glue to a
 * link of this one into an image (belisama-d2c): the serializer escapes a `!` before a link only
 * when it reads it last in its output.
 */
function writeTable(state: MarkdownWriterState, table: Node): void {
  state.write() // pending blank lines and the indentation of an enclosing list or quote
  const before = state.out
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
        state.out = ''
        state.write(' ') // after the indentation, if any: what the serializer reads last is a space
        const start = state.out.length
        state.renderInline(paragraph.copy(Fragment.from(segment)))
        return state.out.slice(start)
      })
      .join(' ')
      .trim()
      .replace(/\|/g, '\\|')
  }
  const lines: string[] = []
  try {
    table.forEach((row) => {
      const cells: string[] = []
      row.forEach((cell) => {
        cells.push(cellMarkdown(cell))
      })
      lines.push(`| ${cells.join(' | ')} |`)
    })
  } finally {
    state.out = before
  }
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

/** The editor's `announce`, for the commands (as in `./tasks`). */
const KEY = new PluginKey<(text: string) => void>('belisama-tables')
const say = (state: EditorState, text: string) => KEY.getState(state)?.(text)
const TABLE_DOM: DOMOutputSpec = ['div', { class: 'belisama-table' }, ['table', 0]]
/** The keys of prosemirror-tables' plugin, which a host may bind or free. */
const PLUGIN_KEYS = [
  'Backspace',
  'Mod-Backspace',
  'Delete',
  'Mod-Delete',
  'Arrow',
  'Shift-Arrow',
].flatMap((key) =>
  key.endsWith('Arrow') ? ['Left', 'Right', 'Up', 'Down'].map((to) => key + to) : key,
)

/** A change as one undo step, closed on both sides. */
function commit(tr: Transaction, dispatch: (tr: Transaction) => void, view?: EditorView): void {
  dispatch(closeHistory(tr.scrollIntoView()))
  view?.dispatch(closeHistory(view.state.tr))
}

/**
 * Whether a key down types: an input method's, or a printable key without Ctrl or Cmd (Option
 * types on a Mac, and AltGr is Ctrl and Alt on Windows).
 */
const typing = (event: KeyboardEvent) =>
  event.keyCode === 229 ||
  /^(Process|Dead)$/.test(event.key) ||
  ([...event.key].length === 1 && !event.metaKey && (!event.ctrlKey || event.altKey))

/**
 * Pasted cells with the type of the row they go to, the header row's from `top` (prosemirror-tables
 * keeps their own, which another row cannot hold).
 */
function retype(slice: Slice, top: number): Slice {
  let row = top - 1
  let target = top
  const map = (fragment: Fragment): Fragment => {
    const nodes: Node[] = []
    fragment.forEach((node) => {
      const role = node.type.spec.tableRole
      if (role === 'row') target = ++row
      if (role === 'row' || role === 'table') nodes.push(node.copy(map(node.content)))
      else if (role !== 'cell' && role !== 'header_cell') nodes.push(node)
      else {
        const types = tableNodeTypes(node.type.schema)
        nodes.push((target ? types.cell : types.header_cell).create(node.attrs, node.content))
      }
    })
    return Fragment.from(nodes)
  }
  return new Slice(map(slice.content), slice.openStart, slice.openEnd)
}

/**
 * prosemirror-tables' plugin, rebuilt (ADR 0010, section 6): its handlers do nothing during a
 * composition, in block mode or for a key the host binds or frees, and its `appendTransaction`
 * skips a composition's transactions. A key down that types over a cell selection first collapses
 * it to the end of its anchor cell, so that the browser never replaces the cells.
 */
function tablePlugin(
  context: FeatureContext,
  fits: (tr: Transaction) => boolean,
  refusal: string,
): Plugin {
  const { spec } = tableEditing()
  const props = spec.props as Required<EditorProps>
  const hosted = keydownHandler(
    Object.fromEntries(PLUGIN_KEYS.filter(context.hostKey).map((key) => [key, () => true])),
  )
  const idle = (view: EditorView) => !view.composing && !isBlockMode(view.state)
  const events = Object.entries(props.handleDOMEvents).map(([name, handler]) => [
    name,
    (view: EditorView, event: Event) => idle(view) && handler?.(view, event as never),
  ])
  return new Plugin({
    ...spec,
    props: {
      ...props,
      handleKeyDown(view, event) {
        const { selection, doc } = view.state
        if (selection instanceof CellSelection && typing(event)) {
          const { pos, nodeAfter } = selection.$anchorCell
          const end = TextSelection.create(doc, pos + (nodeAfter as Node).nodeSize - 2)
          view.dispatch(view.state.tr.setSelection(end))
          return false
        }
        const composing = event.isComposing || event.keyCode === 229
        if (!idle(view) || composing || hosted(view, event)) return false
        return props.handleKeyDown.call(this, view, event) === true
      },
      handleTripleClick(view, pos, event) {
        return idle(view) && props.handleTripleClick.call(this, view, pos, event) === true
      },
      // A paste of cells that would break the table, such as growing it past the bounds, is refused.
      handlePaste(view, event, slice) {
        if (!idle(view) || !isInTable(view.state)) return false
        slice = retype(slice, selectedRect(view.state).top)
        let refused = false
        const dispatch = (tr: Transaction) => {
          if (fits(tr)) view.dispatch(tr)
          else refused = true
        }
        const checked = Object.create(view, { dispatch: { value: dispatch } }) as EditorView
        const handled = props.handlePaste.call(this, checked, event, slice) === true
        if (refused) context.announce(refusal)
        return handled
      },
      handleDOMEvents: Object.fromEntries(events),
    },
    appendTransaction: (transactions, before, after) =>
      transactions.some((tr) => tr.getMeta('composition') !== undefined)
        ? null
        : spec.appendTransaction?.(transactions, before, after),
  })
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

  /** A table is a rectangle within the bounds (ADR 0010, section 2.4). */
  function rectangle(node: Node): boolean {
    const width = node.firstChild?.childCount ?? 0
    let even = node.childCount <= maxRows && width <= maxColumns
    node.forEach((row) => {
      even &&= row.childCount === width
    })
    return even
  }
  /** Whether the table holding `tr`'s selection passes the schema, its check and prosemirror-tables. */
  const fits = (tr: Transaction): boolean => {
    const node = findTable(tr.selection.$from)?.node
    try {
      node?.check()
    } catch {
      return false
    }
    return !!node && rectangle(node) && TableMap.get(node).problems === null
  }

  /**
   * A change of the selected rectangle that `make` gives (`false` when it does not apply), with its
   * announcement: one undo step that leaves the table valid; refused otherwise, announced when it
   * would have acted. With `same`, a change that changes nothing is done, silently.
   */
  const change =
    (
      make: (state: EditorState, rect: TableRect) => false | [Transaction | undefined, string?],
      same = false,
    ): Command =>
    (state, dispatch, view) => {
      const [tr, said] = (isInTable(state) && make(state, selectedRect(state))) || []
      if (same && tr && !tr.docChanged) return true
      if (!tr?.docChanged || !fits(tr)) {
        if (dispatch && isInTable(state)) say(state, strings.tableRefused)
        return false
      }
      if (dispatch) commit(tr, dispatch, view)
      if (dispatch && said) say(state, said)
      return true
    }
  /** The transaction of one of prosemirror-tables' commands. */
  const upstream = (command: Command, state: EditorState) => {
    let tr: Transaction | undefined
    command(state, (made) => {
      tr = made
    })
    return tr
  }
  const { tableRowAdded: rowAdded, tableColumnAdded: columnAdded } = strings
  const edits: Record<string, Command> = {
    addRowBefore: change((s, r) => r.top > 0 && [addRow(s.tr, r, r.top), rowAdded(r.top + 1)]),
    addRowAfter: change((s, r) => [addRow(s.tr, r, r.bottom), rowAdded(r.bottom + 1)]),
    addColumnBefore: change((s, r) => [addColumn(s.tr, r, r.left), columnAdded(r.left + 1)]),
    addColumnAfter: change((s, r) => [addColumn(s.tr, r, r.right), columnAdded(r.right + 1)]),
    // Not the header row, nor every body row.
    deleteRow: change(
      (s, r) =>
        r.top > 0 &&
        r.bottom - r.top < r.map.height - 1 && [upstream(deleteRow, s), strings.tableRowDeleted],
    ),
    deleteColumn: change(
      (s, r) =>
        r.right - r.left < r.map.width && [upstream(deleteColumn, s), strings.tableColumnDeleted],
    ),
  }
  /** Sets `align` on every cell of the selected columns; done when they have it, unless `strict`. */
  const setColumnAlign = (align: unknown, strict = false): Command =>
    change((state, { map, table, tableStart, left, right }) => {
      const tr = state.tr
      map.map.forEach((at, index) => {
        const column = index % map.width
        if (column >= left && column < right && table.nodeAt(at)?.attrs.align !== align) {
          tr.setNodeAttribute(tableStart + at, 'align', align)
        }
      })
      return ALIGNS.includes(align) && [tr]
    }, !strict)
  /** Deletes the table; one alone in its parent leaves an empty paragraph. */
  const deleteTable = (): Command => (state, dispatch, view) => {
    if (!isInTable(state)) return false
    const { table, tableStart } = selectedRect(state)
    const [from, to] = [tableStart - 1, tableStart - 1 + table.nodeSize]
    const tr = state.tr
    if (state.doc.resolve(from).parent.childCount > 1) tr.delete(from, to)
    else tr.replaceWith(from, to, (state.schema.nodes.paragraph as NodeType).create())
    if (dispatch) commit(tr.setSelection(Selection.near(tr.doc.resolve(from))), dispatch, view)
    return true
  }
  const goToCell =
    (direction: unknown): Command =>
    (state, dispatch) =>
      (direction === 1 || direction === -1) && goToNextCell(direction)(state, dispatch)

  /** Adds a row after the last one, the caret in its cell of `column`, announced. */
  const newRow = (column: number) =>
    change((state, rect) => {
      const tr = addRow(state.tr, rect, rect.map.height)
      const map = TableMap.get(tr.doc.nodeAt(rect.tableStart - 1) as Node)
      const cell = rect.tableStart + (map.map[(map.height - 1) * map.width + column] as number)
      return [tr.setSelection(TextSelection.create(tr.doc, cell + 2)), rowAdded(map.height)]
    })
  /** Enter: the cell below the anchor cell, its text's end; from the last row, a new row. */
  const down: Command = (state, dispatch, view) => {
    const { selection } = state
    const $cell =
      selection instanceof CellSelection ? selection.$anchorCell : cellAround(selection.$head)
    if (!$cell) return false
    const [table, start] = [$cell.node(-1), $cell.start(-1)]
    const map = TableMap.get(table)
    const { left, bottom } = map.findCell($cell.pos - start)
    if (bottom === map.height) return newRow(left)(state, dispatch, view)
    const at = map.map[bottom * map.width + left] as number
    const end = start + at + (table.nodeAt(at) as Node).nodeSize - 2
    dispatch?.(state.tr.setSelection(TextSelection.create(state.doc, end)).scrollIntoView())
    return true
  }
  /** Mod-Enter: a new empty paragraph right after the table, the caret in it. */
  const leave: Command = (state, dispatch, view) => {
    const { table, tableStart } = selectedRect(state)
    const after = tableStart - 1 + table.nodeSize
    const $after = state.doc.resolve(after)
    const paragraph = state.schema.nodes.paragraph as NodeType
    if (!$after.parent.canReplaceWith($after.index(), $after.index(), paragraph)) return false
    const tr = state.tr.insert(after, paragraph.create())
    if (dispatch) commit(tr.setSelection(TextSelection.create(tr.doc, after + 1)), dispatch, view)
    return true
  }
  /** The table keys act in a table, outside block mode (ADR 0010, section 6). */
  const inTable =
    (command: Command): Command =>
    (state, dispatch, view) =>
      !isBlockMode(state) && isInTable(state) && command(state, dispatch, view)
  const capital = (name: string) => name[0]?.toUpperCase() + name.slice(1)
  const label = (name: string) => strings[`slash${capital(name)}` as keyof TableStrings] as string
  const ALIGN_NAMES = {
    alignLeft: 'left',
    alignCenter: 'center',
    alignRight: 'right',
    alignNone: null,
  }
  const entries = Object.entries({
    ...edits,
    deleteTable: deleteTable(),
    ...Object.fromEntries(
      Object.entries(ALIGN_NAMES).map(([name, align]) => [name, setColumnAlign(align, true)]),
    ),
  }).map(([name, command]) => ({
    id: `table${capital(name)}`,
    label: label(name),
    keywords: ['table'],
    command,
    when: (state: EditorState) => command(state),
  }))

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
      toDOM: () => TABLE_DOM,
    },
    check: rectangle,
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
      ...entries,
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
    feature: {
      name: 'tables',
      commands: {
        ...Object.fromEntries(
          Object.entries(edits).map(([name, command]) => [name, () => command]),
        ),
        deleteTable,
        setColumnAlign: (align: unknown) => setColumnAlign(align),
        goToCell,
      },
      keymap: {
        Tab: inTable((state, dispatch, view) => {
          if (goToCell(1)(state, dispatch)) return true
          newRow(0)(state, dispatch, view)
          return true // at the bounds the refusal is announced, and the caret stays
        }),
        'Shift-Tab': inTable(goToCell(-1)),
        Enter: inTable(down),
        'Mod-Enter': inTable(leave),
      },
      plugins(context) {
        const regions = new Set<() => void>()
        /** The wrapper, in read-only mode only, a named region that a keyboard can scroll. */
        function regionView(node: Node, view: EditorView): NodeView {
          const { dom, contentDOM = null } = DOMSerializer.renderSpec(
            view.dom.ownerDocument,
            TABLE_DOM,
          )
          const wrapper = dom as HTMLElement
          let current = node
          const sync = () => {
            for (const name of ['role', 'tabindex', 'aria-label']) wrapper.removeAttribute(name)
            if (view.editable) return
            const columns = current.firstChild?.childCount ?? 0
            wrapper.setAttribute('role', 'region')
            wrapper.setAttribute('tabindex', '0')
            wrapper.setAttribute('aria-label', strings.tableRegion(current.childCount, columns))
          }
          sync()
          regions.add(sync)
          return {
            dom,
            contentDOM,
            update(next) {
              if (next.type !== current.type) return false
              current = next
              sync()
              return true
            },
            ignoreMutation: (mutation) => mutation.type === 'attributes' && mutation.target === dom,
            destroy() {
              regions.delete(sync)
            },
          }
        }
        return [
          tablePlugin(context, fits, strings.tableRefused),
          new Plugin({
            key: KEY,
            state: { init: () => context.announce, apply: (_, value) => value },
            view(view) {
              let editable = view.editable
              return {
                // setEditable updates the view without redrawing the node views.
                update(view) {
                  if (view.editable === editable) return
                  editable = view.editable
                  for (const sync of regions) sync()
                },
              }
            },
            props: { nodeViews: { table: regionView } },
          }),
        ]
      },
    },
  }
}
