// SPDX-License-Identifier: CECILL-C
// Editing tables, @belisama/core/tables (M6-T27; ADR 0010, section 6): the rebuilt table plugin
// and its guards (composition, the host's keys, block mode), cell selections that collapse before
// an input method types, the commands with their refusals and announcements, the keys, the slash
// entries, the read-only region, and tables with lot 2 (selection toolbar, block actions) and with
// suggestions.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import type { Node } from 'prosemirror-model'
import { type Command, NodeSelection, TextSelection } from 'prosemirror-state'
import { CellSelection, TableMap, tableEditingKey } from 'prosemirror-tables'
import { afterEach, describe, expect, it } from 'vitest'
import { blockActionsFeature } from '../src/block-actions.ts'
import {
  type Editor,
  type EditorOptions,
  isBlockMode,
  type NodeJSON,
  selectionInfo,
} from '../src/index.ts'
import { suggestions } from '../src/suggestions.ts'
import { type TablesOptions, tables } from '../src/tables.ts'
import { testWindow } from './support/dom.ts'
import {
  closeAll,
  doc,
  find,
  open,
  p,
  press,
  select,
  strong,
  text,
  type,
} from './support/editing.ts'
import { compose } from './support/suggestions.ts'

afterEach(closeAll)

type Align = 'left' | 'center' | 'right' | null
const attrs = (align: Align = null) => ({ colspan: 1, rowspan: 1, colwidth: null, align })
const cellOf =
  (name: 'table_header' | 'table_cell') =>
  (content: string | NodeJSON = '', align: Align = null): NodeJSON => ({
    type: name,
    attrs: attrs(align),
    content: [typeof content === 'string' ? (content === '' ? p() : p(content)) : content],
  })
const th = cellOf('table_header')
const td = cellOf('table_cell')
const head = (...cells: NodeJSON[]): NodeJSON => ({ type: 'table_head', content: cells })
const tr = (...cells: NodeJSON[]): NodeJSON => ({ type: 'table_row', content: cells })
const table = (...rows: NodeJSON[]): NodeJSON => ({ type: 'table', content: rows })
/** A table of texts: the first row is the header row. */
const grid = (...rows: string[][]): NodeJSON =>
  table(
    head(...(rows[0] ?? []).map((value) => th(value))),
    ...rows.slice(1).map((row) => tr(...row.map((value) => td(value)))),
  )

/** Two body rows. */
const TALL = grid(['Name', 'Role'], ['Ada', 'Math'], ['Bob', 'Art'])
/** One body row. */
const SMALL = grid(['Name', 'Role'], ['Ada', 'Math'])

type Opened = { editor: Editor; said: string[] }
function withTables(
  content: NodeJSON,
  options: TablesOptions = {},
  more: Partial<EditorOptions> = {},
): Opened {
  const said: string[] = []
  const made = tables(options)
  const editor = open(content, {
    extensions: made.definitions,
    features: [made.feature, ...(more.features ?? [])],
    onAnnounce: (value) => said.push(value),
    ...(more.keymap && { keymap: more.keymap }),
    ...(more.editable !== undefined && { editable: more.editable }),
  })
  return { editor, said }
}

/** The first table of the document. */
function tableNode(editor: Editor): Node | null {
  let found: Node | null = null
  editor.view.state.doc.descendants((node) => {
    if (!found && node.type.name === 'table') found = node
    return !found
  })
  return found
}
const texts = (editor: Editor) => {
  const rows: string[][] = []
  tableNode(editor)?.forEach((row) => {
    const line: string[] = []
    row.forEach((cell) => {
      line.push(cell.textContent)
    })
    rows.push(line)
  })
  return rows
}
const types = (editor: Editor) => {
  const rows: string[] = []
  tableNode(editor)?.forEach((row) => {
    const names: string[] = []
    row.forEach((cell) => {
      names.push(cell.type.name)
    })
    rows.push(`${row.type.name}: ${names.join(' ')}`)
  })
  return rows
}
const aligns = (editor: Editor) => {
  const rows: Align[][] = []
  tableNode(editor)?.forEach((row) => {
    const line: Align[] = []
    row.forEach((cell) => {
      line.push(cell.attrs.align)
    })
    rows.push(line)
  })
  return rows
}
/** The row and column of the selection's head cell, or `null` outside a table. */
function at(editor: Editor): { row: number; column: number } | null {
  const { $head } = editor.view.state.selection
  for (let depth = $head.depth; depth > 0; depth--) {
    if ($head.node(depth).type.name === 'table') {
      return { row: $head.index(depth), column: $head.index(depth + 1) }
    }
  }
  return null
}
/** The position of the cell that holds `needle`. */
function cellAt(editor: Editor, needle: string): number {
  const $pos = editor.view.state.doc.resolve(find(editor, needle))
  return $pos.before($pos.depth - 1)
}
/** Selects the cells from the one holding `anchor` to the one holding `head`. */
function selectCells(editor: Editor, anchor: string, head: string): void {
  const { view } = editor
  const selection = CellSelection.create(
    view.state.doc,
    cellAt(editor, anchor),
    cellAt(editor, head),
  )
  view.dispatch(view.state.tr.setSelection(selection))
}
/** The document passes every check of a load (ADR 0010, section 2.4), and its table's map. */
function valid(editor: Editor): void {
  expect(withTables(editor.getJSON() as NodeJSON).editor.getJSON()).toEqual(editor.getJSON())
  const node = tableNode(editor)
  if (node) expect(TableMap.get(node).problems).toBe(null)
}
const undo = (editor: Editor) => expect(editor.run('undo')).toBe('done')
const keydown = (editor: Editor, init: Record<string, unknown>) => {
  const event = new testWindow.KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    ...init,
  })
  editor.view.dom.dispatchEvent(event as unknown as Event)
  return event.defaultPrevented
}

describe('M6-T27-1: the rebuilt table plugin', () => {
  it("installs prosemirror-tables' plugin state under its key, without column resizing", () => {
    const { editor } = withTables(doc(SMALL))
    const keys = editor.view.state.plugins.map(
      (plugin) => (plugin as unknown as { key: string }).key,
    )
    expect(tableEditingKey.getState(editor.view.state)).toBe(null)
    expect(keys.filter((key) => key.startsWith('tableColumnResizing'))).toEqual([])
    expect(editor.view.state.plugins.filter((p) => p.spec.key === tableEditingKey)).toHaveLength(1)
  })

  it('its appendTransaction normalises a cell node selection, but not during a composition', () => {
    const { editor } = withTables(doc(p('Intro'), SMALL))
    const { view } = editor
    const cell = cellAt(editor, 'Ada')
    view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, cell)))
    expect(view.state.selection).toBeInstanceOf(CellSelection)
    const composing = view.state.tr.setSelection(NodeSelection.create(view.state.doc, cell))
    view.dispatch(composing.setMeta('composition', 1))
    expect(view.state.selection).toBeInstanceOf(NodeSelection)
  })

  it('Shift-arrows extend a cell selection; Backspace and Delete clear the selected cells', () => {
    const { editor } = withTables(doc(p('Intro'), TALL))
    selectCells(editor, 'Name', 'Role')
    expect(press(editor, { key: 'ArrowDown', shift: true })).toBe(true)
    const selection = editor.view.state.selection as CellSelection
    expect(selection.ranges).toHaveLength(4)
    expect(press(editor, { key: 'Backspace' })).toBe(true)
    expect(texts(editor)).toEqual([
      ['', ''],
      ['', ''],
      ['Bob', 'Art'],
    ])
    valid(editor)
    selectCells(editor, 'Bob', 'Art')
    expect(press(editor, { key: 'Delete' })).toBe(true)
    expect(texts(editor)[2]).toEqual(['', ''])
  })

  it('does nothing while composing: keys, triple click and mouse down', () => {
    const { editor } = withTables(doc(p('Intro'), TALL))
    const { view } = editor
    compose(editor, 'compositionstart')
    expect(view.composing).toBe(true)
    // compositionstart reads the DOM's selection: the cells are selected after it.
    selectCells(editor, 'Name', 'Role')
    // A key down without isComposing would end the composition (prosemirror-view).
    expect(press(editor, { key: 'ArrowDown', shift: true, isComposing: true })).toBe(false)
    expect((view.state.selection as CellSelection).ranges).toHaveLength(2)
    expect(press(editor, { key: 'Backspace', isComposing: true })).toBe(false)
    expect(texts(editor)[0]).toEqual(['Name', 'Role'])
    const pos = find(editor, 'Ada')
    const click = new testWindow.MouseEvent('click') as unknown as MouseEvent
    expect(view.someProp('handleTripleClick', (f) => f(view, pos, click))).toBeFalsy()
    // Shift and a press in a cell start prosemirror-tables' mouse selection (its plugin state).
    const shiftDown = () => {
      const event = new testWindow.MouseEvent('mousedown', {
        bubbles: true,
        button: 0,
        shiftKey: true,
      })
      view.someProp('handleDOMEvents', (events) =>
        events.mousedown?.(view, event as unknown as MouseEvent),
      )
      const started = tableEditingKey.getState(view.state) ?? null
      view.dom.ownerDocument.dispatchEvent(new testWindow.MouseEvent('mouseup') as unknown as Event)
      return started
    }
    expect(shiftDown()).toBe(null)
    compose(editor, 'compositionend')
    expect(view.someProp('handleTripleClick', (f) => f(view, pos, click))).toBe(true)
    expect(view.state.selection).toBeInstanceOf(CellSelection)
    expect(shiftDown()).not.toBe(null)
  })

  it('ignores a key down an input method flags (isComposing, keyCode 229) before view.composing is set', () => {
    for (const flag of [{ isComposing: true }, { keyCode: 229 }]) {
      const { editor } = withTables(doc(p('Intro'), TALL))
      const { view } = editor
      select(editor, 'Name', 4)
      expect(view.composing).toBe(false)
      // Without the flag, Shift-ArrowRight at a cell's end selects cells (the control).
      expect(keydown(editor, { key: 'ArrowRight', shiftKey: true, ...flag })).toBe(false)
      expect(view.state.selection, JSON.stringify(flag)).toBeInstanceOf(TextSelection)
      expect(view.state.selection.from).toBe(find(editor, 'Name') + 4)
      expect(keydown(editor, { key: 'ArrowRight', shiftKey: true })).toBe(true)
      expect(view.state.selection).toBeInstanceOf(CellSelection)
    }
  })

  it('leaves a key the host binds or frees to the host', () => {
    const { editor } = withTables(
      doc(p('Intro'), TALL),
      {},
      {
        keymap: { 'Shift-ArrowDown': false, Backspace: 'toggleStrong' },
      },
    )
    selectCells(editor, 'Name', 'Role')
    expect(press(editor, { key: 'ArrowDown', shift: true })).toBe(false)
    expect((editor.view.state.selection as CellSelection).ranges).toHaveLength(2)
    press(editor, { key: 'Backspace' })
    expect(texts(editor)[0]).toEqual(['Name', 'Role'])
  })

  it('in block mode, Backspace and Delete delete the whole table (ADR 0009), not the cells', () => {
    for (const key of ['Backspace', 'Delete']) {
      const { editor } = withTables(
        doc(p('Intro'), TALL, p('Outro')),
        {},
        {
          features: [blockActionsFeature()],
        },
      )
      selectCells(editor, 'Name', 'Role')
      press(editor, { key: 'Escape' })
      expect(isBlockMode(editor.view.state)).toBe(true)
      press(editor, { key })
      expect(editor.getJSON()).toEqual(doc(p('Intro'), p('Outro')))
      closeAll()
    }
  })

  it('in block mode with the caret in a cell, Backspace deletes the table', () => {
    const { editor } = withTables(
      doc(p('Intro'), SMALL, p('Outro')),
      {},
      {
        features: [blockActionsFeature()],
      },
    )
    select(editor, 'Ada', 1)
    press(editor, { key: 'Escape' })
    press(editor, { key: 'Backspace' })
    expect(editor.getJSON()).toEqual(doc(p('Intro'), p('Outro')))
  })

  it('a pasted table fills the selected cells; a paste that would pass the bounds is refused', () => {
    const html = '<table><tr><th>x</th><th>y</th></tr><tr><td>z</td><td>w</td></tr></table>'
    const { editor, said } = withTables(doc(p('Intro'), TALL), { maxColumns: 2 })
    selectCells(editor, 'Name', 'Math')
    editor.view.pasteHTML(html)
    expect(texts(editor)).toEqual([
      ['x', 'y'],
      ['z', 'w'],
      ['Bob', 'Art'],
    ])
    valid(editor)
    select(editor, 'Art', 0)
    editor.view.pasteHTML(html) // from the last column: a third column would be needed
    expect(texts(editor)).toEqual([
      ['x', 'y'],
      ['z', 'w'],
      ['Bob', 'Art'],
    ])
    expect(said.at(-1)).toBe('Not possible in this table')
  })
})

describe('M6-T27-1: pasting cells', () => {
  it('pasted header cells become body cells in a body row, growing the table within the bounds', () => {
    const { editor } = withTables(doc(p('Intro'), TALL))
    select(editor, 'Bob', 1)
    editor.view.pasteHTML(
      '<table><tr><th>x</th><th>y</th></tr><tr><td>z</td><td>w</td></tr></table>',
    )
    expect(texts(editor)).toEqual([
      ['Name', 'Role'],
      ['Ada', 'Math'],
      ['x', 'y'],
      ['z', 'w'],
    ])
    expect(types(editor).slice(2)).toEqual([
      'table_row: table_cell table_cell',
      'table_row: table_cell table_cell',
    ])
    valid(editor)
  })
})

describe('M6-T27-2: a cell selection never meets an input method', () => {
  const typing: Array<[string, Record<string, unknown>]> = [
    ['a printable key', { key: 'é' }],
    ['a space', { key: ' ' }],
    ['Shift and a letter', { key: 'A', shiftKey: true }],
    ['Option and a letter (a Mac)', { key: 'å', altKey: true }],
    ['AltGr as Ctrl and Alt (Windows)', { key: '@', ctrlKey: true, altKey: true }],
    ['Process', { key: 'Process' }],
    ['Dead', { key: 'Dead' }],
    ['key code 229', { key: 'Unidentified', keyCode: 229 }],
  ]
  for (const [name, init] of typing) {
    it(`${name} collapses it to the end of its anchor cell, the document unchanged`, () => {
      const { editor } = withTables(doc(p('Intro'), TALL))
      selectCells(editor, 'Math', 'Name') // anchor in the body, head in the header
      const before = editor.getJSON()
      expect(keydown(editor, init)).toBe(false) // the browser then acts
      const { selection } = editor.view.state
      expect(selection).toBeInstanceOf(TextSelection)
      expect(selection.empty).toBe(true)
      expect(selection.from).toBe(find(editor, 'Math') + 4)
      expect(editor.getJSON()).toEqual(before)
    })
  }

  it('typing then lands in the anchor cell, every other cell intact', () => {
    const { editor } = withTables(doc(p('Intro'), TALL))
    selectCells(editor, 'Ada', 'Role')
    keydown(editor, { key: 'Dead' })
    type(editor, 'é')
    expect(texts(editor)).toEqual([
      ['Name', 'Role'],
      ['Adaé', 'Math'],
      ['Bob', 'Art'],
    ])
  })

  it('a shortcut, Shift alone or an arrow keeps the cell selection', () => {
    const { editor } = withTables(doc(p('Intro'), TALL))
    for (const init of [
      { key: 'q', ctrlKey: true },
      { key: 'q', metaKey: true },
      { key: 'Shift', shiftKey: true },
      { key: 'Escape' },
    ]) {
      selectCells(editor, 'Ada', 'Role')
      keydown(editor, init)
      expect(editor.view.state.selection, JSON.stringify(init)).toBeInstanceOf(CellSelection)
    }
  })
})

describe('M6-T27-3: commands', () => {
  it('addRowBefore: refused in the header row and over header and body; a body row before', () => {
    const { editor, said } = withTables(doc(p('Intro'), SMALL))
    select(editor, 'Name', 1)
    expect(editor.run('addRowBefore')).toBe('refused')
    selectCells(editor, 'Name', 'Math')
    expect(editor.run('addRowBefore')).toBe('refused')
    select(editor, 'Ada', 1)
    expect(editor.run('addRowBefore')).toBe('done')
    expect(texts(editor)).toEqual([
      ['Name', 'Role'],
      ['', ''],
      ['Ada', 'Math'],
    ])
    expect(types(editor)[1]).toBe('table_row: table_cell table_cell')
    expect(said).toEqual(['Row 2 added'])
    valid(editor)
  })

  it('addRowAfter: below the selection, body cells, even from the header row; one undo step', () => {
    const { editor, said } = withTables(doc(p('Intro'), SMALL))
    selectCells(editor, 'Name', 'Math')
    expect(editor.run('addRowAfter')).toBe('done')
    expect(texts(editor)).toEqual([
      ['Name', 'Role'],
      ['Ada', 'Math'],
      ['', ''],
    ])
    expect(said).toEqual(['Row 3 added'])
    valid(editor)
    select(editor, 'Name', 1)
    expect(editor.run('addRowAfter')).toBe('done')
    expect(types(editor)).toEqual([
      'table_head: table_header table_header',
      'table_row: table_cell table_cell',
      'table_row: table_cell table_cell',
      'table_row: table_cell table_cell',
    ])
    undo(editor)
    expect(texts(editor)).toEqual([
      ['Name', 'Role'],
      ['Ada', 'Math'],
      ['', ''],
    ])
    undo(editor)
    expect(editor.getJSON()).toEqual(doc(p('Intro'), SMALL))
  })

  it('addRowAfter: refused at maxRows; a refusal is announced only when the command acts', () => {
    const { editor, said } = withTables(doc(SMALL), { maxRows: 2 })
    select(editor, 'Ada', 1)
    expect(editor.can('addRowAfter')).toBe(false)
    expect(editor.run('addRowAfter')).toBe('refused')
    expect(texts(editor)).toEqual([
      ['Name', 'Role'],
      ['Ada', 'Math'],
    ])
    expect(said).toEqual([])
    const command = tables({ maxRows: 2 }).feature.commands?.addRowAfter?.() as Command
    expect(command(editor.view.state, editor.view.dispatch, editor.view)).toBe(false)
    expect(said).toEqual(['Not possible in this table'])
  })

  it('addColumnBefore and addColumnAfter: a header cell in the header row, body cells below', () => {
    const { editor, said } = withTables(doc(p('Intro'), SMALL))
    selectCells(editor, 'Role', 'Math')
    expect(editor.run('addColumnAfter')).toBe('done')
    expect(types(editor)).toEqual([
      'table_head: table_header table_header table_header',
      'table_row: table_cell table_cell table_cell',
    ])
    expect(texts(editor)).toEqual([
      ['Name', 'Role', ''],
      ['Ada', 'Math', ''],
    ])
    valid(editor)
    selectCells(editor, 'Name', 'Ada')
    expect(editor.run('addColumnBefore')).toBe('done')
    expect(types(editor)).toEqual([
      'table_head: table_header table_header table_header table_header',
      'table_row: table_cell table_cell table_cell table_cell',
    ])
    expect(texts(editor)).toEqual([
      ['', 'Name', 'Role', ''],
      ['', 'Ada', 'Math', ''],
    ])
    expect(said).toEqual(['Column 3 added', 'Column 1 added'])
    valid(editor)
    undo(editor)
    undo(editor)
    expect(editor.getJSON()).toEqual(doc(p('Intro'), SMALL))
  })

  it('addColumnAfter: refused at maxColumns', () => {
    const { editor } = withTables(doc(SMALL), { maxColumns: 2 })
    select(editor, 'Math', 1)
    expect(editor.run('addColumnAfter')).toBe('refused')
    expect(editor.run('addColumnBefore')).toBe('refused')
  })

  it('deleteRow: refused over the header row or for the last body row; deletes body rows', () => {
    const { editor, said } = withTables(doc(p('Intro'), TALL))
    selectCells(editor, 'Name', 'Math')
    expect(editor.run('deleteRow')).toBe('refused')
    select(editor, 'Name', 1)
    expect(editor.run('deleteRow')).toBe('refused')
    selectCells(editor, 'Ada', 'Art')
    expect(editor.run('deleteRow')).toBe('refused') // every body row
    select(editor, 'Ada', 1)
    expect(editor.run('deleteRow')).toBe('done')
    expect(texts(editor)).toEqual([
      ['Name', 'Role'],
      ['Bob', 'Art'],
    ])
    expect(said).toEqual(['Row deleted'])
    valid(editor)
    select(editor, 'Bob', 1)
    expect(editor.run('deleteRow')).toBe('refused') // a single body row
    undo(editor)
    expect(editor.getJSON()).toEqual(doc(p('Intro'), TALL))
  })

  it('deleteColumn: refused for the last column; deletes the selected columns', () => {
    const { editor, said } = withTables(doc(p('Intro'), TALL))
    selectCells(editor, 'Name', 'Art')
    expect(editor.run('deleteColumn')).toBe('refused')
    selectCells(editor, 'Role', 'Math')
    expect(editor.run('deleteColumn')).toBe('done')
    expect(texts(editor)).toEqual([['Name'], ['Ada'], ['Bob']])
    expect(said).toEqual(['Column deleted'])
    valid(editor)
    select(editor, 'Ada', 1)
    expect(editor.run('deleteColumn')).toBe('refused')
  })

  it('deleteTable: the whole table in one undo step, from a cell selection or the caret', () => {
    const { editor } = withTables(doc(p('Intro'), SMALL, p('Outro')))
    selectCells(editor, 'Name', 'Math')
    expect(editor.run('deleteTable')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(p('Intro'), p('Outro')))
    undo(editor)
    expect(editor.getJSON()).toEqual(doc(p('Intro'), SMALL, p('Outro')))
    select(editor, 'Intro', 1)
    expect(editor.run('deleteTable')).toBe('refused')
  })

  it('deleteTable: a table alone in the document leaves an empty paragraph', () => {
    const { editor } = withTables(doc(SMALL))
    select(editor, 'Ada', 1)
    expect(editor.run('deleteTable')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(p()))
  })

  it('setColumnAlign: every cell of the selected columns, header included; one undo step', () => {
    const { editor } = withTables(doc(p('Intro'), TALL))
    selectCells(editor, 'Role', 'Math')
    expect(editor.run('setColumnAlign', 'center')).toBe('done')
    expect(aligns(editor)).toEqual([
      [null, 'center'],
      [null, 'center'],
      [null, 'center'],
    ])
    select(editor, 'Name', 1)
    expect(editor.run('setColumnAlign', 'right')).toBe('done')
    expect(editor.run('setColumnAlign', null)).toBe('done')
    expect(aligns(editor)[2]).toEqual([null, 'center'])
    for (const align of ['justify', 3, undefined]) {
      expect(editor.run('setColumnAlign', align), String(align)).toBe('refused')
    }
    // The alignment the columns already have: done, silently, with no transaction.
    const { editor: same, said } = withTables(doc(p('Intro'), TALL))
    selectCells(same, 'Role', 'Math')
    expect(same.run('setColumnAlign', null)).toBe('done')
    same.view.dispatch = () => expect.unreachable('no transaction for the same alignment')
    expect(same.run('setColumnAlign', null)).toBe('done')
    expect(said).toEqual([])
    undo(editor)
    expect(aligns(editor)[0]).toEqual(['right', 'center'])
    valid(editor)
  })

  it('goToCell(1) and goToCell(-1) move to the next and previous cell, selecting its text', () => {
    const { editor } = withTables(doc(p('Intro'), SMALL))
    selectCells(editor, 'Name', 'Ada')
    expect(editor.run('goToCell', 1)).toBe('done')
    expect(at(editor)).toEqual({ row: 1, column: 1 })
    expect(
      editor.view.state.doc.textBetween(
        editor.view.state.selection.from,
        editor.view.state.selection.to,
      ),
    ).toBe('Math')
    expect(editor.run('goToCell', 1)).toBe('refused') // the last cell
    expect(editor.run('goToCell', -1)).toBe('done')
    expect(at(editor)).toEqual({ row: 1, column: 0 })
    expect(editor.run('goToCell', 2)).toBe('refused')
    select(editor, 'Intro', 1)
    expect(editor.run('goToCell', 1)).toBe('refused')
  })

  it('every command is refused outside a table', () => {
    const { editor } = withTables(doc(p('Intro'), SMALL))
    select(editor, 'Intro', 1)
    for (const name of [
      'addRowBefore',
      'addRowAfter',
      'addColumnBefore',
      'addColumnAfter',
      'deleteRow',
      'deleteColumn',
      'deleteTable',
    ]) {
      expect(editor.can(name), name).toBe(false)
    }
    expect(editor.can('setColumnAlign', 'left')).toBe(false)
  })
})

describe('M6-T27-3: slash entries', () => {
  const IDS = [
    'tableAddRowBefore',
    'tableAddRowAfter',
    'tableAddColumnBefore',
    'tableAddColumnAfter',
    'tableDeleteRow',
    'tableDeleteColumn',
    'tableDeleteTable',
    'tableAlignLeft',
    'tableAlignCenter',
    'tableAlignRight',
    'tableAlignNone',
  ]
  const ids = (editor: Editor) =>
    editor.menu.state().items.map((item) => item.id.replace(/^.*-slash-/, ''))

  it('inside a table only, those that apply; labels from the strings', () => {
    const { editor } = withTables(doc(p(), TALL), {
      strings: { slashAddRowAfter: 'Ligne en dessous' },
    })
    select(editor, 'Ada', 3)
    type(editor, ' /')
    const listed = editor.menu.state().items
    expect(listed.map((item) => item.label)).toContain('Ligne en dessous')
    const inside = ids(editor)
    // The column has no alignment to clear.
    expect(IDS.filter((id) => !inside.some((one) => one.endsWith(id)))).toEqual(['tableAlignNone'])
    editor.menu.close()
    select(editor, 'Name', 4)
    type(editor, ' /')
    const header = ids(editor)
    expect(header.some((one) => one.endsWith('tableAddRowBefore'))).toBe(false)
    expect(header.some((one) => one.endsWith('tableDeleteRow'))).toBe(false)
    editor.menu.close()
    const { view } = editor
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1)))
    type(editor, '/')
    expect(ids(editor).filter((id) => IDS.some((one) => id.endsWith(one)))).toEqual([])
  })

  it('an entry runs its command', () => {
    const { editor, said } = withTables(doc(p(), TALL))
    select(editor, 'Ada', 3)
    type(editor, ' /')
    const item = editor.menu.state().items.find((one) => one.id.endsWith('tableAddRowAfter'))
    expect(item).toBeDefined()
    expect(editor.menu.select(item?.id ?? '')).toBe('done')
    expect(texts(editor)).toEqual([
      ['Name', 'Role'],
      ['Ada ', 'Math'],
      ['', ''],
      ['Bob', 'Art'],
    ])
    expect(said).toContain('Row 3 added')
  })
})

describe('M6-T27-4: keys', () => {
  it('Tab and Shift-Tab move cell by cell, selecting the text; Shift-Tab stops at the first', () => {
    const { editor } = withTables(doc(p('Intro'), SMALL, p('Outro')))
    select(editor, 'Name', 2)
    expect(press(editor, { key: 'Tab' })).toBe(true)
    expect(at(editor)).toEqual({ row: 0, column: 1 })
    const { from, to } = editor.view.state.selection
    expect(editor.view.state.doc.textBetween(from, to)).toBe('Role')
    expect(press(editor, { key: 'Tab', shift: true })).toBe(true)
    expect(at(editor)).toEqual({ row: 0, column: 0 })
    expect(press(editor, { key: 'Tab', shift: true })).toBe(false) // focus moves back
    expect(at(editor)).toEqual({ row: 0, column: 0 })
  })

  it('Tab in the last cell adds a row, announced, and moves into it; one undo step', () => {
    const { editor, said } = withTables(doc(p('Intro'), SMALL, p('Outro')))
    select(editor, 'Math', 4)
    expect(press(editor, { key: 'Tab' })).toBe(true)
    expect(at(editor)).toEqual({ row: 2, column: 0 })
    expect(texts(editor)).toEqual([
      ['Name', 'Role'],
      ['Ada', 'Math'],
      ['', ''],
    ])
    expect(said).toEqual(['Row 3 added'])
    type(editor, 'Bob')
    expect(texts(editor)[2]).toEqual(['Bob', ''])
    undo(editor)
    undo(editor)
    expect(editor.getJSON()).toEqual(doc(p('Intro'), SMALL, p('Outro')))
  })

  it('Tab in the last cell at maxRows is refused, announced, and goes no further', () => {
    const { editor, said } = withTables(doc(SMALL), { maxRows: 2 })
    select(editor, 'Math', 4)
    expect(press(editor, { key: 'Tab' })).toBe(true)
    expect(texts(editor)).toHaveLength(2)
    expect(said).toEqual(['Not possible in this table'])
  })

  it('Enter moves to the cell below; from the last row it adds a row (announced)', () => {
    const { editor, said } = withTables(doc(p('Intro'), SMALL))
    select(editor, 'Role', 1)
    expect(press(editor, { key: 'Enter' })).toBe(true)
    expect(at(editor)).toEqual({ row: 1, column: 1 })
    expect(editor.view.state.selection.from).toBe(find(editor, 'Math') + 4)
    expect(press(editor, { key: 'Enter' })).toBe(true)
    expect(at(editor)).toEqual({ row: 2, column: 1 })
    expect(texts(editor)).toEqual([
      ['Name', 'Role'],
      ['Ada', 'Math'],
      ['', ''],
    ])
    expect(said).toEqual(['Row 3 added'])
    valid(editor)
  })

  it('Enter with cells selected moves below the anchor cell', () => {
    const { editor } = withTables(doc(p('Intro'), TALL))
    selectCells(editor, 'Name', 'Math')
    expect(press(editor, { key: 'Enter' })).toBe(true)
    expect(at(editor)).toEqual({ row: 1, column: 0 })
    expect(editor.view.state.selection).toBeInstanceOf(TextSelection)
  })

  it('Mod-Enter leaves the table: a new empty paragraph after it, the caret there', () => {
    for (const after of [[p('Outro')], []]) {
      const { editor } = withTables(doc(p('Intro'), SMALL, ...after))
      select(editor, 'Ada', 1)
      expect(press(editor, { key: 'Enter', mod: true })).toBe(true)
      expect(editor.getJSON()).toEqual(doc(p('Intro'), SMALL, p(), ...after))
      expect(at(editor)).toBe(null)
      expect(editor.view.state.selection.$from.parent.type.name).toBe('paragraph')
      expect(editor.view.state.selection.$from.depth).toBe(1)
      undo(editor)
      expect(editor.getJSON()).toEqual(doc(p('Intro'), SMALL, ...after))
      closeAll()
    }
  })

  it('Shift-Enter stays a hard break in the cell', () => {
    const { editor } = withTables(doc(p('Intro'), SMALL))
    select(editor, 'Ada', 1)
    expect(press(editor, { key: 'Enter', shift: true })).toBe(true)
    expect(texts(editor)).toEqual([
      ['Name', 'Role'],
      ['Ada', 'Math'],
    ])
    expect(tableNode(editor)?.child(1).child(0).firstChild?.childCount).toBe(3)
  })

  it('outside a table the keys keep their meaning', () => {
    const { editor } = withTables(doc(p('Intro'), SMALL))
    select(editor, 'Intro', 5)
    expect(press(editor, { key: 'Tab' })).toBe(false)
    press(editor, { key: 'Enter' })
    expect(editor.getJSON()).toEqual(doc(p('Intro'), p(), SMALL))
  })

  it('during a composition the keys are the input method’s', () => {
    const { editor } = withTables(doc(p('Intro'), SMALL))
    select(editor, 'Ada', 1)
    compose(editor, 'compositionstart')
    for (const key of ['Tab', 'Enter']) {
      expect(press(editor, { key, isComposing: true }), key).toBe(false)
    }
    expect(press(editor, { key: 'Enter', mod: true, isComposing: true })).toBe(false)
    expect(at(editor)).toEqual({ row: 1, column: 0 })
    compose(editor, 'compositionend')
  })

  it('in block mode the keys are inactive: Tab goes to the browser, the commands decline', () => {
    const made = tables()
    const { editor } = withTables(
      doc(p('Intro'), SMALL),
      {},
      {
        features: [blockActionsFeature()],
      },
    )
    select(editor, 'Ada', 1)
    press(editor, { key: 'Escape' })
    expect(isBlockMode(editor.view.state)).toBe(true)
    expect(press(editor, { key: 'Tab' })).toBe(false)
    const keys = made.feature.keymap ?? {}
    for (const [key, command] of Object.entries(keys)) {
      expect((command as Command)(editor.view.state, undefined, editor.view), key).toBe(false)
    }
    expect(Object.keys(keys).sort()).toEqual(['Enter', 'Mod-Enter', 'Shift-Tab', 'Tab'])
  })

  it('a key the host frees goes to the browser', () => {
    const { editor } = withTables(doc(p('Intro'), SMALL), {}, { keymap: { Tab: false } })
    select(editor, 'Ada', 1)
    expect(press(editor, { key: 'Tab' })).toBe(false)
    expect(at(editor)).toEqual({ row: 1, column: 0 })
  })
})

describe('M6-T27-5: the read-only region', () => {
  const wrapper = (editor: Editor) =>
    editor.view.dom.querySelector('.belisama-table') as HTMLElement

  it('is a named, focusable region in read-only mode only, synced on setEditable', () => {
    const { editor } = withTables(doc(p('Intro'), TALL))
    const names = () => [
      wrapper(editor).getAttribute('role'),
      wrapper(editor).getAttribute('tabindex'),
      wrapper(editor).getAttribute('aria-label'),
    ]
    expect(names()).toEqual([null, null, null])
    expect(editor.setEditable(false)).toBe('done')
    expect(names()).toEqual(['region', '0', 'Table, 3 rows, 2 columns'])
    expect(editor.setEditable(true)).toBe('done')
    expect(names()).toEqual([null, null, null])
  })

  it('starts read-only, follows setJSON, and takes its name from the strings', () => {
    const { editor } = withTables(
      doc(SMALL),
      { strings: { tableRegion: (rows, columns) => `Tableau ${rows} × ${columns}` } },
      { editable: false },
    )
    expect(wrapper(editor).getAttribute('aria-label')).toBe('Tableau 2 × 2')
    expect(wrapper(editor).getAttribute('role')).toBe('region')
    expect(editor.setJSON(doc(grid(['a', 'b', 'c'], ['1', '2', '3'], ['4', '5', '6'])))).toBe(
      'done',
    )
    expect(wrapper(editor).getAttribute('aria-label')).toBe('Tableau 3 × 3')
  })
})

describe('M6-T27-6: with lot 2', () => {
  it('selectionInfo reads a cell selection through its ranges', () => {
    const bold = (value: string) => p(text(value, strong))
    const content = doc(
      p('Intro'),
      table(head(th(bold('Name')), th(bold('Role'))), tr(td(bold('Ada')), td('Math'))),
    )
    const { editor } = withTables(content)
    selectCells(editor, 'Name', 'Role')
    const info = selectionInfo(editor)
    expect(info.empty).toBe(false)
    expect([info.from, info.to]).toEqual([cellAt(editor, 'Name') + 1, cellAt(editor, 'Role') + 7])
    expect(info.marks).toEqual(['strong'])
    expect(info.rect).not.toBe(null)
    selectCells(editor, 'Name', 'Math')
    expect(selectionInfo(editor).marks).toEqual([])
  })

  it('block actions treat the table as one block from a cell: duplicate and move', () => {
    const { editor } = withTables(
      doc(p('Intro'), SMALL),
      {},
      {
        features: [blockActionsFeature()],
      },
    )
    select(editor, 'Ada', 1)
    expect(editor.run('duplicateBlock')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(p('Intro'), SMALL, SMALL))
    select(editor, 'Ada', 1)
    expect(editor.run('moveBlockUp')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(SMALL, p('Intro'), SMALL))
    selectCells(editor, 'Name', 'Math')
    expect(editor.run('moveBlockDown')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(p('Intro'), SMALL, SMALL))
  })
})

describe('M6-T27-7: suggestions', () => {
  it('a payload that would reshape or split a table is refused; one in a cell is held', () => {
    const events: unknown[] = []
    const { editor } = withTables(
      doc(p('Intro'), TALL),
      {},
      {
        features: [suggestions({ onEvent: (event) => events.push(event) })],
      },
    )
    const node = tableNode(editor) as Node
    const tableStart = cellAt(editor, 'Name') - 1 // the start of the table's content
    const secondRow = tableStart + (node.child(0).nodeSize as number)
    const payloads = [
      // a row of the right width added between the rows
      {
        id: 'row',
        range: { from: secondRow, to: secondRow },
        expected: '',
        replacement: { blocks: [tr(td('x'), td('y'))] },
      },
      // a ragged row
      {
        id: 'ragged',
        range: { from: secondRow, to: secondRow },
        expected: '',
        replacement: { blocks: [tr(td('x'))] },
      },
      // a body row removed
      {
        id: 'removed',
        range: { from: secondRow, to: secondRow + node.child(1).nodeSize },
        expected: 'Ada\nMath',
        replacement: { blocks: [] },
      },
      // two paragraphs in a cell
      {
        id: 'split',
        range: { from: cellAt(editor, 'Ada') + 1, to: cellAt(editor, 'Ada') + 6 },
        expected: 'Ada',
        replacement: { blocks: [p('A'), p('da')] },
      },
    ]
    expect(editor.run('addSuggestions', payloads)).toBe('done')
    expect(events).toEqual([
      { id: 'row', state: 'refused', reason: 'shape' },
      { id: 'ragged', state: 'refused', reason: 'shape' },
      { id: 'removed', state: 'refused', reason: 'shape' },
      { id: 'split', state: 'refused', reason: 'shape' },
    ])
    events.length = 0
    const from = find(editor, 'Ada')
    const inCell = {
      id: 'cell',
      range: { from, to: from + 3 },
      expected: 'Ada',
      replacement: { text: 'Grace' },
    }
    expect(editor.run('addSuggestions', [inCell])).toBe('done')
    expect(events).toEqual([{ id: 'cell', state: 'pending' }])
  })
})
