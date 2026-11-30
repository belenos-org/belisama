// SPDX-License-Identifier: CECILL-C
// The commands of the base schema (M1-T6, FR-C1): each one where it applies, with one undo step
// and redo, then where it does not, with no transaction.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { afterEach, describe, expect, it } from 'vitest'
import type { Editor, NodeJSON } from '../src/index.ts'
import {
  br,
  caretAtStart,
  closeAll,
  code,
  countDispatches,
  doc,
  em,
  h,
  hr,
  li,
  ol,
  open,
  p,
  quote,
  select,
  selectNode,
  strong,
  text,
  ul,
} from './support/editing.ts'

afterEach(closeAll)

type Case = {
  command: string
  args?: unknown[]
  before: NodeJSON
  /** Sets the selection; the default leaves the caret at the start. */
  at?: (editor: Editor) => void
  after: NodeJSON
}

type Refusal = Omit<Case, 'after'>

const word = (needle: string) => (editor: Editor) => select(editor, needle)
const caret =
  (needle: string, offset = 0) =>
  (editor: Editor) =>
    select(editor, needle, offset)
const onRule = (editor: Editor) => selectNode(editor, 'horizontal_rule')

const APPLIES: Case[] = [
  {
    command: 'toggleStrong',
    before: doc(p('make bold')),
    at: word('bold'),
    after: doc(p('make ', text('bold', strong))),
  },
  {
    command: 'toggleStrong',
    before: doc(p(text('bold', strong))),
    at: word('bold'),
    after: doc(p('bold')),
  },
  {
    command: 'toggleEm',
    before: doc(p('an aside')),
    at: word('aside'),
    after: doc(p('an ', text('aside', em))),
  },
  {
    command: 'toggleCode',
    before: doc(p('call f()')),
    at: word('f()'),
    after: doc(p('call ', text('f()', code))),
  },
  { command: 'setParagraph', before: doc(h(2, 'Title')), after: doc(p('Title')) },
  { command: 'setHeading', args: [2], before: doc(p('Title')), after: doc(h(2, 'Title')) },
  { command: 'setHeading', args: [3], before: doc(h(1, 'Title')), after: doc(h(3, 'Title')) },
  { command: 'toggleBlockquote', before: doc(p('Said')), after: doc(quote(p('Said'))) },
  { command: 'toggleBlockquote', before: doc(quote(p('Said'))), after: doc(p('Said')) },
  { command: 'toggleBulletList', before: doc(p('Item')), after: doc(ul(li(p('Item')))) },
  { command: 'toggleBulletList', before: doc(ul(li(p('Item')))), after: doc(p('Item')) },
  { command: 'toggleBulletList', before: doc(ol(li(p('Item')))), after: doc(ul(li(p('Item')))) },
  { command: 'toggleOrderedList', before: doc(p('Item')), after: doc(ol(li(p('Item')))) },
  { command: 'toggleOrderedList', before: doc(ul(li(p('Item')))), after: doc(ol(li(p('Item')))) },
  {
    command: 'sinkListItem',
    before: doc(ul(li(p('One')), li(p('Two')))),
    at: caret('Two'),
    after: doc(ul(li(p('One'), ul(li(p('Two')))))),
  },
  { command: 'liftListItem', before: doc(ul(li(p('One')))), after: doc(p('One')) },
  {
    command: 'insertHorizontalRule',
    before: doc(p('AboveBelow')),
    at: caret('AboveBelow', 5),
    after: doc(p('Above'), hr, p('Below')),
  },
  {
    command: 'insertHardBreak',
    before: doc(p('LineNext')),
    at: caret('LineNext', 4),
    after: doc(p('Line', br, 'Next')),
  },
]

const REFUSED: Refusal[] = [
  { command: 'toggleStrong', before: doc(p('x'), hr), at: onRule },
  { command: 'toggleEm', before: doc(p('x'), hr), at: onRule },
  { command: 'toggleCode', before: doc(p('x'), hr), at: onRule },
  { command: 'setParagraph', before: doc(p('Already')) },
  { command: 'setHeading', args: [2], before: doc(h(2, 'Already')) },
  { command: 'setHeading', args: [4], before: doc(p('Not an allowed level')) },
  { command: 'setHeading', args: ['2'], before: doc(p('Not a number')) },
  { command: 'toggleBlockquote', before: doc(ul(li(p('First paragraph of an item')))) },
  { command: 'toggleBulletList', before: doc(h(1, 'A heading cannot start an item')) },
  { command: 'toggleOrderedList', before: doc(h(1, 'A heading cannot start an item')) },
  { command: 'sinkListItem', before: doc(ul(li(p('First item')))) },
  { command: 'liftListItem', before: doc(p('Not in a list')) },
  { command: 'insertHardBreak', before: doc(p('x'), hr), at: onRule },
  { command: 'undo', before: doc(p('Nothing to undo')) },
  { command: 'redo', before: doc(p('Nothing to redo')) },
]

const label = ({ command, args = [], before }: Refusal) =>
  `${command}(${args.map((a) => JSON.stringify(a)).join(', ')}) on ${JSON.stringify(before)}`

describe('commands', () => {
  it('FR-C1: each command applies where it can, in one undoable step', () => {
    for (const testCase of APPLIES) {
      const { command, args = [], before, at = caretAtStart, after } = testCase
      const editor = open(before)
      at(editor)
      expect(editor.run(command, ...args), label(testCase)).toBe('done')
      expect(editor.getJSON(), label(testCase)).toEqual(after)
      expect(editor.run('undo'), label(testCase)).toBe('done')
      expect(editor.getJSON(), label(testCase)).toEqual(before)
      expect(editor.run('redo'), label(testCase)).toBe('done')
      expect(editor.getJSON(), label(testCase)).toEqual(after)
    }
  })

  it('FR-C1: each command is refused where it does not apply, without a transaction', () => {
    for (const testCase of REFUSED) {
      const { command, args = [], before, at = caretAtStart } = testCase
      const editor = open(before)
      at(editor)
      const dispatched = countDispatches(editor)
      expect(editor.run(command, ...args), label(testCase)).toBe('refused')
      expect(dispatched.count, label(testCase)).toBe(0)
      expect(editor.getJSON(), label(testCase)).toEqual(before)
    }
  })

  it('FR-C1: covers every command of the base schema', () => {
    const covered = new Set([...APPLIES, ...REFUSED].map((c) => c.command))
    expect([...covered].sort()).toEqual(
      [
        'insertHardBreak',
        'insertHorizontalRule',
        'liftListItem',
        'redo',
        'setHeading',
        'setParagraph',
        'sinkListItem',
        'toggleBlockquote',
        'toggleBulletList',
        'toggleCode',
        'toggleEm',
        'toggleOrderedList',
        'toggleStrong',
        'undo',
      ].sort(),
    )
  })
})
