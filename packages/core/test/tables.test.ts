// SPDX-License-Identifier: CECILL-C
// The tables entry, @belisama/core/tables (M6-T26; ADR 0010, sections 1, 5, 6 and 7): the five
// node definitions and prosemirror-tables' view of them, the whole-table check on every load path,
// the rendering, HTML import and paste with their normalisation and hostile fixtures, GFM Markdown
// in and out, `insertTable` and the slash entry "Table".
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { Selection } from 'prosemirror-state'
import { CellSelection, TableMap, tableNodeTypes } from 'prosemirror-tables'
import { afterEach, describe, expect, it } from 'vitest'
import { renderHTML } from '../src/html.ts'
import {
  ConfigurationError,
  DocumentError,
  type Editor,
  type NodeJSON,
  parseHTML,
} from '../src/index.ts'
import { getMarkdown, setMarkdown } from '../src/markdown.ts'
import { defaultTableStrings, type TablesOptions, tables } from '../src/tables.ts'
import {
  br,
  closeAll,
  code,
  doc,
  li,
  link,
  open,
  p,
  quote,
  select,
  strong,
  text,
  type,
  ul,
} from './support/editing.ts'
import { HOSTILE_PASTE } from './support/fixtures.ts'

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

const SMALL = grid(['Name', 'Role'], ['Ada', 'Math'])

function withTables(content?: NodeJSON, options: TablesOptions = {}): Editor {
  const made = tables(options)
  return open(content, { extensions: made.definitions, features: [made.feature] })
}

describe('the definitions and prosemirror-tables', () => {
  it('M6-T26-1: tables() gives five definitions, table_head before table_row, and a feature', () => {
    const made = tables()
    expect(made.definitions.map((definition) => definition.name)).toEqual([
      'table',
      'table_head',
      'table_row',
      'table_header',
      'table_cell',
    ])
    expect(made.feature.name).toBe('tables')
    expect(Object.isFrozen(made.definitions[0])).toBe(true)
  })

  it("M6-T26-1: prosemirror-tables' type lookup finds the body row, the cell and the header cell", () => {
    const { schema } = withTables().view.state
    const types = tableNodeTypes(schema)
    expect(types.table?.name).toBe('table')
    // Both rows have the role 'row': the last one declared wins, so table_head comes first.
    expect(types.row?.name).toBe('table_row')
    expect(types.cell?.name).toBe('table_cell')
    expect(types.header_cell?.name).toBe('table_header')
  })

  it('M6-T26-1: TableMap reads a table, its header row included', () => {
    const editor = withTables(doc(grid(['a', 'b', 'c'], ['1', '2', '3'], ['4', '5', '6'])))
    const node = editor.view.state.doc.firstChild
    const map = TableMap.get(node as never)
    expect([map.width, map.height, map.problems]).toEqual([3, 3, null])
  })

  it("M6-T26-8: importing the entry registers prosemirror-tables' selection JSON id 'cell', once", () => {
    const editor = withTables(doc(SMALL))
    const { doc: node } = editor.view.state
    // The first header cell is at 2; the head row ends at 19, the last body cell is at 20 + 7.
    const restored = Selection.fromJSON(node, { type: 'cell', anchor: 2, head: 27 })
    expect(restored).toBeInstanceOf(CellSelection)
    expect(restored.ranges).toHaveLength(4)
    // A second copy of prosemirror-tables would register it again: the error the README names.
    expect(() => Selection.jsonID('cell', restored.constructor as never)).toThrow(
      'Duplicate use of selection JSON ID cell',
    )
  })

  it('M6-T26-2: refuses bounds that are not whole numbers, and strings of the wrong kind', () => {
    for (const options of [
      { maxRows: 1 },
      { maxRows: 2.5 },
      { maxColumns: 0 },
      { maxColumns: '3' },
      { strings: { slashTable: 3 } },
      { strings: { tableRowAdded: 'Row added' } },
    ]) {
      expect(() => tables(options as TablesOptions), JSON.stringify(options)).toThrow(
        ConfigurationError,
      )
    }
    expect(() => tables(null as never)).toThrow(ConfigurationError)
  })

  it('M6-T26-2: the English strings, each replaceable', () => {
    expect(defaultTableStrings.tableRegion(3, 2)).toBe('Table, 3 rows, 2 columns')
    expect(defaultTableStrings.tableRowAdded(4)).toBe('Row 4 added')
    expect(defaultTableStrings.tableColumnAdded(2)).toBe('Column 2 added')
    expect(defaultTableStrings.slashTable).toBe('Table')
    expect(Object.isFrozen(defaultTableStrings)).toBe(true)
  })
})

describe('JSON and the whole-table check', () => {
  it('FR-J1: a table saves back unchanged, alignment included', () => {
    const content = doc(
      p('Intro'),
      table(
        head(th('Name', 'left'), th('Score', 'right')),
        tr(td('Ada', 'left'), td(p('9', br, text('10', strong)), 'right')),
        tr(td('', 'center'), td()),
      ),
    )
    expect(withTables(content).getJSON()).toEqual(content)
  })

  const refused: Array<[string, NodeJSON]> = [
    ['a ragged row', table(head(th('a'), th('b')), tr(td('1')))],
    ['a longer row', table(head(th('a')), tr(td('1'), td('2')))],
    ['a colspan of 2', table(head(th('a')), tr({ ...td('1'), attrs: { ...attrs(), colspan: 2 } }))],
    ['a rowspan of 2', table(head({ ...th('a'), attrs: { ...attrs(), rowspan: 2 } }), tr(td()))],
    ['a colspan of 0', table(head({ ...th('a'), attrs: { ...attrs(), colspan: 0 } }), tr(td()))],
    ['a width', table(head({ ...th('a'), attrs: { ...attrs(), colwidth: [100] } }), tr(td()))],
    ['an unknown alignment', table(head(th('a', 'justify' as Align)), tr(td()))],
    ['an alignment of another type', table(head(th('a')), tr(td('1', 1 as unknown as Align)))],
    ['a header row only', table(head(th('a')))],
    ['a body cell in the header row', table(head(td('a')), tr(td()))],
    ['a header cell in a body row', table(head(th('a')), tr(th()))],
    ['two paragraphs in a cell', table(head({ ...th('a'), content: [p('a'), p('b')] }), tr(td()))],
  ]
  for (const [name, node] of refused) {
    it(`FR-J3: refuses ${name} with a DocumentError, the editor unchanged`, () => {
      const editor = withTables(doc(SMALL))
      expect(() => editor.setJSON(doc(node))).toThrow(DocumentError)
      expect(editor.getJSON()).toEqual(doc(SMALL))
    })
  }

  it('FR-J3: refuses a table above maxRows (header row included) or maxColumns', () => {
    const editor = withTables(doc(p()), { maxRows: 3, maxColumns: 2 })
    expect(editor.setJSON(doc(grid(['a', 'b'], ['1', '2'], ['3', '4'])))).toBe('done')
    expect(() => editor.setJSON(doc(grid(['a', 'b'], ['1', '2'], ['3', '4'], ['5', '6'])))).toThrow(
      /table/,
    )
    expect(() => editor.setJSON(doc(grid(['a', 'b', 'c'], ['1', '2', '3'])))).toThrow(DocumentError)
  })

  it('FR-J3: the default bounds are 100 rows and 20 columns', () => {
    const editor = withTables(doc(p()))
    const row = (n: number) => Array.from({ length: n }, () => 'x')
    expect(editor.setJSON(doc(grid(...Array.from({ length: 100 }, () => row(20)))))).toBe('done')
    expect(() => editor.setJSON(doc(grid(...Array.from({ length: 101 }, () => row(2)))))).toThrow(
      DocumentError,
    )
    expect(() => editor.setJSON(doc(grid(row(21), row(21))))).toThrow(DocumentError)
  })
})

describe('rendering', () => {
  it('M6-T26-4: a wrapper div, rows directly in the table, th with scope and data-align, no style', () => {
    const content = doc(table(head(th('a', 'center'), th('b')), tr(td('1', 'right'), td('2'))))
    const { dom } = withTables(content).view
    const wrapper = dom.firstElementChild as HTMLElement
    expect(wrapper.outerHTML).toBe(
      '<div class="belisama-table"><table><tr><th scope="col" data-align="center"><p>a</p></th>' +
        '<th scope="col"><p>b</p></th></tr><tr><td data-align="right"><p>1</p></td>' +
        '<td><p>2</p></td></tr></table></div>',
    )
    expect(dom.querySelector('[style]')).toBe(null)
  })

  it('FR-H1: ./html writes the same markup, which parseHTML reads back', () => {
    const content = doc(table(head(th('a', 'center'), th('b')), tr(td('1', 'right'), td('2'))))
    const html = renderHTML(content, { extensions: tables().definitions })
    expect(html).toBe(
      '<div class="belisama-table"><table><tr><th scope="col" data-align="center"><p>a</p></th>' +
        '<th scope="col"><p>b</p></th></tr><tr><td data-align="right"><p>1</p></td>' +
        '<td><p>2</p></td></tr></table></div>',
    )
    expect(parseHTML(withTables(), html)).toEqual(content)
  })
})

describe('HTML import and paste', () => {
  const parse = (html: string, options: TablesOptions = {}) =>
    parseHTML(withTables(undefined, options), html)

  it('FR-P1: the first row becomes the header row; thead, tbody and tfoot pass through', () => {
    expect(
      parse(
        '<table><thead><tr><th>Name</th><td>Role</td></tr></thead><tbody><tr><td>Ada</td>' +
          '<th>Math</th></tr></tbody><tfoot><tr><td>End</td><td></td></tr></tfoot></table>',
      ),
    ).toEqual(doc(grid(['Name', 'Role'], ['Ada', 'Math'], ['End', ''])))
    expect(
      parse('<table><tr><td>a</td><td>b</td></tr><tr><td>1</td><td>2</td></tr></table>'),
    ).toEqual(doc(grid(['a', 'b'], ['1', '2'])))
  })

  it('FR-P1: a colspan or rowspan of n becomes n cells, the text in the first', () => {
    expect(
      parse(
        '<table><tr><td colspan="3">Wide</td></tr><tr><td rowspan="2">Tall</td><td>b</td>' +
          '<td>c</td></tr><tr><td>e</td><td>f</td></tr></table>',
      ),
    ).toEqual(doc(grid(['Wide', '', ''], ['Tall', 'b', 'c'], ['', 'e', 'f'])))
  })

  it('FR-P1: rows are padded to the widest row; a table of one row gets an empty body row', () => {
    expect(
      parse('<table><tr><td>a</td></tr><tr><td>1</td><td>2</td><td>3</td></tr></table>'),
    ).toEqual(doc(grid(['a', '', ''], ['1', '2', '3'])))
    expect(parse('<table><tr><th>a</th><th>b</th></tr></table>')).toEqual(
      doc(grid(['a', 'b'], ['', ''])),
    )
  })

  it('FR-P1: several blocks in a cell are joined with hard breaks; nested tables and lists keep their text', () => {
    expect(
      parse(
        '<table><tr><td><p>one</p><p>two <b>bold</b></p></td><td><ul><li>x</li><li>y</li></ul></td></tr>' +
          '<tr><td><table><tr><td>in</td><td>ner</td></tr></table></td><td><h2>Title</h2></td></tr></table>',
      ),
    ).toEqual(
      doc(
        table(
          head(th(p('one', br, 'two ', text('bold', strong))), th(p('x', br, 'y'))),
          tr(td(p('in', br, 'ner')), td('Title')),
        ),
      ),
    )
  })

  it('FR-P1: alignment from data-align, a text-align declaration or align, validated', () => {
    expect(
      parse(
        '<table><tr><th data-align="center">a</th><th style="color: red; text-align: RIGHT">b</th>' +
          '<th align="left">c</th><th data-align="justify">d</th><th style="text-align: start">e</th>' +
          '</tr><tr><td>1</td><td>2</td><td>3</td><td>4</td><td>5</td></tr></table>',
      ),
    ).toEqual(
      doc(
        table(
          head(th('a', 'center'), th('b', 'right'), th('c', 'left'), th('d'), th('e')),
          tr(td('1'), td('2'), td('3'), td('4'), td('5')),
        ),
      ),
    )
  })

  it('FR-P1: hostile cells: handlers, scripts, javascript: links and junk spans', () => {
    const json = parse(
      '<table onclick="alert(1)"><tr><td onmouseover="alert(2)" colspan="0">a<script>alert(3)</script></td>' +
        '<td colspan="x"><a href="javascript:alert(4)">link</a></td><td colspan="-2">c</td></tr>' +
        '<tr><td style="background:url(https://tracker.invalid/x)"><img src="https://tracker.invalid/i" alt="pic">' +
        '<a href="https://example.org/" onclick="x()">ok</a></td></tr></table>',
    )
    expect(json).toEqual(
      doc(
        table(
          head(th('a'), th('link'), th('c')),
          tr(td(p(text('ok', link('https://example.org/')))), td(), td()),
        ),
      ),
    )
    expect(JSON.stringify(json)).not.toMatch(/alert|javascript|tracker|onclick/)
  })

  it('FR-P1: a table above the bounds keeps its text, one line per cell', () => {
    expect(
      parse(
        '<table><tr><td>a</td><td>b</td><td>c</td></tr><tr><td>1</td><td>2</td><td>3</td></tr></table>',
        {
          maxColumns: 2,
        },
      ),
    ).toEqual(doc(p('a', br, 'b', br, 'c', br, '1', br, '2', br, '3')))
    expect(
      parse('<table><tr><td>a</td></tr><tr><td>1</td></tr><tr><td>2</td></tr></table>', {
        maxRows: 2,
      }),
    ).toEqual(doc(p('a', br, '1', br, '2')))
    expect(
      parse('<table><tr><td colspan="1000">wide</td></tr><tr><td>x</td></tr></table>'),
    ).toEqual(doc(p('wide', br, 'x')))
  })

  it('FR-P1: a pasted table becomes a valid table in place of an empty paragraph', () => {
    const editor = withTables(doc(p('Intro'), p()))
    const { view } = editor
    view.dispatch(view.state.tr.setSelection(Selection.atEnd(view.state.doc)))
    view.pasteHTML(
      '<table><tbody><tr><td>Name</td><td>Role</td><td>Team</td></tr>' +
        '<tr><td colspan="2"><p>Ada</p></td><td><p>Math</p></td></tr></tbody></table>',
    )
    expect(editor.getJSON()).toEqual(
      doc(p('Intro'), grid(['Name', 'Role', 'Team'], ['Ada', '', 'Math'])),
    )
  })

  it('FR-P1: blocks pasted into a cell are joined into its paragraph with hard breaks', () => {
    const editor = withTables(doc(SMALL))
    select(editor, 'Ada', 3)
    editor.view.pasteHTML('<p>one</p><ul><li>two</li></ul><h2>three</h2>')
    expect(editor.getJSON()).toEqual(
      doc(
        table(
          head(th('Name'), th('Role')),
          tr(td(p('Adaone', br, 'two', br, 'three')), td('Math')),
        ),
      ),
    )
  })

  it('FR-P1: without the definitions, a pasted table keeps its text (unchanged behaviour)', () => {
    const editor = open(doc(p()))
    expect(parseHTML(editor, '<table><tr><td>a</td><td>b</td></tr></table>')).toEqual(doc(p('ab')))
  })
})

describe('Markdown', () => {
  const MD = '| a | b |\n| :-- | --: |\n| 1 | 2 |'

  it('FR-M1: a GFM table with its alignment; each body cell takes its column alignment', () => {
    const editor = withTables()
    expect(setMarkdown(editor, '| a | b |\n|:--|--:|\n| 1 | 2 |')).toBe('done')
    expect(editor.getJSON()).toEqual(
      doc(table(head(th('a', 'left'), th('b', 'right')), tr(td('1', 'left'), td('2', 'right')))),
    )
    expect(getMarkdown(editor)).toBe(MD)
  })

  it('FR-M1: the round trip of a written table is exact, marks, links, code and centre included', () => {
    const editor = withTables()
    const markdown =
      'Intro\n\n| Name | *Role* | Link |\n| :-: | --- | --: |\n| **Ada** | `x \\| y` | [site](https://example.org/) |\n' +
      '| a \\| b |  | \\* not a list |\n\nOutro'
    expect(setMarkdown(editor, markdown)).toBe('done')
    const json = editor.getJSON()
    expect(json.content?.[1]).toEqual(
      table(
        head(th('Name', 'center'), th(p(text('Role', { type: 'em' })), null), th('Link', 'right')),
        tr(
          td(p(text('Ada', strong)), 'center'),
          td(p(text('x | y', code))),
          td(p(text('site', link('https://example.org/'))), 'right'),
        ),
        tr(td('a | b', 'center'), td(), td('* not a list', 'right')),
      ),
    )
    expect(getMarkdown(editor)).toBe(markdown)
    expect(setMarkdown(editor, getMarkdown(editor))).toBe('done')
    expect(editor.getJSON()).toEqual(json)
  })

  it('FR-M1: backslashes before a pipe, in text and in code, come back as they were', () => {
    const editor = withTables(
      doc(table(head(th('a\\|b'), th(p(text('p\\|q', code)))), tr(td('\\'), td('|')))),
    )
    const json = editor.getJSON()
    const markdown = getMarkdown(editor)
    expect(markdown).toBe('| a\\\\\\|b | `p\\\\|q` |\n| --- | --- |\n| \\\\ | \\| |')
    expect(setMarkdown(editor, markdown)).toBe('done')
    expect(editor.getJSON()).toEqual(json)
  })

  it('FR-M1: a table in a list item and in a quote keeps its indentation', () => {
    const editor = withTables()
    const markdown = '* item\n\n  | a |\n  | --- |\n  | 1 |\n\n> | h |\n> | --- |\n> | x |'
    expect(setMarkdown(editor, markdown)).toBe('done')
    expect(editor.getJSON()).toEqual(
      doc(ul(li(p('item'), grid(['a'], ['1']))), quote(grid(['h'], ['x']))),
    )
    expect(getMarkdown(editor)).toBe(markdown)
  })

  it('FR-M1: a header-only GFM table gets one empty body row (a recorded normalisation)', () => {
    const editor = withTables()
    expect(setMarkdown(editor, '| a | b |\n| --- | :-: |')).toBe('done')
    expect(editor.getJSON()).toEqual(
      doc(table(head(th('a'), th('b', 'center')), tr(td(), td('', 'center')))),
    )
    expect(getMarkdown(editor)).toBe('| a | b |\n| --- | :-: |\n|  |  |')
    expect(setMarkdown(editor, getMarkdown(editor))).toBe('done')
    expect(getMarkdown(editor)).toBe('| a | b |\n| --- | :-: |\n|  |  |')
  })

  it('FR-M1: documented losses: hard breaks become spaces, cell spaces and extra cells go', () => {
    const editor = withTables(doc(table(head(th(p('one', br, 'two'))), tr(td(p('  x  '))))))
    expect(getMarkdown(editor)).toBe('| one two |\n| --- |\n| x |')
    expect(setMarkdown(editor, '| a |\n| - |\n| 1 | 2 | 3 |\n| \\| |')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(grid(['a'], ['1'], ['|'])))
  })

  it('FR-M1: the export uses the header cell alignment for the whole column', () => {
    const editor = withTables(doc(table(head(th('a')), tr(td('1', 'right')))))
    expect(getMarkdown(editor)).toBe('| a |\n| --- |\n| 1 |')
  })

  it('FR-M2: a table above the bounds keeps its text', () => {
    const editor = withTables(undefined, { maxColumns: 2 })
    expect(setMarkdown(editor, '| a | b | c |\n| - | - | - |\n| 1 | 2 | 3 |\n\nAfter')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(p('a b c 1 2 3'), p('After')))
  })

  describe('a link after a cell or a line of a cell that ends with `!` (belisama-d2c)', () => {
    const LINK = 'https://e.example'
    const linked = (label: string): NodeJSON => p(text(label, link(LINK)))
    const bangs = table(
      head(th('a!'), th(linked('l'))),
      tr(td(p('b!', br, text('m', link(LINK)))), td('c!')),
    )
    const written =
      '| a! | [l](https://e.example) |\n| --- | --- |\n| b! [m](https://e.example) | c! |'
    /** The labels of the links of `json`, and whether it holds an image. */
    const links = (json: NodeJSON): string[] =>
      json.type === 'image'
        ? ['an image']
        : json.marks?.some((mark) => mark.type === 'link')
          ? [json.text ?? '']
          : (json.content ?? []).flatMap(links)
    for (const [place, content, before] of [
      ['at the start', doc(bangs), ''],
      ['after a paragraph', doc(p('Intro'), bangs), 'Intro\n\n'],
      ['in a list item', doc(ul(li(p('item'), bangs))), '* item\n\n'],
    ] as const) {
      it(`FR-M1: ${place}, is written as a link and read back as one, never an image`, () => {
        const editor = withTables(content)
        const markdown = getMarkdown(editor)
        const indent = place === 'in a list item' ? '  ' : ''
        expect(markdown).toBe(before + written.replace(/^/gm, indent))
        expect(markdown).not.toContain('![')
        expect(setMarkdown(editor, markdown)).toBe('done')
        expect(links(editor.getJSON())).toEqual(['l', 'm'])
        expect(getMarkdown(editor)).toBe(markdown)
      })
    }

    it('FR-P1: hostile: a pasted table with a bang before a link keeps it a link in Markdown', () => {
      const editor = withTables(doc(p('Start'), p()))
      const { view } = editor
      view.dispatch(view.state.tr.setSelection(Selection.atEnd(view.state.doc)))
      view.pasteHTML(HOSTILE_PASTE['a bang before a link in a table'] ?? '')
      const markdown = getMarkdown(editor)
      expect(markdown).not.toContain('![')
      expect(setMarkdown(editor, markdown)).toBe('done')
      expect(links(editor.getJSON())).toEqual(['l', 'm'])
      expect(editor.view.dom.querySelectorAll('img')).toHaveLength(0)
    })
  })

  it('FR-M2: raw HTML in a cell stays text, written escaped', () => {
    const editor = withTables()
    expect(setMarkdown(editor, '| <b>a</b> |\n| --- |\n| <script>x</script> |')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(grid(['<b>a</b>'], ['<script>x</script>'])))
    expect(getMarkdown(editor)).toBe(
      '| \\<b\\>a\\</b\\> |\n| --- |\n| \\<script\\>x\\</script\\> |',
    )
  })
})

describe('insertTable and the slash entry', () => {
  it('FR-X1: insertTable puts an empty table of 3 × 3, header row included, the caret in its first cell', () => {
    const editor = withTables(doc(p('Intro'), p()))
    const { view } = editor
    view.dispatch(view.state.tr.setSelection(Selection.atEnd(view.state.doc)))
    expect(editor.run('insertTable')).toBe('done')
    expect(editor.getJSON()).toEqual(
      doc(p('Intro'), grid(['', '', ''], ['', '', ''], ['', '', ''])),
    )
    const { $head } = view.state.selection
    expect([
      $head.parent.type.name,
      $head.node(-1).type.name,
      $head.index(1),
      $head.index(2),
    ]).toEqual(['paragraph', 'table_header', 0, 0])
  })

  it('FR-X1: insertTable(rows, columns) within the bounds; refused outside them', () => {
    const editor = withTables(doc(p('Intro')), { maxRows: 4, maxColumns: 3 })
    expect(editor.run('insertTable', 2, 1)).toBe('done')
    expect(editor.getJSON().content?.find((node) => node.type === 'table')).toEqual(
      grid([''], ['']),
    )
    for (const [rows, columns] of [
      [1, 2],
      [5, 2],
      [2, 0],
      [2, 4],
      [2.5, 2],
      ['2', 2],
    ]) {
      expect(editor.can('insertTable', rows, columns), `${rows} × ${columns}`).toBe(false)
    }
  })

  it('FR-L1: the slash entry "Table" is listed where a block may go, not in a cell', () => {
    const editor = withTables(doc(p(), SMALL))
    type(editor, '/')
    expect(editor.menu.state().items.map((item) => item.label)).toContain('Table')
    editor.menu.close()
    select(editor, 'Ada', 3)
    type(editor, ' /')
    expect(editor.menu.state().items.map((item) => item.label)).not.toContain('Table')
  })

  it('FR-L1: choosing "Table" inserts a table in place of the empty paragraph', () => {
    const editor = withTables(doc(p('Intro'), p()), { strings: { slashTable: 'Tableau' } })
    const { view } = editor
    view.dispatch(view.state.tr.setSelection(Selection.atEnd(view.state.doc)))
    type(editor, '/tableau')
    const items = editor.menu.state().items
    expect(items.map((item) => item.label)).toEqual(['Tableau'])
    expect(editor.menu.select('table')).toBe('done')
    expect(editor.getJSON()).toEqual(
      doc(p('Intro'), grid(['', '', ''], ['', '', ''], ['', '', ''])),
    )
  })
})
