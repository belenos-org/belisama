// SPDX-License-Identifier: CECILL-C
// The tasks entry, @belisama/core/tasks (M6-T25; ADR 0010, section 4): the checkbox node view of
// task items, `toggleTask`, `setTask` and `unsetTask`, the keys `Mod-Enter` and `Mod-Shift-9`, the
// input rules `[ ] ` and `[x] `, and read-only mode with and without the host's hook.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { TextSelection } from 'prosemirror-state'
import { afterEach, describe, expect, it } from 'vitest'
import {
  ConfigurationError,
  defineNode,
  type Editor,
  type EditorOptions,
  type NodeJSON,
} from '../src/index.ts'
import { defaultTaskStrings, type TasksOptions, tasksFeature } from '../src/tasks.ts'
import { testWindow } from './support/dom.ts'
import { br, closeAll, doc, li, open, p, press, select, type, ul } from './support/editing.ts'
import { compose, settle } from './support/suggestions.ts'

afterEach(closeAll)

const task = (checked: boolean | null, ...content: NodeJSON[]): NodeJSON => ({
  ...li(...content),
  attrs: { checked },
})

/** An editor with `tasksFeature(options)`, recording its announcements. */
function withTasks(
  content: NodeJSON,
  options: TasksOptions = {},
  more: Partial<EditorOptions> = {},
): Editor & { said: string[] } {
  const said: string[] = []
  const editor = open(content, {
    features: [tasksFeature(options)],
    onAnnounce: (text) => said.push(text),
    ...more,
  })
  return Object.assign(editor, { said })
}

const boxes = (editor: Editor) => [
  ...editor.view.dom.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
]
const box = (editor: Editor, index: number) => {
  const found = boxes(editor)[index]
  if (!found) throw new Error(`no checkbox ${index}`)
  return found
}
const state = (editor: Editor) =>
  boxes(editor).map((input) => ({
    checked: input.checked,
    disabled: input.disabled,
    tabIndex: input.tabIndex,
    label: input.getAttribute('aria-label'),
  }))
/** A click on the checkbox at `index`, as a pointer or a screen reader's activation gives it. */
const click = (editor: Editor, index: number) => box(editor, index).click()

/** A code textblock, as a host or `@belisama/blocks` defines one. */
const testCode = defineNode({
  name: 'test_code',
  spec: {
    group: 'block',
    content: 'text*',
    marks: '',
    code: true,
    parseDOM: [{ tag: 'pre', preserveWhitespace: 'full' }],
    toDOM: () => ['pre', ['code', 0]],
  },
  markdown: 'fenced',
})
/** An isolating container that holds one paragraph, as a table cell does. */
const testCell = defineNode({
  name: 'test_cell',
  spec: {
    group: 'block',
    content: 'paragraph',
    isolating: true,
    parseDOM: [{ tag: 'div.test-cell' }],
    toDOM: () => ['div', { class: 'test-cell' }, 0],
  },
  markdown: 'fenced',
})

describe('M6-T25: tasksFeature', () => {
  it('M6-T25-1: registers toggleTask, setTask and unsetTask; refuses invalid options', () => {
    const editor = withTasks(doc(p('x')))
    for (const name of ['toggleTask', 'setTask', 'unsetTask']) {
      expect(() => editor.can(name)).not.toThrow()
    }
    expect(tasksFeature().name).toBe('tasks')
    const bad = [
      { strings: { taskDone: 1 } },
      { strings: { taskCheckbox: 'Done' } },
      { onReadOnlyToggle: 'no' },
      'options',
    ]
    for (const options of bad) {
      expect(() => tasksFeature(options as never), JSON.stringify(options)).toThrow(
        ConfigurationError,
      )
    }
    expect(defaultTaskStrings.taskCheckbox('Milk')).toBe('Done: Milk')
    expect([defaultTaskStrings.taskDone, defaultTaskStrings.taskNotDone]).toEqual([
      'Task done',
      'Task not done',
    ])
  })
})

describe('M6-T25: the checkbox node view', () => {
  it('M6-T25-2: a task gets an enabled native checkbox, out of the tab order and named', () => {
    const editor = withTasks(doc(ul(task(true, p('Milk')), task(false, p('Eggs')), li(p('Plain')))))
    expect(state(editor)).toEqual([
      { checked: true, disabled: false, tabIndex: -1, label: 'Done: Milk' },
      { checked: false, disabled: false, tabIndex: -1, label: 'Done: Eggs' },
    ])
    const [done, , plain] = editor.view.dom.querySelectorAll('li')
    expect(done?.getAttribute('data-checked')).toBe('true')
    const wrapper = done?.firstElementChild
    expect([
      wrapper?.tagName,
      wrapper?.className,
      wrapper?.getAttribute('contenteditable'),
    ]).toEqual(['SPAN', 'belisama-task', 'false'])
    expect(done?.lastElementChild?.outerHTML).toBe('<div><p>Milk</p></div>')
    // A plain item renders exactly as its toDOM does.
    expect(plain?.outerHTML).toBe('<li><p>Plain</p></li>')
  })

  it('M6-T25-2: the label follows the text; a change of task-ness redraws the item', () => {
    const editor = withTasks(doc(ul(task(false, p('Milk')), li(p('Plain')))))
    select(editor, 'Milk', 4)
    type(editor, 's')
    expect(box(editor, 0).getAttribute('aria-label')).toBe('Done: Milks')
    select(editor, 'Plain', 0)
    expect(editor.run('setTask')).toBe('done')
    expect(state(editor).map((one) => one.label)).toEqual(['Done: Milks', 'Done: Plain'])
    expect(editor.run('unsetTask')).toBe('done')
    expect(editor.view.dom.querySelectorAll('li')[1]?.outerHTML).toBe('<li><p>Plain</p></li>')
    select(editor, 'Milks', 0)
    expect(editor.run('toggleTask')).toBe('done')
    expect(box(editor, 0).checked).toBe(true)
  })

  it('M6-T25-2: strings are merged over the defaults', () => {
    const editor = withTasks(doc(ul(task(false, p('Lait')))), {
      strings: { taskCheckbox: (text) => `Fait : ${text}`, taskDone: 'Tâche faite' },
    })
    expect(box(editor, 0).getAttribute('aria-label')).toBe('Fait : Lait')
    select(editor, 'Lait', 0)
    editor.run('toggleTask')
    editor.run('toggleTask')
    expect(editor.said).toEqual(['Tâche faite', 'Task not done'])
  })

  it('M6-T25-3: a click toggles in one undo step, announced; mousedown keeps the selection', () => {
    const content = doc(ul(task(false, p('Milk')), task(false, p('Eggs'))))
    const editor = withTasks(content)
    select(editor, 'Milk', 2)
    const selection = editor.view.state.selection
    const down = new testWindow.MouseEvent('mousedown', { bubbles: true, cancelable: true })
    box(editor, 1).dispatchEvent(down as unknown as Event)
    expect(down.defaultPrevented).toBe(true)
    click(editor, 1)
    expect(editor.getJSON()).toEqual(doc(ul(task(false, p('Milk')), task(true, p('Eggs')))))
    expect(state(editor).map((one) => one.checked)).toEqual([false, true])
    expect(editor.view.state.selection.eq(selection)).toBe(true)
    expect(editor.said).toEqual(['Task done'])
    click(editor, 1)
    expect(editor.getJSON()).toEqual(content)
    expect(editor.said).toEqual(['Task done', 'Task not done'])
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(ul(task(false, p('Milk')), task(true, p('Eggs')))))
  })

  it('M6-T25-3: a click on the wrapper, the hit area around the box, toggles too', () => {
    const editor = withTasks(doc(ul(task(false, p('Milk')))))
    ;(box(editor, 0).parentElement as HTMLElement).click()
    expect(editor.getJSON()).toEqual(doc(ul(task(true, p('Milk')))))
  })
})

describe('M6-T25: toggleTask, setTask, unsetTask', () => {
  it('M6-T25-4: toggleTask toggles the innermost list item holding the caret, if it is a task', () => {
    const nested = doc(ul(task(false, p('Outer'), ul(task(false, p('Inner')))), li(p('Plain'))))
    const editor = withTasks(nested)
    select(editor, 'Inner', 1)
    expect(editor.run('toggleTask')).toBe('done')
    expect(editor.getJSON()).toEqual(
      doc(ul(task(false, p('Outer'), ul(task(true, p('Inner')))), li(p('Plain')))),
    )
    select(editor, 'Plain', 1)
    expect(editor.can('toggleTask')).toBe(false)
    expect(editor.run('toggleTask')).toBe('refused')
    editor.setJSON(doc(p('Text')))
    select(editor, 'Text', 1)
    expect(editor.run('toggleTask')).toBe('refused')
  })

  it('M6-T25-4: toggleTask is one undo step, closed on both sides, and announced politely', () => {
    const editor = withTasks(doc(ul(task(false, p('Milk')))))
    select(editor, 'Milk', 4)
    type(editor, 'a')
    expect(editor.run('toggleTask')).toBe('done')
    type(editor, 'b')
    expect(editor.getJSON()).toEqual(doc(ul(task(true, p('Milkab')))))
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(ul(task(true, p('Milka')))))
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(ul(task(false, p('Milka')))))
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(ul(task(false, p('Milk')))))
    expect(editor.said).toEqual(['Task done'])
  })

  it('M6-T25-5: setTask makes the current list item a task, or a paragraph a one-item task list', () => {
    const editor = withTasks(doc(ul(li(p('Plain')), task(true, p('Done'))), p('Para')))
    select(editor, 'Plain', 1)
    expect(editor.run('setTask')).toBe('done')
    select(editor, 'Done', 1)
    expect(editor.can('setTask')).toBe(false)
    select(editor, 'Para', 2)
    expect(editor.run('setTask')).toBe('done')
    expect(editor.getJSON()).toEqual(
      doc(ul(task(false, p('Plain')), task(true, p('Done'))), ul(task(false, p('Para')))),
    )
    expect(editor.view.state.selection.$from.parent.textContent).toBe('Para')
  })

  it('M6-T25-5: unsetTask makes a task a plain item; refused for a plain item', () => {
    const editor = withTasks(doc(ul(task(true, p('Done')), li(p('Plain')))))
    select(editor, 'Done', 1)
    expect(editor.run('unsetTask')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(ul(li(p('Done')), li(p('Plain')))))
    select(editor, 'Plain', 1)
    expect(editor.run('unsetTask')).toBe('refused')
  })

  it('M6-T25-5: none applies in code or under an isolating node inside the item', () => {
    const editor = withTasks(
      doc(
        ul(task(false, p('Milk'), { type: 'test_code', content: [{ type: 'text', text: 'c' }] })),
      ),
      {},
      { extensions: [testCode] },
    )
    select(editor, 'c', 1)
    for (const name of ['toggleTask', 'setTask', 'unsetTask']) {
      expect(editor.can(name), name).toBe(false)
    }
  })
})

describe('M6-T25: keys', () => {
  it('M6-T25-6: Mod-Enter toggles a task; elsewhere it stays a hard break', () => {
    const editor = withTasks(doc(ul(task(false, p('Milk')), li(p('Plain')))))
    select(editor, 'Milk', 2)
    expect(press(editor, { key: 'Enter', mod: true })).toBe(true)
    expect(editor.getJSON()).toEqual(doc(ul(task(true, p('Milk')), li(p('Plain')))))
    expect(editor.said).toEqual(['Task done'])
    select(editor, 'Plain', 2)
    press(editor, { key: 'Enter', mod: true })
    expect(editor.getJSON()).toEqual(doc(ul(task(true, p('Milk')), li(p('Pl', br, 'ain')))))
    // Shift-Enter is untouched: a hard break in a task too.
    select(editor, 'Milk', 2)
    press(editor, { key: 'Enter', shift: true })
    expect(editor.getJSON()).toEqual(doc(ul(task(true, p('Mi', br, 'lk')), li(p('Pl', br, 'ain')))))
  })

  it('M6-T25-6: Mod-Enter does not toggle from a code textblock or an isolating node in a task', () => {
    const code = { type: 'test_code', content: [{ type: 'text', text: 'code' }] }
    const cell = { type: 'test_cell', content: [p('cell')] }
    const content = doc(ul(task(false, p('Milk'), code, cell)))
    const editor = withTasks(content, {}, { extensions: [testCode, testCell] })
    select(editor, 'code', 2)
    press(editor, { key: 'Enter', mod: true })
    const items = () => editor.getJSON().content?.[0]?.content?.[0]?.attrs
    expect(items()).toEqual({ checked: false })
    select(editor, 'cell', 2)
    press(editor, { key: 'Enter', mod: true })
    expect(items()).toEqual({ checked: false })
  })

  it('M6-T25-7: Mod-Shift-9 makes and unmakes a task, also from a paragraph', () => {
    const editor = withTasks(doc(ul(li(p('Eggs'))), p('Para')))
    select(editor, 'Eggs', 1)
    press(editor, { key: '9', mod: true, shift: true })
    expect(editor.getJSON()).toEqual(doc(ul(task(false, p('Eggs'))), p('Para')))
    press(editor, { key: '9', mod: true, shift: true })
    expect(editor.getJSON()).toEqual(doc(ul(li(p('Eggs'))), p('Para')))
    select(editor, 'Para', 1)
    press(editor, { key: '9', mod: true, shift: true })
    expect(editor.getJSON()).toEqual(doc(ul(li(p('Eggs'))), ul(task(false, p('Para')))))
  })

  it('M6-T25-7: the host keymap frees or rebinds the keys', () => {
    const editor = withTasks(
      doc(ul(task(false, p('Milk')))),
      {},
      {
        keymap: { 'Mod-Enter': false, 'Mod-Shift-9': 'toggleTask' },
      },
    )
    select(editor, 'Milk', 2)
    expect(press(editor, { key: 'Enter', mod: true })).toBe(false)
    expect(editor.getJSON()).toEqual(doc(ul(task(false, p('Milk')))))
    press(editor, { key: '9', mod: true, shift: true })
    expect(editor.getJSON()).toEqual(doc(ul(task(true, p('Milk')))))
  })
})

describe('M6-T25: input rules', () => {
  it('M6-T25-8: "[ ] " and "[x] " at the start of a list item make a task', () => {
    const editor = withTasks(doc(ul(li(p()), li(p()))))
    editor.view.dispatch(
      editor.view.state.tr.setSelection(TextSelection.create(editor.view.state.doc, 3)),
    )
    type(editor, '[ ] Milk')
    const second = editor.view.state.doc.resolve(editor.view.state.doc.content.size - 3)
    editor.view.dispatch(editor.view.state.tr.setSelection(TextSelection.near(second)))
    type(editor, '[x] Eggs')
    expect(editor.getJSON()).toEqual(doc(ul(task(false, p('Milk')), task(true, p('Eggs')))))
  })

  it('M6-T25-8: "[ ] " or "[] " at the start of a paragraph makes a one-item task list', () => {
    for (const marker of ['[ ] ', '[] ']) {
      const editor = withTasks(doc(p('Intro'), p()))
      editor.view.dispatch(
        editor.view.state.tr.setSelection(TextSelection.atEnd(editor.view.state.doc)),
      )
      type(editor, `${marker}Milk`)
      expect(editor.getJSON(), marker).toEqual(doc(p('Intro'), ul(task(false, p('Milk')))))
    }
  })

  it('M6-T25-8: no rule elsewhere: mid-text, a later paragraph of an item, "[] " or "[x] " out of a list', () => {
    const cases: [NodeJSON, string, NodeJSON][] = [
      [doc(p('a')), 'a [ ] ', doc(p('aa [ ] '))],
      [doc(p()), '[x] ', doc(p('[x] '))],
      [doc(ul(li(p()))), '[] ', doc(ul(li(p('[] '))))],
      [doc(ul(li(p('First'), p()))), '[ ] ', doc(ul(li(p('First'), p('[ ] '))))],
    ]
    for (const [content, typed, expected] of cases) {
      const editor = withTasks(content)
      editor.view.dispatch(
        editor.view.state.tr.setSelection(TextSelection.atEnd(editor.view.state.doc)),
      )
      type(editor, typed)
      expect(editor.getJSON(), typed).toEqual(expected)
    }
  })

  it('M6-T25-8: Backspace right after the rule gives the typed text back', () => {
    const editor = withTasks(doc(ul(li(p()))))
    editor.view.dispatch(
      editor.view.state.tr.setSelection(TextSelection.atEnd(editor.view.state.doc)),
    )
    type(editor, '[ ] ')
    press(editor, { key: 'Backspace' })
    expect(editor.getJSON()).toEqual(doc(ul(li(p('[ ] ')))))
  })
})

describe('M6-T25: composition', () => {
  it('M6-T25-9: no input rule fires during a composition', () => {
    const editor = withTasks(doc(ul(li(p())), p()))
    editor.view.dispatch(
      editor.view.state.tr.setSelection(TextSelection.create(editor.view.state.doc, 3)),
    )
    compose(editor, 'compositionstart')
    type(editor, '[ ] ')
    expect(editor.getJSON()).toEqual(doc(ul(li(p('[ ] '))), p()))
    compose(editor, 'compositionend')
  })

  it('M6-T25-9: a toggle asked for by run or by a click during a composition waits for its end', async () => {
    const settled: string[] = []
    const editor = withTasks(
      doc(ul(task(false, p('Milk')), task(false, p('Eggs')))),
      {},
      {
        onSettled: ({ name, outcome }) => settled.push(`${name}:${outcome}`),
      },
    )
    select(editor, 'Milk', 2)
    compose(editor, 'compositionstart')
    expect(editor.run('toggleTask')).toBe('queued')
    click(editor, 1)
    expect(editor.getJSON()).toEqual(doc(ul(task(false, p('Milk')), task(false, p('Eggs')))))
    // The native box shows the document's state until the toggle is applied.
    expect(state(editor).map((one) => one.checked)).toEqual([false, false])
    expect(editor.said).toEqual([])
    compose(editor, 'compositionend')
    await settle()
    expect(editor.getJSON()).toEqual(doc(ul(task(true, p('Milk')), task(true, p('Eggs')))))
    expect(state(editor).map((one) => one.checked)).toEqual([true, true])
    expect(settled).toEqual(['toggleTask:done', 'toggleTask:done'])
    expect(editor.said).toEqual(['Task done', 'Task done'])
  })

  it('M6-T25-9: Mod-Enter and Mod-Shift-9 during a composition are left to the input method', () => {
    const content = doc(ul(task(false, p('Milk'))))
    const editor = withTasks(content)
    select(editor, 'Milk', 2)
    compose(editor, 'compositionstart')
    expect(press(editor, { key: 'Enter', mod: true, isComposing: true })).toBe(false)
    expect(press(editor, { key: '9', mod: true, shift: true, isComposing: true })).toBe(false)
    expect(editor.getJSON()).toEqual(content)
    compose(editor, 'compositionend')
  })
})

describe('M6-T25: read-only', () => {
  it('M6-T25-10: without the hook, the checkbox is disabled and a toggle changes nothing', () => {
    const content = doc(ul(task(false, p('Milk')), task(true, p('Eggs'))))
    const editor = withTasks(content)
    expect(editor.setEditable(false)).toBe('done')
    expect(state(editor).map((one) => [one.checked, one.disabled])).toEqual([
      [false, true],
      [true, true],
    ])
    box(editor, 0).dispatchEvent(new testWindow.MouseEvent('click') as unknown as Event)
    expect(editor.getJSON()).toEqual(content)
    expect(state(editor).map((one) => one.checked)).toEqual([false, true])
    editor.setEditable(true)
    expect(state(editor).map((one) => [one.disabled, one.tabIndex])).toEqual([
      [false, -1],
      [false, -1],
    ])
  })

  it('M6-T25-10: created read-only, the checkbox is disabled from the start', () => {
    const editor = withTasks(doc(ul(task(false, p('Milk')))), {}, { editable: false })
    expect(state(editor).map((one) => one.disabled)).toEqual([true])
  })

  it('M6-T25-11: with onReadOnlyToggle, the checkbox is a tab stop and the host is told', () => {
    const calls: [number, boolean][] = []
    const content = doc(ul(task(false, p('Milk')), li(p('Plain')), task(true, p('Eggs'))))
    const editor = withTasks(content, { onReadOnlyToggle: (...call) => calls.push(call) })
    // While editable, the hook is not called: a click toggles as usual.
    click(editor, 0)
    expect(calls).toEqual([])
    editor.run('undo')
    editor.setEditable(false)
    expect(state(editor).map((one) => [one.disabled, one.tabIndex])).toEqual([
      [false, 0],
      [false, 0],
    ])
    click(editor, 1)
    expect(calls).toEqual([[1, false]])
    expect(editor.getJSON()).toEqual(content)
    expect(state(editor).map((one) => one.checked)).toEqual([false, true])
    // The host decides and loads its document: focus returns to the checkbox of the same index.
    editor.setJSON(doc(ul(task(false, p('Milk')), li(p('Plain')), task(false, p('Eggs')))))
    expect(document.activeElement).toBe(box(editor, 1))
    expect(state(editor).map((one) => [one.checked, one.disabled, one.tabIndex])).toEqual([
      [false, false, 0],
      [false, false, 0],
    ])
    // Once only: a later setJSON leaves the focus alone.
    box(editor, 0).focus()
    editor.setJSON(editor.getJSON())
    expect(document.activeElement).not.toBe(box(editor, 1))
  })

  it('M6-T25-11: focus goes to the editor when the task is gone after setJSON', () => {
    const calls: [number, boolean][] = []
    const editor = withTasks(doc(ul(task(false, p('Milk')), task(false, p('Eggs')))), {
      onReadOnlyToggle: (...call) => calls.push(call),
    })
    editor.setEditable(false)
    click(editor, 1)
    expect(calls).toEqual([[1, true]])
    editor.setJSON(doc(ul(task(false, p('Milk')))))
    expect(document.activeElement).toBe(editor.view.dom)
  })
})

describe('M6-T25: mixed lists', () => {
  it('M6-T25-12: Enter, Tab and Shift-Tab in [plain, task, plain] keep each item its state', () => {
    const editor = withTasks(doc(ul(li(p('One')), task(true, p('Two')), li(p('Three')))))
    select(editor, 'Two', 3)
    press(editor, { key: 'Enter' })
    type(editor, 'New')
    expect(editor.getJSON()).toEqual(
      doc(ul(li(p('One')), task(true, p('Two')), task(false, p('New')), li(p('Three')))),
    )
    press(editor, { key: 'Tab' })
    expect(editor.getJSON()).toEqual(
      doc(ul(li(p('One')), task(true, p('Two'), ul(task(false, p('New')))), li(p('Three')))),
    )
    press(editor, { key: 'Tab', shift: true })
    select(editor, 'Three', 1)
    press(editor, { key: '9', mod: true, shift: true })
    expect(editor.getJSON()).toEqual(
      doc(ul(li(p('One')), task(true, p('Two')), task(false, p('New')), task(false, p('Three')))),
    )
    expect(state(editor).map((one) => one.label)).toEqual(['Done: Two', 'Done: New', 'Done: Three'])
  })

  it('M6-T25-12: toggling in [task, plain] touches only the task; the list toggles keep the states', () => {
    const editor = withTasks(doc(ul(task(false, p('Task')), li(p('Plain')))))
    select(editor, 'Task', 1)
    press(editor, { key: 'Enter', mod: true })
    press(editor, { key: '7', mod: true, shift: true })
    expect(editor.getJSON()).toEqual(
      doc({
        type: 'ordered_list',
        attrs: { order: 1 },
        content: [task(true, p('Task')), li(p('Plain'))],
      }),
    )
    expect(boxes(editor)).toHaveLength(1)
  })
})
