// SPDX-License-Identifier: CECILL-C
// The commands of the base schema (M1-T6, FR-C1): each one where it applies, with one undo step
// and redo, then where it does not, with no transaction.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { afterEach, describe, expect, it } from 'vitest'
import { baseDefinitions, ConfigurationError } from '../src/index.ts'
import { APPLIES, REFUSED, type Refusal } from './support/command-cases.ts'
import { caretAtStart, closeAll, countDispatches, doc, open, p, select } from './support/editing.ts'

afterEach(closeAll)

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
    const covered = new Set(APPLIES.map((c) => c.command))
    const registered = baseDefinitions().flatMap((d) => Object.keys(d.commands ?? {}))
    expect([...covered].sort()).toEqual([...registered].sort())
    // Every command but the rule's insertion has a refusing fixture; undo and redo are the frame's.
    const refused = new Set(REFUSED.map((c) => c.command))
    expect([...refused].sort()).toEqual(
      [...registered.filter((name) => name !== 'insertHorizontalRule'), 'undo', 'redo'].sort(),
    )
  })
})

describe('FR-A3: editor.can', () => {
  it('FR-A3: tells whether run would apply now, without changing the document or the history', () => {
    const editor = open(doc(p('Hello')))
    let changes = 0
    const watched = open(doc(p('Hello')), { onChange: () => changes++ })
    expect(editor.can('undo')).toBe(false)
    expect(editor.can('toggleStrong')).toBe(true)
    select(editor, 'Hello')
    expect(editor.can('setHeading', 2)).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p('Hello')))
    expect(editor.run('setHeading', 2)).toBe('done')
    expect(editor.can('undo')).toBe(true)
    expect(editor.can('redo')).toBe(false)
    expect(editor.can('setHeading', 99)).toBe(false)
    expect(() => editor.can('noSuchCommand')).toThrow(ConfigurationError)
    expect(watched.can('toggleStrong')).toBe(true)
    expect(changes).toBe(0)
  })
})
