// SPDX-License-Identifier: CECILL-C
// The keymap, the input rules and the history of the base schema (M1-T6: FR-C2, FR-C3, FR-C4).
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { TextSelection } from 'prosemirror-state'
import { afterEach, describe, expect, it } from 'vitest'
import type { Editor, NodeJSON } from '../src/index.ts'
import { KEYMAP } from './support/command-cases.ts'
import {
  br,
  caretAtStart,
  closeAll,
  code,
  doc,
  em,
  h,
  hr,
  type Keys,
  li,
  ol,
  open,
  p,
  press,
  quote,
  select,
  selectNode,
  strong,
  text,
  type,
  ul,
} from './support/editing.ts'
import { testBlock } from './support/test-block.ts'

afterEach(closeAll)

const word = (needle: string) => (editor: Editor) => select(editor, needle)
const caret =
  (needle: string, offset = 0) =>
  (editor: Editor) =>
    select(editor, needle, offset)

describe('keymap', () => {
  it('FR-C2: each documented key runs its command', () => {
    for (const { keys, before, at = caretAtStart, after } of KEYMAP) {
      const editor = open(before)
      at(editor)
      expect(press(editor, keys), JSON.stringify(keys)).toBe(true)
      expect(editor.getJSON(), JSON.stringify(keys)).toEqual(after)
    }
  })

  it('FR-C2: undo and redo keys walk the history', () => {
    const editor = open(doc(p('make bold')))
    select(editor, 'bold')
    press(editor, { key: 'b', mod: true })
    expect(press(editor, { key: 'z', mod: true })).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p('make bold')))
    expect(press(editor, { key: 'z', mod: true, shift: true })).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p('make ', text('bold', strong))))
    press(editor, { key: 'z', mod: true })
    expect(press(editor, { key: 'y', mod: true })).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p('make ', text('bold', strong))))
  })

  it('FR-C2: Tab outside a list is left to the browser, so focus can leave the editor', () => {
    const editor = open(doc(p('Text')))
    expect(press(editor, { key: 'Tab' })).toBe(false)
    expect(press(editor, { key: 'Tab', shift: true })).toBe(false)
  })

  it('FR-C2: heading keys follow the headingLevels option', () => {
    const editor = open(doc(p('Title')), { headingLevels: [2, 5] })
    expect(press(editor, { key: '1', mod: true, alt: true })).toBe(false)
    expect(press(editor, { key: '5', mod: true, alt: true })).toBe(true)
    expect(editor.getJSON()).toEqual(doc(h(5, 'Title')))
  })
})

type RuleCase = { typed: string; after: NodeJSON }

/** Each documented trigger, typed in an empty paragraph. */
const RULES: RuleCase[] = [
  { typed: '# ', after: doc(h(1)) },
  { typed: '## ', after: doc(h(2)) },
  { typed: '### ', after: doc(h(3)) },
  { typed: '- ', after: doc(ul(li(p()))) },
  { typed: '* ', after: doc(ul(li(p()))) },
  { typed: '+ ', after: doc(ul(li(p()))) },
  { typed: '1. ', after: doc(ol(li(p()))) },
  { typed: '> ', after: doc(quote(p())) },
  { typed: '---', after: doc(hr, p()) },
  { typed: '**bold**', after: doc(p(text('bold', strong))) },
  { typed: '__bold__', after: doc(p(text('bold', strong))) },
  { typed: '*it*', after: doc(p(text('it', em))) },
  { typed: '_it_', after: doc(p(text('it', em))) },
  { typed: '`code`', after: doc(p(text('code', code))) },
]

describe('input rules', () => {
  it('FR-C3: each trigger produces its node, and Backspace right after restores the text', () => {
    for (const { typed, after } of RULES) {
      const editor = open(doc(p()))
      type(editor, typed)
      expect(editor.getJSON(), typed).toEqual(after)
      expect(press(editor, { key: 'Backspace' }), typed).toBe(true)
      expect(editor.getJSON(), typed).toEqual(doc(p(typed)))
    }
  })

  it('FR-C3: a mark rule keeps the inline nodes and marks it spans', () => {
    const editor = open(doc(p()))
    type(editor, '*a')
    editor.run('insertHardBreak')
    type(editor, 'b*')
    expect(editor.getJSON()).toEqual(doc(p(text('a', em), { ...br, marks: [em] }, text('b', em))))

    const marked = open(doc(p('*', text('x', strong))))
    marked.view.dispatch(
      marked.view.state.tr.setSelection(TextSelection.atEnd(marked.view.state.doc)),
    )
    type(marked, '*')
    expect(marked.getJSON()).toEqual(doc(p(text('x', em, strong))))
    expect(press(marked, { key: 'Backspace' })).toBe(true)
    expect(marked.view.state.doc.textContent).toBe('*x*')
  })

  it('FR-C3: heading rules follow the headingLevels option', () => {
    const editor = open(doc(p()), { headingLevels: [2, 3] })
    type(editor, '# ')
    expect(editor.getJSON()).toEqual(doc(p('# ')))
    const other = open(doc(p()), { headingLevels: [2, 3] })
    type(other, '## ')
    expect(other.getJSON()).toEqual(doc(h(2)))
  })

  it('FR-C3: a rule turns a paragraph into a rule only when it holds nothing else', () => {
    const editor = open(doc(p('tail')))
    caretAtStart(editor)
    type(editor, '---')
    expect(editor.getJSON()).toEqual(doc(p('---tail')))
  })
})

describe('gap cursor', () => {
  it('FR-S1: lets the caret stand before an atomic block that starts the document', () => {
    const block = { type: 'test_block', attrs: { title: 'Atom', tone: 'plain' } }
    const editor = open(doc(block, p('After')), { extensions: [testBlock] })
    selectNode(editor, 'test_block')
    expect(press(editor, { key: 'ArrowLeft' })).toBe(true)
    expect(editor.view.state.selection.toJSON()).toEqual({ type: 'gapcursor', pos: 0 })
  })
})

describe('history', () => {
  it('FR-C4: loading a document is not undoable, and the history keeps working after it', () => {
    const editor = open(doc(p('Draft')))
    select(editor, 'Draft')
    editor.run('toggleStrong')
    expect(editor.setJSON(doc(p('Loaded')))).toBe('done')
    expect(editor.run('undo')).toBe('refused')
    expect(editor.getJSON()).toEqual(doc(p('Loaded')))
    select(editor, 'Loaded')
    expect(editor.run('toggleEm')).toBe('done')
    expect(editor.run('undo')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(p('Loaded')))
    caretAtStart(editor)
    type(editor, '# ')
    expect(editor.getJSON()).toEqual(doc(h(1, 'Loaded')))
  })
})
