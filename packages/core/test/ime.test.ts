// SPDX-License-Identifier: CECILL-C
// IME safety of the base schema (AGENTS.md principle 9; M1-T6): every command is queued during a
// composition, keys flagged `isComposing` are ignored and input rules decline.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { afterEach, describe, expect, it } from 'vitest'
import type { Editor } from '../src/index.ts'
import { APPLIES, KEYMAP } from './support/command-cases.ts'
import { testWindow } from './support/dom.ts'
import { caretAtStart, closeAll, doc, h, open, p, press, type } from './support/editing.ts'
import { testBlock } from './support/test-block.ts'

afterEach(closeAll)

function compose(editor: Editor, phase: 'compositionstart' | 'compositionend'): void {
  const event = new testWindow.CompositionEvent(phase, { bubbles: true })
  editor.view.dom.dispatchEvent(event as unknown as Event)
}

/** Counts every state change: dispatched transactions and replaced states. */
function countStateChanges(editor: Editor): { readonly count: number } {
  const counter = { count: 0 }
  const { view } = editor
  const dispatch = view.dispatch.bind(view)
  const updateState = view.updateState.bind(view)
  view.dispatch = (transaction) => {
    counter.count++
    dispatch(transaction)
  }
  view.updateState = (state) => {
    counter.count++
    updateState(state)
  }
  return counter
}

const settle = async () => {
  for (let i = 0; i < 3; i++) await Promise.resolve()
}

describe('during a composition', () => {
  it('FR-I1: every command of the base schema and a block command are queued, then run', async () => {
    const cases = [
      ...APPLIES,
      {
        command: 'insertTestBlock',
        args: [{ title: 'Queued' }],
        before: doc(p('x')),
        after: doc({ type: 'test_block', attrs: { title: 'Queued', tone: 'plain' } }, p('x')),
      },
    ]
    for (const { command, args = [], before, at = caretAtStart, after } of cases) {
      const editor = open(before, { extensions: [testBlock] })
      at(editor)
      compose(editor, 'compositionstart')
      const changes = countStateChanges(editor)
      expect(editor.run(command, ...args), command).toBe('queued')
      expect(changes.count, command).toBe(0)
      expect(editor.getJSON(), command).toEqual(before)
      compose(editor, 'compositionend')
      await settle()
      expect(editor.getJSON(), command).toEqual(after)
    }
  })

  it('FR-I2: every documented key is ignored when flagged isComposing', () => {
    for (const { keys, before, at = caretAtStart } of KEYMAP) {
      const editor = open(before)
      at(editor)
      const changes = countStateChanges(editor)
      expect(press(editor, { ...keys, isComposing: true }), JSON.stringify(keys)).toBe(false)
      expect(changes.count, JSON.stringify(keys)).toBe(0)
      expect(editor.getJSON(), JSON.stringify(keys)).toEqual(before)
    }
  })

  it('FR-I2: input rules decline while composing, leaving the composed text to the browser', () => {
    for (const trigger of ['# ', '- ', '1. ', '> ', '---', '**bold**', '`code`']) {
      const editor = open(doc(p()))
      compose(editor, 'compositionstart')
      type(editor, trigger)
      expect(editor.getJSON(), trigger).toEqual(doc(p(trigger)))
    }
  })

  // prosemirror-inputrules runs its rules once more after `compositionend`, in a `setTimeout`, and
  // `run` declines while `view.composing`; prosemirror-view sets `composing` synchronously on
  // `compositionstart`. A second composition starting before that task runs is therefore safe.
  it('FR-I2: the input rules run after compositionend, unless a second composition has started', async () => {
    const task = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
    const control = open(doc(p()))
    compose(control, 'compositionstart')
    type(control, '# ')
    compose(control, 'compositionend')
    expect(control.getJSON()).toEqual(doc(p('# ')))
    await task()
    expect(control.getJSON()).toEqual(doc(h(1)))

    const editor = open(doc(p()))
    compose(editor, 'compositionstart')
    type(editor, '# ')
    compose(editor, 'compositionend')
    compose(editor, 'compositionstart')
    await task()
    expect(editor.view.composing).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p('# ')))
    compose(editor, 'compositionend')
    await task()
    expect(editor.getJSON()).toEqual(doc(h(1)))
  })
})
