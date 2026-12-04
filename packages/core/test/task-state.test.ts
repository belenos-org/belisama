// SPDX-License-Identifier: CECILL-C
// Task state in core's main entry (M6-T21; ADR 0010, section 2 point 6 and section 4): the
// `checked` attribute of the built-in list item, its canonical JSON, its rendering and parsing,
// and how splitting, sinking and lifting treat it.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { afterEach, describe, expect, it } from 'vitest'
import { renderHTML } from '../src/html.ts'
import { DocumentError, defineNode, type NodeJSON, parseHTML } from '../src/index.ts'
import { getMarkdown } from '../src/markdown.ts'
import { FIXTURES } from './support/documents.ts'
import { closeAll, doc, li, open, p, press, select, ul } from './support/editing.ts'

afterEach(closeAll)

const task = (checked: boolean | null, ...content: NodeJSON[]): NodeJSON => ({
  ...li(...content),
  attrs: { checked },
})
const items = (json: NodeJSON): unknown[] => {
  const found: unknown[] = []
  const walk = (node: NodeJSON) => {
    if (node.type === 'list_item') found.push(node.attrs?.checked ?? null)
    node.content?.forEach(walk)
  }
  walk(json)
  return found
}

describe('task state', () => {
  it('FR-J1: saves the state of a task item and omits the state of a plain one', () => {
    const tasks = doc(ul(task(true, p('Done')), task(false, p('To do')), li(p('Plain'))))
    const editor = open(tasks)
    expect(editor.getJSON()).toEqual(tasks)
    editor.setJSON(doc(ul(task(null, p('Plain')))))
    expect(JSON.stringify(editor.getJSON())).toBe(JSON.stringify(doc(ul(li(p('Plain'))))))
  })

  it('FR-J1: a document without tasks gives the same canonical JSON as before', () => {
    // Captured at 7ca3b91, before list items had a state.
    const before: Record<string, string> = {
      bullet_list:
        '{"type":"doc","content":[{"type":"bullet_list","content":[{"type":"list_item","content":[{"type":"paragraph","content":[{"type":"text","text":"First"}]}]},{"type":"list_item","content":[{"type":"paragraph","content":[{"type":"text","text":"Second"}]},{"type":"bullet_list","content":[{"type":"list_item","content":[{"type":"paragraph","content":[{"type":"text","text":"Nested"}]}]}]}]}]}]}',
      ordered_list:
        '{"type":"doc","content":[{"type":"ordered_list","attrs":{"order":1},"content":[{"type":"list_item","content":[{"type":"paragraph","content":[{"type":"text","text":"One"}]}]}]},{"type":"ordered_list","attrs":{"order":5},"content":[{"type":"list_item","content":[{"type":"paragraph","content":[{"type":"text","text":"Five"}]}]}]}]}',
    }
    for (const [name, json] of Object.entries(before)) {
      expect(JSON.stringify(open(FIXTURES[name]).getJSON()), name).toBe(json)
    }
  })

  it('FR-J3: refuses a state that is neither null nor a boolean', () => {
    const editor = open(doc(p('Kept')))
    for (const checked of ['true', 1, 0, {}]) {
      expect(() => editor.setJSON(doc(ul(task(checked as never, p('x')))))).toThrow(DocumentError)
    }
    expect(editor.getJSON()).toEqual(doc(p('Kept')))
  })

  it('renders a task item with a disabled native checkbox and a plain item as before', () => {
    const editor = open(doc(ul(task(true, p('Done')), task(false, p('To do')), li(p('Plain')))))
    const toDOM = editor.view.state.schema.nodes.list_item?.spec.toDOM
    const { schema } = editor.view.state
    const item = (checked: boolean | null, text = '') =>
      schema.node(
        'list_item',
        { checked },
        schema.node('paragraph', null, text ? schema.text(text) : undefined),
      )
    expect(toDOM?.(item(null))).toEqual(['li', 0])
    // Named by its first paragraph, for ./html output and editors without ./tasks (WCAG 4.1.2).
    expect(toDOM?.(item(true, 'Milk'))).toEqual([
      'li',
      { 'data-checked': 'true' },
      [
        'span',
        { contenteditable: 'false', class: 'belisama-task' },
        ['input', { type: 'checkbox', disabled: '', checked: '', 'aria-label': 'Milk' }],
      ],
      ['div', 0],
    ])
    expect(toDOM?.(item(false))).toEqual([
      'li',
      { 'data-checked': 'false' },
      [
        'span',
        { contenteditable: 'false', class: 'belisama-task' },
        ['input', { type: 'checkbox', disabled: '' }],
      ],
      ['div', 0],
    ])
    const [done, todo, plain] = editor.view.dom.querySelectorAll('li')
    expect(done?.outerHTML).toBe(
      '<li data-checked="true"><span contenteditable="false" class="belisama-task">' +
        '<input type="checkbox" disabled="" checked="" aria-label="Done"></span><div><p>Done</p></div></li>',
    )
    expect(todo?.querySelector('input')?.hasAttribute('checked')).toBe(false)
    expect(plain?.outerHTML).toBe('<li><p>Plain</p></li>')
  })

  it('FR-H1: the HTML entry writes the disabled checkbox of a task item', () => {
    const html = renderHTML(doc(ul(task(true, p('Done')), li(p('Plain')))))
    expect(html).toBe(
      '<ul><li data-checked="true"><span contenteditable="false" class="belisama-task">' +
        '<input type="checkbox" disabled="" checked="" aria-label="Done"></span><div><p>Done</p></div></li>' +
        '<li><p>Plain</p></li></ul>',
    )
  })

  it('FR-P1: parses the state from data-checked or a leading checkbox, never the checkbox itself', () => {
    const editor = open(doc(p()))
    const own = renderHTML(doc(ul(task(true, p('Done')), task(false, p('To do')), li(p('Plain')))))
    expect(parseHTML(editor, own)).toEqual(
      doc(ul(task(true, p('Done')), task(false, p('To do')), li(p('Plain')))),
    )
    const github =
      '<ul class="contains-task-list"><li class="task-list-item">' +
      '<input type="checkbox" disabled checked> done</li>' +
      '<li class="task-list-item"><input type="checkbox" disabled> to do</li>' +
      '<li><b>bold</b> <input type="checkbox" checked> not a task</li></ul>'
    const parsed = parseHTML(editor, github)
    expect(items(parsed)).toEqual([true, false, null])
    expect(JSON.stringify(parsed)).not.toContain('input')
  })

  it('FR-P1: a pasted GitHub task list keeps its state', () => {
    const editor = open(doc(p()))
    editor.view.pasteHTML(
      '<ul class="contains-task-list"><li class="task-list-item">' +
        '<input type="checkbox" disabled checked> done</li></ul>',
    )
    expect(items(editor.getJSON())).toEqual([true])
    expect(editor.view.state.doc.textContent).toBe('done')
  })

  it('Enter splits a task into an unchecked task and a plain item into a plain item', () => {
    for (const [checked, expected] of [
      [true, false],
      [false, false],
      [null, null],
    ] as const) {
      const editor = open(doc(ul(task(checked, p('Item')))))
      select(editor, 'Item', 4)
      expect(press(editor, { key: 'Enter' })).toBe(true)
      expect(items(editor.getJSON()), String(checked)).toEqual([checked, expected])
    }
  })

  it('sinking and lifting keep the state', () => {
    const editor = open(doc(ul(task(false, p('One')), task(true, p('Two')))))
    select(editor, 'Two', 1)
    expect(editor.run('sinkListItem')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(ul(task(false, p('One'), ul(task(true, p('Two')))))))
    expect(editor.run('liftListItem')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(ul(task(false, p('One')), task(true, p('Two')))))
  })

  it('FR-M2: Markdown export keeps the text of a task item, and fenced JSON omits a null state', () => {
    const frame = defineNode({
      name: 'test_frame',
      spec: { group: 'block', content: 'block+', toDOM: () => ['section', 0] },
      markdown: 'fenced',
    })
    const editor = open(
      doc(ul(task(true, p('Done'))), { type: 'test_frame', content: [ul(li(p('In')))] }),
      {
        extensions: [frame],
      },
    )
    const markdown = getMarkdown(editor)
    expect(markdown).toContain('Done')
    expect(markdown).not.toContain('checked')
  })
})
