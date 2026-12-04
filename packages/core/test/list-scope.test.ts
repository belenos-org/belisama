// SPDX-License-Identifier: CECILL-C
// Code textblocks and isolating ancestors under core's keys (M6-T21; ADR 0010, section 2, points
// 1 and 2): the hard break, the list split, the list keys and the list toggles decline in a
// textblock whose spec has `code: true`, and when an isolating node, such as a table cell, lies
// between the caret and the nearest list item. They only decline: no new path changes the
// document, so no new composition path exists.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { TextSelection } from 'prosemirror-state'
import { afterEach, describe, expect, it } from 'vitest'
import { defineNode, type Editor, type NodeJSON } from '../src/index.ts'
import { closeAll, doc, li, open, p, press, ul } from './support/editing.ts'

afterEach(closeAll)

/** The part of prosemirror-markdown's serializer state that the code block writes with. */
type Writer = {
  write(content: string): void
  text(content: string, escaped: boolean): void
  ensureNewLine(): void
  closeBlock(node: unknown): void
}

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
  markdown: {
    parse: { code_block: { block: 'test_code', noCloseToken: true } },
    serialize: (state: Writer, node: { textContent: string }) => {
      state.write('```\n')
      state.text(node.textContent, false)
      state.ensureNewLine()
      state.write('```')
      state.closeBlock(node)
    },
  },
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

const codeBlock = (text: string): NodeJSON => ({
  type: 'test_code',
  content: [{ type: 'text', text }],
})
const cell = (text: string): NodeJSON => ({ type: 'test_cell', content: [p(text)] })

/** Puts the caret in the middle of `needle`, the only text node that holds it. */
function caretIn(editor: Editor, needle: string): void {
  const { view } = editor
  let pos = -1
  view.state.doc.descendants((node, offset) => {
    if (pos < 0 && node.isText && node.text?.includes(needle))
      pos = offset + (node.text?.indexOf(needle) ?? 0) + Math.floor(needle.length / 2)
    return pos < 0
  })
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos)))
}

const json = (editor: Editor) => JSON.stringify(editor.getJSON())

describe('ADR 0010 §2.1: code textblocks', () => {
  const places: Record<string, NodeJSON> = {
    'the document': doc(p('before'), codeBlock('let code'), p('after')),
    'a list item': doc(ul(li(p('item'), codeBlock('let code'))), p('after')),
  }
  for (const [place, content] of Object.entries(places)) {
    it(`Shift-Enter and Mod-Enter insert no hard break and do not split a code block in ${place}`, () => {
      for (const keys of [
        { key: 'Enter', shift: true },
        { key: 'Enter', mod: true },
      ]) {
        const editor = open(content, { extensions: [testCode] })
        const before = json(editor)
        caretIn(editor, 'let code')
        press(editor, keys)
        expect(json(editor), JSON.stringify(keys)).not.toContain('hard_break')
        // One code block, its text whole; Mod-Enter may leave it (ProseMirror's exitCode).
        expect(json(editor).split('"test_code"').length - 1).toBe(1)
        expect(json(editor)).toContain('"let code"')
        if (keys.shift) expect(json(editor)).toBe(before)
        closeAll()
      }
    })
  }

  it('Enter in a code block inside a list item does not split the item', () => {
    const editor = open(places['a list item'] as NodeJSON, { extensions: [testCode] })
    caretIn(editor, 'let code')
    press(editor, { key: 'Enter' })
    const list = editor.view.state.doc.child(0)
    expect(list.childCount).toBe(1)
    expect(json(editor).split('"test_code"').length - 1).toBe(1)
    // ProseMirror's base Enter inserts a newline in code instead.
    expect(list.textContent).toContain('let \ncode')
  })

  it('Tab, Shift-Tab and the list toggles do not act from a code block in a list item', () => {
    const content = doc(ul(li(p('one')), li(p('two'), codeBlock('let code'))))
    for (const keys of [
      { key: 'Tab' },
      { key: 'Tab', shift: true },
      { key: '8', mod: true, shift: true },
      { key: '7', mod: true, shift: true },
    ]) {
      const editor = open(content, { extensions: [testCode] })
      const before = json(editor)
      caretIn(editor, 'let code')
      press(editor, keys)
      expect(json(editor), JSON.stringify(keys)).toBe(before)
      closeAll()
    }
  })
})

describe('ADR 0010 §2.2: list keys under an isolating ancestor', () => {
  const content = () => doc(ul(li(p('one')), li(p('two'), cell('in cell'))), p('after'))

  for (const keys of [
    { key: 'Tab' },
    { key: 'Tab', shift: true },
    { key: 'Enter' },
    { key: '8', mod: true, shift: true },
    { key: '7', mod: true, shift: true },
  ]) {
    it(`${JSON.stringify(keys)} in a cell inside a list item leaves the outer list alone`, () => {
      const editor = open(content(), { extensions: [testCell] })
      const before = json(editor)
      caretIn(editor, 'in cell')
      press(editor, keys)
      expect(json(editor)).toBe(before)
    })
  }

  it('the list commands are refused in a cell inside a list item', () => {
    const editor = open(content(), { extensions: [testCell] })
    caretIn(editor, 'in cell')
    for (const name of ['sinkListItem', 'liftListItem', 'toggleBulletList', 'toggleOrderedList']) {
      expect(editor.run(name), name).toBe('refused')
    }
  })

  it('the list keys still act in a list item that holds a cell, outside the cell', () => {
    const editor = open(content(), { extensions: [testCell] })
    caretIn(editor, 'two')
    press(editor, { key: 'Tab' })
    expect(editor.view.state.doc.child(0).childCount).toBe(1)
  })
})
