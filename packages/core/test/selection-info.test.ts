// SPDX-License-Identifier: CECILL-C
// The selection-toolbar state (M6-T10, ADR 0009 section 6): `selectionInfo(editor)` reads the
// selection's marks, link and rectangle, and never dispatches. happy-dom lays nothing out, so the
// rectangles here are checked for their form and source; e2e/selection-info.e2e.ts checks the
// real box of a multi-line range in Chromium (M6-T10-3).
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { TextSelection } from 'prosemirror-state'
import { afterEach, describe, expect, it } from 'vitest'
import { type Editor, selectionInfo } from '../src/index.ts'
import { testWindow } from './support/dom.ts'
import {
  closeAll,
  countDispatches,
  doc,
  em,
  find,
  hr,
  link,
  open,
  p,
  select,
  selectNode,
  strong,
  text,
} from './support/editing.ts'

afterEach(closeAll)

/** Selects from the start of `first` to the end of `last`, across text nodes and blocks. */
function selectFromTo(editor: Editor, first: string, last: string): void {
  const { view } = editor
  const from = find(editor, first)
  const to = find(editor, last) + last.length
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)))
}

const RECT_KEYS = ['bottom', 'height', 'left', 'right', 'top', 'width']

describe('selectionInfo', () => {
  it('M6-T10-1: an empty selection gives empty true, rect null and the marks at the caret', () => {
    const editor = open(doc(p('plain ', text('bold', strong, em), ' end')))
    select(editor, 'bold', 2)
    const info = selectionInfo(editor)
    const at = find(editor, 'bold') + 2
    expect(info).toEqual({
      empty: true,
      from: at,
      to: at,
      rect: null,
      marks: ['em', 'strong'],
      link: null,
    })
  })

  it('M6-T10-1: an empty selection gives the stored marks before the marks at the caret', () => {
    const editor = open(doc(p('plain text')))
    select(editor, 'plain', 2)
    const { view } = editor
    view.dispatch(view.state.tr.addStoredMark(view.state.schema.mark('em')))
    expect(selectionInfo(editor).marks).toEqual(['em'])
    // Stored marks that remove every mark win over the marks at the caret.
    select(editor, 'text', 0)
    editor.view.dispatch(editor.view.state.tr.setStoredMarks([]))
    expect(selectionInfo(editor).marks).toEqual([])
  })

  it('M6-T10-1: a caret inside a link gives its href', () => {
    const editor = open(doc(p('see ', text('the site', link('https://example.org/')), '.')))
    select(editor, 'the site', 3)
    expect(selectionInfo(editor).link).toBe('https://example.org/')
  })

  it('M6-T10-2: a range gives the marks present on all its text, in the schema order', () => {
    const editor = open(doc(p(text('one ', strong), text('two', strong, em), ' three')))
    selectFromTo(editor, 'one', 'two')
    const info = selectionInfo(editor)
    expect(info.empty).toBe(false)
    expect(info.from).toBe(find(editor, 'one'))
    expect(info.to).toBe(find(editor, 'two') + 3)
    expect(info.marks).toEqual(['strong'])
    select(editor, 'two')
    expect(selectionInfo(editor).marks).toEqual(['em', 'strong'])
    selectFromTo(editor, 'two', ' three')
    expect(selectionInfo(editor).marks).toEqual([])
  })

  it('M6-T10-2: a range across blocks gives the marks of all its text, and skips text-less nodes', () => {
    const editor = open(doc(p(text('first', em)), hr, p(text('second', em, strong))))
    selectFromTo(editor, 'first', 'second')
    expect(selectionInfo(editor).marks).toEqual(['em'])
  })

  it('M6-T10-2: a range gives the link covering it all, else null', () => {
    const site = link('https://example.org/')
    const editor = open(
      doc(
        p(
          text('a ', site),
          text('bold', site, strong),
          text(' link', site),
          ' then ',
          text('other', link('https://example.net/')),
        ),
      ),
    )
    selectFromTo(editor, 'a ', ' link')
    expect(selectionInfo(editor)).toMatchObject({ marks: ['link'], link: 'https://example.org/' })
    select(editor, 'bold')
    expect(selectionInfo(editor).link).toBe('https://example.org/')
    selectFromTo(editor, ' link', ' then')
    expect(selectionInfo(editor).link).toBeNull()
    // Two different links side by side: no single link covers the range.
    const both = open(
      doc(p(text('one', link('https://example.org/')), text('two', link('https://example.net/')))),
    )
    selectFromTo(both, 'one', 'two')
    expect(selectionInfo(both)).toMatchObject({ marks: [], link: null })
  })

  it('M6-T10-3: a range gives the bounding box of a DOM Range from `from` to `to`', () => {
    const editor = open(doc(p('first line'), p('second line')))
    const { view } = editor
    const from = find(editor, 'line')
    const to = find(editor, 'second') + 3
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)))
    const seen: Array<{ start: Node; end: Node }> = []
    const proto = testWindow.Range.prototype as unknown as Range
    const original = proto.getBoundingClientRect
    proto.getBoundingClientRect = function (this: Range) {
      seen.push({ start: this.startContainer, end: this.endContainer })
      return new testWindow.DOMRect(10, 20, 30, 40) as unknown as DOMRect
    }
    try {
      const { rect } = selectionInfo(editor)
      expect(rect).toEqual({ left: 10, top: 20, right: 40, bottom: 60, width: 30, height: 40 })
      expect(Object.keys(rect ?? {}).sort()).toEqual(RECT_KEYS)
    } finally {
      proto.getBoundingClientRect = original
    }
    const start = view.domAtPos(from, 1)
    const end = view.domAtPos(to, -1)
    expect(seen).toEqual([{ start: start.node, end: end.node }])
  })

  it('M6-T10-4: a node selection gives the node’s rectangle and no marks', () => {
    const editor = open(doc(p(text('bold', strong)), hr, p('after')))
    selectNode(editor, 'horizontal_rule')
    const { view } = editor
    const dom = view.nodeDOM(view.state.selection.from) as HTMLElement
    dom.getBoundingClientRect = () => new testWindow.DOMRect(1, 2, 300, 4) as unknown as DOMRect
    const info = selectionInfo(editor)
    expect(info).toEqual({
      empty: false,
      from: view.state.selection.from,
      to: view.state.selection.to,
      rect: { left: 1, top: 2, right: 301, bottom: 6, width: 300, height: 4 },
      marks: [],
      link: null,
    })
  })

  it('M6-T10-5: never dispatches, leaving the state unchanged, also during a composition', () => {
    const editor = open(doc(p('plain ', text('bold', strong))))
    const dispatched = countDispatches(editor)
    select(editor, 'bold')
    const before = editor.view.state
    const start = dispatched.count
    selectionInfo(editor)
    expect(dispatched.count).toBe(start)
    expect(editor.view.state).toBe(before)
    const compose = (phase: string) =>
      editor.view.dom.dispatchEvent(
        new testWindow.CompositionEvent(phase, { bubbles: true }) as unknown as Event,
      )
    compose('compositionstart')
    expect(editor.view.composing).toBe(true)
    const composing = editor.view.state
    expect(selectionInfo(editor).marks).toEqual(['strong'])
    expect(dispatched.count).toBe(start)
    expect(editor.view.state).toBe(composing)
    compose('compositionend')
  })

  it('M6-T10-5: works on a destroyed editor and in read-only mode, without a rectangle when destroyed', () => {
    const editor = open(doc(p(text('bold', strong))), { editable: false })
    select(editor, 'bold')
    expect(selectionInfo(editor).marks).toEqual(['strong'])
    editor.destroy()
    expect(selectionInfo(editor)).toMatchObject({ marks: ['strong'], rect: null })
  })
})
