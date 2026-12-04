// SPDX-License-Identifier: CECILL-C
// The host's highlighter (M6-T24; ADR 0010, section 3): spans as inline decorations, checked and
// clamped, recomputed for the changed code blocks only, never during a composition, and on demand.

import type { Editor, NodeJSON } from '@belisama/core'
import { afterEach, describe, expect, it } from 'vitest'
import { codeBlock, codeHighlight, type Highlighter } from '../src/index.ts'
import './support/dom.ts' // first: the DOM globals exist before ProseMirror
import { caretIn, closeAll, compose, doc, open, p, press, settle, type } from './support/editing.ts'

afterEach(closeAll)

const cb = (language: string, value: string): NodeJSON => ({
  type: 'code_block',
  attrs: { language },
  content: [{ type: 'text', text: value }],
})
/** Each word as a span of class `w-<language>`; every call is recorded. */
const counting = () => {
  const calls: Array<[string, string]> = []
  const highlighter: Highlighter = (text, language) => {
    calls.push([text, language])
    return [...text.matchAll(/\w+/g)].map((match) => ({
      from: match.index,
      to: match.index + match[0].length,
      className: `w-${language}`,
    }))
  }
  return { calls, highlighter }
}
const withHighlighter = (highlighter: Highlighter) => ({
  extensions: [codeBlock()],
  features: [codeHighlight(highlighter)],
})
/** The highlighted spans of the editor, as `class:text`. */
const spans = (editor: Editor) =>
  [...editor.view.dom.querySelectorAll('code span')].map(
    (span) => `${span.getAttribute('class')}:${span.textContent}`,
  )

describe('FR-CB7: highlighting is the host’s', () => {
  it('renders the spans as classes on inline decorations, no style and no change to the document', () => {
    const { calls, highlighter } = counting()
    const content = doc(p('intro'), cb('ts', 'let a'), cb('', 'b'))
    const editor = open(content, withHighlighter(highlighter))
    expect(calls).toEqual([
      ['let a', 'ts'],
      ['b', ''],
    ])
    expect(spans(editor)).toEqual(['w-ts:let', 'w-ts:a', 'w-:b'])
    expect(editor.view.dom.querySelector('code [style]')).toBeNull()
    expect(editor.getJSON()).toEqual(content)
  })

  it('drops invalid class names and empty or inverted spans, clamps the others to the block', () => {
    const editor = open(doc(cb('ts', 'abcdef')), {
      extensions: [codeBlock()],
      features: [
        codeHighlight(() => [
          { from: -3, to: 1, className: 'a b' },
          { from: 1, to: 2, className: 'x" onclick="y' },
          { from: 2, to: 2, className: 'empty' },
          { from: 4, to: 3, className: 'inverted' },
          { from: 5, to: 99, className: 'tail' },
          { from: 2, to: 3, className: ' lead' },
        ]),
      ],
    })
    expect(spans(editor)).toEqual(['a b:a', 'tail:f'])
  })

  it('clamps spans to their block: the paragraphs around it are never decorated', () => {
    const content = doc(p('before'), cb('ts', 'abc'), p('after'))
    const editor = open(content, {
      extensions: [codeBlock()],
      features: [
        codeHighlight(() => [
          { from: -5, to: 1, className: 'head' },
          { from: 2, to: 9, className: 'tail' },
        ]),
      ],
    })
    expect(spans(editor)).toEqual(['head:a', 'tail:c'])
    expect(editor.view.dom.querySelectorAll('p span, p .head, p .tail')).toHaveLength(0)
    expect(editor.getJSON()).toEqual(content)
  })

  it('a highlighter that throws or returns no array gives no decorations, and editing goes on', () => {
    for (const broken of [
      () => {
        throw new Error('no grammar')
      },
      () => 'nope' as unknown as [],
    ]) {
      const editor = open(doc(cb('ts', 'a')), withHighlighter(broken))
      caretIn(editor, 'code_block', 'end')
      type(editor, 'b')
      expect(spans(editor)).toEqual([])
      expect(editor.getJSON()).toEqual(doc(cb('ts', 'ab')))
    }
  })

  it('recomputes only the code blocks a transaction changed', () => {
    const { calls, highlighter } = counting()
    const editor = open(doc(cb('ts', 'one'), p('x'), cb('js', 'two')), withHighlighter(highlighter))
    calls.length = 0
    caretIn(editor, 'paragraph', 'end')
    type(editor, 'y')
    expect(calls).toEqual([])
    caretIn(editor, 'code_block', 'end', 1)
    type(editor, ' 2')
    expect(calls).toEqual([
      ['two ', 'js'],
      ['two 2', 'js'],
    ])
    expect(spans(editor)).toEqual(['w-ts:one', 'w-js:two', 'w-js:2'])
    calls.length = 0
    editor.run('setCodeLanguage', 'py')
    expect(calls).toEqual([['two 2', 'py']])
  })

  it('never redraws during a composition, and recomputes the changed blocks after compositionend', async () => {
    const { calls, highlighter } = counting()
    const editor = open(doc(cb('ts', 'ab'), cb('js', 'c')), withHighlighter(highlighter))
    calls.length = 0
    caretIn(editor, 'code_block', 'end')
    compose(editor, 'compositionstart')
    type(editor, ' d')
    expect(calls).toEqual([])
    expect(spans(editor)).toEqual(['w-ts:ab', 'w-js:c']) // kept, mapped
    compose(editor, 'compositionend')
    await settle()
    expect(calls).toEqual([['ab d', 'ts']])
    expect(spans(editor)).toEqual(['w-ts:ab', 'w-ts:d', 'w-js:c'])
  })

  it('refreshHighlight recomputes every block without changing the document or the history', () => {
    let classes = 'old'
    const editor = open(doc(cb('ts', 'a'), cb('js', 'b')), {
      extensions: [codeBlock()],
      features: [codeHighlight((text) => [{ from: 0, to: text.length, className: classes }])],
    })
    caretIn(editor, 'code_block', 'end')
    type(editor, 'x')
    classes = 'new'
    expect(editor.run('refreshHighlight')).toBe('done')
    expect(spans(editor)).toEqual(['new:ax', 'new:b'])
    press(editor, { key: 'z', mod: true })
    expect(editor.getJSON()).toEqual(doc(cb('ts', 'a'), cb('js', 'b')))
  })
})
