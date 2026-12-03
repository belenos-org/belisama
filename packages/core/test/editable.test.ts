// SPDX-License-Identifier: CECILL-C
// Read-only mode (M6-T2): the `editable` option and `editor.setEditable`. While read-only, nothing
// the writer or a command does changes the document; the host can still load one; the textbox
// says so to assistive technologies and stays reachable by Tab; the switch waits for a composition.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { toggleMark } from 'prosemirror-commands'
import { TextSelection } from 'prosemirror-state'
import { afterEach, describe, expect, it } from 'vitest'
import {
  ConfigurationError,
  createEditor,
  type Editor,
  runCommand,
  type Settled,
} from '../src/index.ts'
import { testWindow } from './support/dom.ts'
import { closeAll, doc, open, p, press, select, strong, text, type } from './support/editing.ts'

afterEach(closeAll)

const settle = async () => {
  for (let i = 0; i < 3; i++) await Promise.resolve()
}

function compose(editor: Editor, phase: 'compositionstart' | 'compositionend'): void {
  const event = new testWindow.CompositionEvent(phase, { bubbles: true })
  editor.view.dom.dispatchEvent(event as unknown as Event)
}

const published = doc(p('Published text'))

describe('the editable option', () => {
  it('is editable by default, without aria-readonly or an extra tab stop', () => {
    const editor = open(published)
    expect(editor.view.editable).toBe(true)
    expect(editor.view.dom.getAttribute('contenteditable')).toBe('true')
    expect(editor.view.dom.hasAttribute('aria-readonly')).toBe(false)
    expect(editor.view.dom.hasAttribute('tabindex')).toBe(false)
  })

  it('with false, the textbox keeps its role and name, says it is read-only and stays a tab stop', () => {
    const editor = open(published, { editable: false })
    const { dom } = editor.view
    expect(editor.view.editable).toBe(false)
    expect(dom.getAttribute('contenteditable')).toBe('false')
    expect(dom.getAttribute('role')).toBe('textbox')
    expect(dom.getAttribute('aria-multiline')).toBe('true')
    expect(dom.getAttribute('aria-label')).toBe('Rich-text editor')
    expect(dom.getAttribute('aria-readonly')).toBe('true')
    expect(dom.getAttribute('tabindex')).toBe('0')
  })

  it('refuses a value that is not a boolean, before touching the DOM', () => {
    const mount = document.createElement('div')
    mount.id = 'article'
    expect(() => createEditor({ mount, editable: 'no' as unknown as boolean })).toThrow(
      ConfigurationError,
    )
    expect(mount.childNodes.length).toBe(0)
  })
})

describe('while read-only', () => {
  it('keys, paste and commands leave the document unchanged', () => {
    const changes: number[] = []
    const editor = open(published, { editable: false, onChange: () => changes.push(1) })
    select(editor, 'Published')
    expect(press(editor, { key: 'b', mod: true })).toBe(false)
    expect(press(editor, { key: 'Enter' })).toBe(false)
    expect(press(editor, { key: 'z', mod: true })).toBe(false)
    editor.view.pasteHTML('<p>Pasted</p>')
    editor.view.pasteText('Pasted')
    expect(editor.run('toggleStrong')).toBe('refused')
    expect(editor.can('toggleStrong')).toBe(false)
    expect(editor.getJSON()).toEqual(published)
    expect(changes).toEqual([])
  })

  it('refuses the slash menu, runCommand and a transaction that changes the document', () => {
    const editor = open(doc(p('/')), { editable: false })
    expect(editor.menu.select('paragraph')).toBe('refused')
    const { view } = editor
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 2)))
    expect(runCommand(view, 'bold', toggleMark(view.state.schema.marks.strong as never))).toBe(
      'refused',
    )
    view.dispatch(view.state.tr.insertText('x', 1))
    expect(editor.getJSON()).toEqual(doc(p('/')))
    // A selection change is not an edit: reading moves the caret.
    expect(view.state.selection.from).toBe(1)
    expect(view.state.selection.to).toBe(2)
  })

  it('still loads a document with setJSON, which a viewer needs', () => {
    const editor = open(published, { editable: false })
    expect(editor.setJSON(doc(p('Another article')))).toBe('done')
    expect(editor.getJSON()).toEqual(doc(p('Another article')))
    expect(editor.view.editable).toBe(false)
  })
})

describe('setEditable', () => {
  it('switches both ways, reports the new state once, and editing works again afterwards', () => {
    const updates: boolean[] = []
    const editor = open(published, { onUpdate: (e) => updates.push(e.view.editable) })
    expect(editor.setEditable(false)).toBe('done')
    expect(editor.view.editable).toBe(false)
    expect(editor.view.dom.getAttribute('aria-readonly')).toBe('true')
    expect(editor.view.dom.getAttribute('tabindex')).toBe('0')
    expect(updates).toEqual([false])
    expect(editor.setEditable(true)).toBe('done')
    expect(editor.view.dom.hasAttribute('aria-readonly')).toBe(false)
    expect(editor.view.dom.hasAttribute('tabindex')).toBe(false)
    expect(updates).toEqual([false, true])
    select(editor, 'Published')
    expect(editor.run('toggleStrong')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(p(text('Published', strong), ' text')))
  })

  it('reports nothing when the state does not change, and closes an open slash menu', () => {
    const updates: boolean[] = []
    const editor = open(doc(p()), { onUpdate: (e) => updates.push(e.view.editable) })
    expect(editor.setEditable(true)).toBe('done')
    expect(updates).toEqual([])
    type(editor, '/')
    expect(editor.menu.state().open).toBe(true)
    editor.setEditable(false)
    expect(editor.menu.state().open).toBe(false)
  })

  it('keeps the read-only state across setJSON', () => {
    const editor = open(published)
    editor.setEditable(false)
    editor.setJSON(doc(p('Next')))
    expect(editor.view.editable).toBe(false)
    expect(editor.view.dom.getAttribute('aria-readonly')).toBe('true')
  })

  it('waits for a composition to end, then applies, and reports the queued change settled', async () => {
    const settled: Settled[] = []
    const editor = open(published, { onSettled: (outcome) => settled.push(outcome) })
    compose(editor, 'compositionstart')
    expect(editor.setEditable(false)).toBe('queued')
    expect(editor.view.editable).toBe(true)
    compose(editor, 'compositionend')
    await settle()
    expect(editor.view.editable).toBe(false)
    expect(settled).toEqual([{ name: 'setEditable', outcome: 'done' }])
  })

  it('refuses a value that is not a boolean, and is refused after destroy', () => {
    const editor = open(published)
    expect(() => editor.setEditable('no' as unknown as boolean)).toThrow(ConfigurationError)
    editor.destroy()
    expect(editor.setEditable(false)).toBe('refused')
  })
})
