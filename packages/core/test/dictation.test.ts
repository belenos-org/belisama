// SPDX-License-Identifier: CECILL-C
// Dictation, M5-T4 (ADR 0005, section 6): a controller that shows interim text as a text widget
// and commits final text at a mapped bookmark, one transaction and one undo step per commit,
// through the composition guard (invariant 3). belisama never captures audio nor recognises speech.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { undoDepth } from 'prosemirror-history'
import { AllSelection, NodeSelection, TextSelection, type Transaction } from 'prosemirror-state'
import { afterEach, describe, expect, it } from 'vitest'
import { dictation, dictationFeature } from '../src/dictation.ts'
import { ConfigurationError, type Editor, type NodeJSON } from '../src/index.ts'
import {
  closeAll,
  doc,
  find,
  hr,
  open,
  p,
  select,
  selectNode,
  strong,
  text,
  type,
} from './support/editing.ts'
import { compose, extensions, icon, image, settle } from './support/suggestions.ts'

afterEach(closeAll)

const editorWith = (content: NodeJSON) =>
  open(content, { extensions, features: [dictationFeature()] })
const state = (editor: Editor) => editor.view.state
const caret = (editor: Editor, pos: number) =>
  editor.view.dispatch(state(editor).tr.setSelection(TextSelection.create(state(editor).doc, pos)))
const edit = (editor: Editor, change: (tr: Transaction) => void) => {
  const tr = state(editor).tr
  change(tr)
  editor.view.dispatch(tr)
}
/** Records every transaction dispatched from now on. */
function record(editor: Editor): Transaction[] {
  const seen: Transaction[] = []
  const { view } = editor
  const dispatch = view.dispatch.bind(view)
  view.dispatch = (tr) => {
    seen.push(tr)
    dispatch(tr)
  }
  return seen
}
const widgets = (editor: Editor) =>
  [...editor.view.dom.querySelectorAll('.belisama-dictation-interim')].map((el) => el.textContent)
const stateOnly = (seen: readonly Transaction[]) =>
  seen.every((tr) => !tr.docChanged && tr.getMeta('addToHistory') === false)

describe('FR-D1, FR-D3: interim text', () => {
  it('FR-D1: interim shows the latest text in a widget at the insertion point, changing neither the document nor the history', () => {
    const editor = editorWith(doc(p('Hello world')))
    caret(editor, find(editor, ' world'))
    type(editor, ',')
    const controller = dictation(editor)
    const depth = undoDepth(state(editor))
    const seen = record(editor)
    expect(controller.interim('dear')).toBe('done')
    expect(controller.interim('dear friend')).toBe('done')
    expect(widgets(editor)).toEqual(['dear friend'])
    const widget = editor.view.dom.querySelector('.belisama-dictation-interim')
    expect(widget?.children).toHaveLength(0) // text only
    expect(widget?.previousSibling?.textContent).toBe('Hello,')
    expect(editor.getJSON()).toEqual(doc(p('Hello, world')))
    expect(undoDepth(state(editor))).toBe(depth)
    expect(seen).toHaveLength(2)
    expect(stateOnly(seen)).toBe(true)
    // The typed comma is still one open undo group: nothing closed it.
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(p('Hello world')))
  })

  it('FR-D1: interim is refused when the document has no text position to show it', () => {
    const editor = editorWith(doc(hr))
    const controller = dictation(editor)
    expect(controller.interim('lost')).toBe('refused')
    expect(widgets(editor)).toEqual([])
    expect(controller.commit('lost')).toBe('refused')
    expect(editor.getJSON()).toEqual(doc(hr))
  })

  it('FR-D1: interim text holding markup is shown as text', () => {
    const editor = editorWith(doc(p('Hello')))
    const controller = dictation(editor)
    controller.interim('<img src=x onerror=alert(1)>')
    expect(widgets(editor)).toEqual(['<img src=x onerror=alert(1)>'])
    expect(editor.view.dom.querySelector('img')).toBeNull()
  })

  it('FR-D3: cancel removes the widget in a state-only transaction', () => {
    const editor = editorWith(doc(p('Hello')))
    const controller = dictation(editor)
    controller.interim('world')
    const seen = record(editor)
    expect(controller.cancel()).toBe('done')
    expect(widgets(editor)).toEqual([])
    expect(editor.getJSON()).toEqual(doc(p('Hello')))
    expect(seen).toHaveLength(1)
    expect(stateOnly(seen)).toBe(true)
    expect(controller.cancel()).toBe('refused') // nothing left to cancel
    controller.interim('again')
    expect(controller.interim('')).toBe('done') // hides it too
    expect(widgets(editor)).toEqual([])
  })
})

describe('FR-D2, FR-D5: commit', () => {
  it('FR-D2: commit inserts the text in one transaction, clears the widget and is its own undo step', () => {
    const editor = editorWith(doc(p('Hello')))
    caret(editor, 6)
    type(editor, ' my')
    const controller = dictation(editor)
    controller.interim('dear fr')
    const seen = record(editor)
    expect(controller.commit(' dear friend')).toBe('done')
    expect(seen.filter((tr) => tr.docChanged)).toHaveLength(1)
    expect(editor.getJSON()).toEqual(doc(p('Hello my dear friend')))
    expect(widgets(editor)).toEqual([])
    expect(state(editor).selection.from).toBe(state(editor).doc.content.size - 1)
    type(editor, '!') // closed after too: typing starts a new group
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(p('Hello my dear friend')))
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(p('Hello my')))
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(p('Hello')))
  })

  it('FR-D2: two commits are two undo steps, the second following the first', () => {
    const editor = editorWith(doc(p('A')))
    caret(editor, 2)
    const controller = dictation(editor)
    controller.commit(' one')
    controller.commit(' two')
    expect(editor.getJSON()).toEqual(doc(p('A one two')))
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(p('A one')))
  })

  it('FR-D2: the text takes the marks typing would', () => {
    const editor = editorWith(doc(p(text('bold', strong))))
    caret(editor, 5)
    dictation(editor).commit(' more')
    expect(editor.getJSON()).toEqual(doc(p(text('bold more', strong))))
  })

  it('FR-D5: text holding a line break is refused and nothing is inserted; other text is inserted as received', () => {
    const editor = editorWith(doc(p('Hi')))
    caret(editor, 3)
    const controller = dictation(editor)
    const seen = record(editor)
    for (const refused of ['a\nb', 'a\rb', '\n', '', 42 as unknown as string]) {
      expect(controller.commit(refused)).toBe('refused')
      expect(controller.interim(refused === '' ? 'a\rb' : refused)).toBe('refused')
    }
    expect(seen).toHaveLength(0)
    expect(controller.commit(' <b>Ça</b>  va\u00a0? ')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(p('Hi <b>Ça</b>  va\u00a0? ')))
  })
})

describe('FR-D4: the bookmark', () => {
  it('FR-D4: is taken from the caret at the start and mapped through edits elsewhere, not following the caret', () => {
    const editor = editorWith(doc(p('one two'), p('three')))
    caret(editor, find(editor, ' two'))
    const controller = dictation(editor)
    edit(editor, (tr) => tr.insertText('zero ', 1)) // before the bookmark
    caret(editor, find(editor, 'three')) // the caret moves away
    type(editor, 'x')
    controller.commit(' and')
    expect(editor.getJSON()).toEqual(doc(p('zero one and two'), p('xthree')))
    // The caret was elsewhere: it stays there, mapped.
    expect(state(editor).selection.from).toBe(find(editor, 'three'))
    controller.commit(' a half') // after the first commit
    expect(editor.getJSON()).toEqual(doc(p('zero one and a half two'), p('xthree')))
  })

  it('FR-D4: text typed exactly at the bookmark comes before the dictated text', () => {
    const editor = editorWith(doc(p('Hello')))
    caret(editor, 6)
    const controller = dictation(editor)
    type(editor, ' my')
    controller.commit(' friend')
    expect(editor.getJSON()).toEqual(doc(p('Hello my friend')))
  })

  it('FR-D4: a text selection is replaced, as typing would', () => {
    const editor = editorWith(doc(p('A very long sentence')))
    select(editor, 'very long')
    const controller = dictation(editor)
    controller.interim('sho')
    expect(widgets(editor)).toEqual(['sho'])
    controller.commit('short')
    expect(editor.getJSON()).toEqual(doc(p('A short sentence')))
    expect(state(editor).selection.empty).toBe(true)
    expect(state(editor).selection.from).toBe(find(editor, ' sentence'))
  })

  it('FR-D4: a node selection is never replaced: the text goes after the node', () => {
    const editor = editorWith(doc(p('Look ', icon('a star'), ' here')))
    selectNode(editor, 'test_icon')
    dictation(editor).commit(' twice')
    expect(editor.getJSON()).toEqual(doc(p('Look ', icon('a star'), ' twice here')))
  })

  it('FR-D4: after a selected figure or embed, the text goes to the nearest valid text position', () => {
    for (const block of [
      image('https://example.org/cat.png'),
      { type: 'test_source', attrs: { url: 'https://example.org/' } },
    ]) {
      const editor = editorWith(doc(p('Before'), block, p('After')))
      selectNode(editor, block.type)
      expect(state(editor).selection).toBeInstanceOf(NodeSelection)
      dictation(editor).commit('Then ')
      expect(editor.getJSON()).toEqual(doc(p('Before'), block, p('Then After')))
      closeAll()
    }
  })

  it('FR-D4: a bookmark outside any textblock after it inserts at the nearest one before it', () => {
    const editor = editorWith(doc(p('Before'), image('https://example.org/cat.png')))
    selectNode(editor, 'test_image')
    const controller = dictation(editor)
    controller.interim('wait')
    expect(widgets(editor)).toEqual(['wait'])
    controller.commit(' and after')
    expect(editor.getJSON()).toEqual(
      doc(p('Before and after'), image('https://example.org/cat.png')),
    )
  })

  it('FR-D4: a whole-document selection (Ctrl+A) is replaced, as typing would', () => {
    const content = doc(p('One ', text('bold', strong)), hr, p('Two'))
    const typed = editorWith(content)
    typed.view.dispatch(state(typed).tr.setSelection(new AllSelection(state(typed).doc)))
    type(typed, 'N') // typing over Ctrl+A leaves one paragraph holding the text
    expect(typed.getJSON()).toEqual(doc(p('N')))
    const editor = editorWith(content)
    editor.view.dispatch(state(editor).tr.setSelection(new AllSelection(state(editor).doc)))
    const controller = dictation(editor)
    expect(controller.interim('New')).toBe('done')
    expect(widgets(editor)).toEqual(['New'])
    expect(controller.commit('New text')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(p('New text')))
    expect(state(editor).selection.empty).toBe(true)
    expect(state(editor).selection.from).toBe(find(editor, 'New text') + 'New text'.length)
    controller.commit(' again')
    expect(editor.getJSON()).toEqual(doc(p('New text again')))
    editor.run('undo')
    editor.run('undo')
    expect(editor.getJSON()).toEqual(content)
  })

  it('FR-D4: a selected range deleted meanwhile leaves a point where it was', () => {
    const editor = editorWith(doc(p('A very long sentence')))
    select(editor, 'very long')
    const controller = dictation(editor)
    edit(editor, (tr) => tr.delete(find(editor, 'very'), find(editor, ' sentence')))
    controller.commit('short')
    expect(editor.getJSON()).toEqual(doc(p('A short sentence')))
  })
})

describe('FR-D6: compositions', () => {
  it('FR-D6: during a composition interim is dropped and commit is queued, then inserted at the bookmark mapped through the composition', async () => {
    const editor = editorWith(doc(p('Hello world')))
    caret(editor, find(editor, ' world'))
    const controller = dictation(editor)
    controller.interim('dea')
    const seen = record(editor)
    compose(editor, 'compositionstart')
    expect(controller.interim('dear')).toBe('refused')
    expect(controller.commit(' dear')).toBe('queued')
    expect(controller.cancel()).toBe('queued')
    expect(seen).toHaveLength(0)
    expect(widgets(editor)).toEqual(['dea'])
    // The composition inserts text before the bookmark and at it.
    edit(editor, (tr) => tr.insertText('é', 1).insertText('!', find(editor, ' world') + 1))
    compose(editor, 'compositionend')
    await settle()
    expect(editor.getJSON()).toEqual(doc(p('éHello! dear world')))
    expect(widgets(editor)).toEqual([])
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(p('éHello! world')))
  })

  it('FR-D6: dictation started during a composition takes its bookmark when the composition ends', async () => {
    const editor = editorWith(doc(p('Hello')))
    caret(editor, 6)
    compose(editor, 'compositionstart')
    const controller = dictation(editor)
    expect(controller.commit(' you')).toBe('queued')
    edit(editor, (tr) => tr.insertText('!', 6))
    compose(editor, 'compositionend')
    await settle()
    expect(editor.getJSON()).toEqual(doc(p('Hello! you')))
    const late = (() => {
      compose(editor, 'compositionstart')
      return dictation(editor)
    })()
    expect(late.interim('x')).toBe('refused')
    expect(late.cancel()).toBe('refused')
    expect(late.destroy()).toBe('queued')
    expect(late.commit('x')).toBe('refused') // ended before it would run
    compose(editor, 'compositionend')
    await settle()
    expect(late.commit('x')).toBe('refused')
    expect(editor.getJSON()).toEqual(doc(p('Hello! you')))
  })
})

describe('the controller', () => {
  it('needs the dictation feature in the editor', () => {
    const editor = open(doc(p('Hello')))
    expect(() => dictation(editor)).toThrow(ConfigurationError)
  })

  it('destroy clears the widget and ends the dictation; a new controller supersedes an old one', () => {
    const editor = editorWith(doc(p('Hello')))
    const first = dictation(editor)
    first.interim('one')
    const second = dictation(editor)
    expect(widgets(editor)).toEqual([])
    expect(first.commit('x')).toBe('refused')
    expect(first.interim('x')).toBe('refused')
    expect(first.destroy()).toBe('refused')
    second.interim('two')
    expect(second.destroy()).toBe('done')
    expect(widgets(editor)).toEqual([])
    expect(second.commit('x')).toBe('refused')
    expect(editor.getJSON()).toEqual(doc(p('Hello')))
  })

  it('setJSON ends the dictation; a destroyed editor refuses every call', () => {
    const editor = editorWith(doc(p('Hello')))
    const controller = dictation(editor)
    editor.setJSON(doc(p('New')))
    expect(controller.commit('x')).toBe('refused')
    const other = dictation(editor)
    editor.destroy()
    expect(other.commit('x')).toBe('refused')
    expect(other.cancel()).toBe('refused')
  })
})
