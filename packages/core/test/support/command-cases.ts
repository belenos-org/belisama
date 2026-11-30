// SPDX-License-Identifier: CECILL-C
// The commands of the base schema with fixtures where each applies and where it does not; shared
// by the command tests (FR-C1) and the composition tests (FR-I1).
import type { Editor, NodeJSON } from '../../src/index.ts'
import {
  br,
  code,
  doc,
  em,
  h,
  hr,
  type Keys,
  li,
  link,
  ol,
  p,
  quote,
  select,
  selectNode,
  strong,
  text,
  ul,
} from './editing.ts'

export type Case = {
  command: string
  args?: unknown[]
  before: NodeJSON
  /** Sets the selection; the default leaves the caret at the start. */
  at?: (editor: Editor) => void
  after: NodeJSON
}

export type Refusal = Omit<Case, 'after'>

const word = (needle: string) => (editor: Editor) => select(editor, needle)
const caret =
  (needle: string, offset = 0) =>
  (editor: Editor) =>
    select(editor, needle, offset)
const onRule = (editor: Editor) => selectNode(editor, 'horizontal_rule')

export const APPLIES: Case[] = [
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
  {
    command: 'toggleBlockquote',
    before: doc(quote(ul(li(p('Item'))))),
    after: doc(ul(li(p('Item')))),
  },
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
  {
    command: 'setLink',
    args: ['https://example.org/'],
    before: doc(p('a link')),
    at: word('link'),
    after: doc(p('a ', text('link', link('https://example.org/')))),
  },
  {
    command: 'unsetLink',
    before: doc(p('a ', text('link', link('/x')))),
    at: word('link'),
    after: doc(p('a link')),
  },
]

export const REFUSED: Refusal[] = [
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
  {
    command: 'setLink',
    args: ['https://example.org/'],
    before: doc(p('no selection')),
    at: caret('selection', 2),
  },
  { command: 'setLink', args: ['javascript:alert(1)'], before: doc(p('a link')), at: word('link') },
  { command: 'unsetLink', before: doc(p('no link here')), at: word('link') },
  { command: 'undo', before: doc(p('Nothing to undo')) },
  { command: 'redo', before: doc(p('Nothing to redo')) },
]

export type KeyCase = {
  keys: Keys
  before: NodeJSON
  at?: (editor: Editor) => void
  after: NodeJSON
}

/** The keymap table of the package README, row by row. */
export const KEYMAP: KeyCase[] = [
  {
    keys: { key: 'b', mod: true },
    before: doc(p('make bold')),
    at: word('bold'),
    after: doc(p('make ', text('bold', strong))),
  },
  {
    keys: { key: 'i', mod: true },
    before: doc(p('an aside')),
    at: word('aside'),
    after: doc(p('an ', text('aside', em))),
  },
  {
    keys: { key: 'e', mod: true },
    before: doc(p('call f()')),
    at: word('f()'),
    after: doc(p('call ', text('f()', code))),
  },
  { keys: { key: '0', mod: true, alt: true }, before: doc(h(1, 'Title')), after: doc(p('Title')) },
  { keys: { key: '1', mod: true, alt: true }, before: doc(p('Title')), after: doc(h(1, 'Title')) },
  { keys: { key: '2', mod: true, alt: true }, before: doc(p('Title')), after: doc(h(2, 'Title')) },
  { keys: { key: '3', mod: true, alt: true }, before: doc(p('Title')), after: doc(h(3, 'Title')) },
  {
    keys: { key: '8', mod: true, shift: true },
    before: doc(p('Item')),
    after: doc(ul(li(p('Item')))),
  },
  {
    keys: { key: '7', mod: true, shift: true },
    before: doc(p('Item')),
    after: doc(ol(li(p('Item')))),
  },
  {
    keys: { key: 'b', mod: true, shift: true },
    before: doc(p('Said')),
    after: doc(quote(p('Said'))),
  },
  {
    keys: { key: 'Enter', shift: true },
    before: doc(p('LineNext')),
    at: caret('LineNext', 4),
    after: doc(p('Line', br, 'Next')),
  },
  {
    keys: { key: 'Enter', mod: true },
    before: doc(p('LineNext')),
    at: caret('LineNext', 4),
    after: doc(p('Line', br, 'Next')),
  },
  {
    keys: { key: 'Enter' },
    before: doc(ul(li(p('OneTwo')))),
    at: caret('OneTwo', 3),
    after: doc(ul(li(p('One')), li(p('Two')))),
  },
  {
    keys: { key: 'Tab' },
    before: doc(ul(li(p('One')), li(p('Two')))),
    at: caret('Two'),
    after: doc(ul(li(p('One'), ul(li(p('Two')))))),
  },
  {
    keys: { key: 'Tab', shift: true },
    before: doc(ul(li(p('One'), ul(li(p('Two')))))),
    at: caret('Two'),
    after: doc(ul(li(p('One')), li(p('Two')))),
  },
]
