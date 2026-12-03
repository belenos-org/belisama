// SPDX-License-Identifier: CECILL-C
// The placeholder (M6-T3): `strings.placeholder`, shown on an empty document as a decoration of
// its paragraph and as `aria-placeholder` on the textbox. Nothing is dispatched for it, and it does
// not show while a composition is open.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { TextSelection } from 'prosemirror-state'
import { afterEach, describe, expect, it } from 'vitest'
import { defaultStrings, type Editor } from '../src/index.ts'
import { testWindow } from './support/dom.ts'
import { closeAll, countDispatches, doc, h, open, p, type } from './support/editing.ts'

afterEach(closeAll)

const HINT = 'Écrivez votre article…'
const empty = doc(p())

const settle = async () => {
  for (let i = 0; i < 3; i++) await Promise.resolve()
}

function compose(editor: Editor, phase: 'compositionstart' | 'compositionend'): void {
  const event = new testWindow.CompositionEvent(phase, { bubbles: true })
  editor.view.dom.dispatchEvent(event as unknown as Event)
}

/** The hint the page shows, from the decorated paragraph, or null. */
const shown = (editor: Editor): string | null => {
  const decorated = editor.view.dom.querySelectorAll('[data-placeholder]')
  if (decorated.length > 1) throw new Error('more than one placeholder')
  return decorated[0]?.getAttribute('data-placeholder') ?? null
}
const announced = (editor: Editor) => editor.view.dom.getAttribute('aria-placeholder')

describe('the placeholder', () => {
  it('is empty by default, so that nothing shows unless the host gives its own text', () => {
    expect(defaultStrings.placeholder).toBe('')
    const editor = open(empty)
    expect(shown(editor)).toBe(null)
    expect(announced(editor)).toBe(null)
  })

  it('shows on an empty document: a class and data attribute on its paragraph, aria-placeholder on the textbox', () => {
    const editor = open(empty, { strings: { placeholder: HINT } })
    expect(shown(editor)).toBe(HINT)
    const paragraph = editor.view.dom.querySelector('[data-placeholder]') as HTMLElement
    expect(paragraph.tagName).toBe('P')
    expect(paragraph.classList.contains('belisama-placeholder')).toBe(true)
    expect(announced(editor)).toBe(HINT)
    expect(editor.getJSON()).toEqual(empty) // a decoration: nothing in the document
  })

  it('shows only for one empty paragraph: not with text, a second paragraph or an empty heading', () => {
    for (const content of [doc(p('a')), doc(p(), p()), doc(h(1))]) {
      const editor = open(content, { strings: { placeholder: HINT } })
      expect(shown(editor)).toBe(null)
      expect(announced(editor)).toBe(null)
      closeAll()
    }
  })

  it('leaves when the writer types and returns when the text is deleted, with no transaction of its own', () => {
    const editor = open(empty, { strings: { placeholder: HINT } })
    const dispatched = countDispatches(editor)
    type(editor, 'B')
    expect(shown(editor)).toBe(null)
    expect(announced(editor)).toBe(null)
    // The browser deletes a character itself; ProseMirror then dispatches this deletion.
    editor.view.dispatch(editor.view.state.tr.delete(1, 2))
    expect(shown(editor)).toBe(HINT)
    expect(announced(editor)).toBe(HINT)
    // The same edits without a placeholder dispatch as many transactions.
    const plain = open(empty)
    const plainDispatched = countDispatches(plain)
    type(plain, 'B')
    plain.view.dispatch(plain.view.state.tr.delete(1, 2))
    expect(dispatched.count).toBe(plainDispatched.count)
  })

  it('follows setJSON and setEditable without a transaction', () => {
    const editor = open(doc(p('Text')), { strings: { placeholder: HINT } })
    const dispatched = countDispatches(editor)
    editor.setJSON(empty)
    expect(shown(editor)).toBe(HINT)
    editor.setEditable(false)
    expect(shown(editor)).toBe(HINT)
    editor.setJSON(doc(p('Text')))
    expect(shown(editor)).toBe(null)
    expect(dispatched.count).toBe(0)
  })

  it('does not show while a composition is open, even if the document is empty then, and returns after it', async () => {
    const editor = open(empty, { strings: { placeholder: HINT } })
    const { view } = editor
    compose(editor, 'compositionstart')
    // A state the view takes during the composition, the document still empty (a selection
    // change, as ProseMirror makes when it reads the composition's start).
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1)))
    expect(view.composing).toBe(true)
    expect(shown(editor)).toBe(null)
    compose(editor, 'compositionend')
    await settle()
    expect(view.composing).toBe(false)
    expect(shown(editor)).toBe(HINT)
  })

  it('refuses a placeholder that is not a string, as for every string', () => {
    expect(() => open(empty, { strings: { placeholder: 1 as unknown as string } })).toThrow(
      'strings.placeholder: give a string, not number',
    )
  })
})
