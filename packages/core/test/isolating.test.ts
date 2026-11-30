// SPDX-License-Identifier: CECILL-C
// Isolating textblocks under core's keys and commands (M2-T2; ADR 0004, section 5): a block such
// as a figure's caption keeps its own keys; core's list, quote and block-type keys decline in it.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { TextSelection } from 'prosemirror-state'
import { afterEach, describe, expect, it } from 'vitest'
import { type Editor, insertBlock, type NodeJSON } from '../src/index.ts'
import {
  closeAll,
  doc,
  find,
  hr,
  li,
  open,
  p,
  press,
  quote,
  selectNode,
  strong,
  text,
  type,
  ul,
} from './support/editing.ts'
import { testBox, testCaption } from './support/test-image.ts'

afterEach(closeAll)

const caption = (value?: string): NodeJSON => ({
  type: 'test_caption',
  ...(value && { content: [{ type: 'text', text: value }] }),
})
const extensions = [testCaption]

/** Puts the caret in the first caption, at `at` (`start`, `end`) of its content. */
function inCaption(editor: Editor, at: 'start' | 'end'): void {
  const { view } = editor
  let pos = -1
  view.state.doc.descendants((node, offset) => {
    if (pos < 0 && node.type.name === 'test_caption')
      pos = at === 'start' ? offset + 1 : offset + 1 + node.content.size
    return pos < 0
  })
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos)))
}

const PLACES: Record<string, (c: NodeJSON) => NodeJSON> = {
  'a list item': (c) => doc(ul(li(p('item'), c)), p('after')),
  'a nested list item': (c) => doc(ul(li(p('outer'), ul(li(p('inner'), c)))), p('after')),
  'a blockquote': (c) => doc(quote(p('quoted'), c), p('after')),
  'the document': (c) => doc(p('before'), c, p('after')),
}

describe('FR-C5: core keys decline in an isolating textblock', () => {
  for (const [place, build] of Object.entries(PLACES)) {
    for (const [name, content] of [
      ['empty', undefined],
      ['with text', 'Caption'],
    ] as const) {
      it(`FR-C5: Enter, Tab and Shift-Tab change nothing in ${name} caption in ${place}`, () => {
        for (const at of ['start', 'end'] as const) {
          const editor = open(build(caption(content)), { extensions })
          const before = JSON.stringify(editor.getJSON())
          for (const keys of [{ key: 'Enter' }, { key: 'Tab' }, { key: 'Tab', shift: true }]) {
            inCaption(editor, at)
            press(editor, keys)
            expect(JSON.stringify(editor.getJSON()), `${at} ${JSON.stringify(keys)}`).toBe(before)
          }
          closeAll()
        }
      })
    }
    it(`FR-C5: Backspace at its start and Delete before it never merge or delete it, in ${place}`, () => {
      const editor = open(build(caption('Caption')), { extensions })
      const captions = () => JSON.stringify(editor.getJSON()).split('"test_caption"').length - 1
      inCaption(editor, 'start')
      press(editor, { key: 'Backspace' })
      expect(captions()).toBe(1)
      expect(JSON.stringify(editor.getJSON())).toContain('"Caption"')
      // Delete at the end of the block before the caption.
      const { view } = editor
      const $caption = view.state.doc.resolve(find(editor, 'Caption'))
      const before = TextSelection.findFrom(view.state.doc.resolve($caption.before()), -1, true)
      if (before) view.dispatch(view.state.tr.setSelection(before))
      press(editor, { key: 'Delete' })
      expect(captions()).toBe(1)
      expect(JSON.stringify(editor.getJSON())).toContain('"Caption"')
    })
  }

  it('FR-C5: setParagraph and setHeading are refused when the selection touches a caption', () => {
    const editor = open(doc(p('before'), caption('Caption')), { extensions })
    inCaption(editor, 'end')
    expect(editor.run('setParagraph')).toBe('refused')
    expect(editor.run('setHeading', 1)).toBe('refused')
    const { view } = editor
    view.dispatch(
      view.state.tr.setSelection(
        TextSelection.create(view.state.doc, 2, view.state.doc.content.size - 2),
      ),
    )
    expect(editor.run('setHeading', 2)).toBe('refused')
    expect(JSON.stringify(editor.getJSON())).toContain('"test_caption"')
  })

  it('FR-C5: insertBlock builds the node from the schema, refuses an invalid one, and can put the caret inside', () => {
    const editor = open(doc(p('before'), caption('Caption'), p('after')), { extensions })
    inCaption(editor, 'end')
    const { view } = editor
    const paragraph = insertBlock((schema) => schema.nodes.paragraph?.create() ?? null, 'inside')
    expect(paragraph(view.state, view.dispatch, view)).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p('before'), caption('Caption'), p(), p('after')))
    expect(view.state.selection.$from.parent.type.name).toBe('paragraph')
    expect(view.state.selection.$from.parent.content.size).toBe(0)
    const invalid = insertBlock((schema) => schema.nodes.doc?.create() ?? null)
    expect(invalid(view.state, view.dispatch, view)).toBe(false)
    expect(insertBlock(() => null)(view.state, view.dispatch, view)).toBe(false)
  })

  it('FR-C5: the slash menu does not open in a caption', () => {
    const editor = open(doc(p('before'), caption()), { extensions })
    inCaption(editor, 'start')
    type(editor, '/')
    expect(editor.menu.state().open).toBe(false)
  })

  it('FR-C5: a block inserted from a caption lands after it, the caption intact', () => {
    const editor = open(doc(p('before'), caption('Caption'), p('after')), { extensions })
    inCaption(editor, 'end')
    expect(editor.run('insertHorizontalRule')).toBe('done')
    expect(editor.getJSON()).toEqual(
      doc(p('before'), caption('Caption'), { type: 'horizontal_rule' }, p('after')),
    )
  })

  it('FR-C5: a block inserted from the middle of a caption or of a caption in a list item lands after it', () => {
    const editor = open(doc(p('before'), caption('Caption'), p('after')), { extensions })
    const { view } = editor
    const at = find(editor, 'Caption') + 3
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at)))
    expect(editor.run('insertHorizontalRule')).toBe('done')
    expect(editor.getJSON()).toEqual(
      doc(p('before'), caption('Caption'), { type: 'horizontal_rule' }, p('after')),
    )
    const nested = open(doc(ul(li(p('item'), caption('Caption')))), { extensions })
    const inner = find(nested, 'Caption') + 3
    nested.view.dispatch(
      nested.view.state.tr.setSelection(TextSelection.create(nested.view.state.doc, inner)),
    )
    expect(nested.run('insertHorizontalRule')).toBe('done')
    expect(nested.getJSON()).toEqual(
      doc(ul(li(p('item'), caption('Caption'), { type: 'horizontal_rule' }))),
    )
  })

  it('FR-C5: a block inserted inside an isolating block that cannot hold it lands after it, unsplit', () => {
    const box = (...paragraphs: NodeJSON[]): NodeJSON => ({ type: 'test_box', content: paragraphs })
    const editor = open(doc(box(p('one two'), p('three')), p('after')), {
      extensions: [testBox],
    })
    const { view } = editor
    view.dispatch(
      view.state.tr.setSelection(TextSelection.create(view.state.doc, find(editor, 'one two') + 3)),
    )
    expect(editor.run('insertHorizontalRule')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(box(p('one two'), p('three')), hr, p('after')))
  })

  it('FR-C5: a block inserted while a node is selected lands after it instead of replacing it', () => {
    const editor = open(doc(p('before'), hr, p('after')))
    selectNode(editor, 'horizontal_rule')
    expect(editor.run('insertHorizontalRule')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(p('before'), hr, hr, p('after')))
  })

  it('FR-C5: blocks pasted into a caption become its inline content, joined by spaces', () => {
    const editor = open(doc(caption('sea cap'), p('after')), { extensions })
    const { view } = editor
    view.dispatch(
      view.state.tr.setSelection(TextSelection.create(view.state.doc, find(editor, 'sea cap') + 3)),
    )
    view.pasteHTML('<p>one</p><ul><li><p>two <strong>b</strong></p></li></ul><hr><h2>three</h2>')
    expect(editor.getJSON()).toEqual(
      doc(
        {
          type: 'test_caption',
          content: [text('seaone two '), text('b', strong), text(' three cap')],
        },
        p('after'),
      ),
    )
  })

  it('FR-C5: a paste that would split an isolating block gives its text in place; paragraphs paste as usual', () => {
    const box = (...paragraphs: NodeJSON[]): NodeJSON => ({ type: 'test_box', content: paragraphs })
    const editor = open(doc(box(p('one two')), p('after')), { extensions: [testBox] })
    const { view } = editor
    const caret = () =>
      view.dispatch(
        view.state.tr.setSelection(TextSelection.create(view.state.doc, find(editor, 'one') + 3)),
      )
    caret()
    view.pasteHTML('<hr><h2>Title</h2>')
    expect(editor.getJSON()).toEqual(doc(box(p('oneTitle two')), p('after')))
    caret()
    view.pasteHTML('<p>A</p><p>B</p>')
    expect(editor.getJSON()).toEqual(doc(box(p('oneA'), p('BTitle two')), p('after')))
  })

  it('FR-C5: a paste over a selection that crosses into or out of a caption replaces only the part outside it', () => {
    const editor = open(doc(p('before'), caption('cap tail'), p('after')), { extensions })
    const { view } = editor
    const range = (from: number, to: number) =>
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)))
    range(find(editor, 'before') + 2, find(editor, 'cap tail') + 3)
    view.pasteHTML('<p>x</p><p>y</p>')
    let json = editor.getJSON()
    expect(json.content?.filter((node) => node.type === 'test_caption')).toEqual([
      caption('cap tail'),
    ])
    expect(JSON.stringify(json)).not.toContain('fore')
    expect(JSON.stringify(json)).toContain('"bex"')
    range(find(editor, 'cap tail') + 3, find(editor, 'after') + 2)
    view.pasteHTML('<p>z</p>')
    json = editor.getJSON()
    expect(json.content?.filter((node) => node.type === 'test_caption')).toEqual([
      caption('cap tail'),
    ])
    expect(JSON.stringify(json)).toContain('zter')
  })
})
