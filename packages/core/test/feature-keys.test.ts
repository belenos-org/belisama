// SPDX-License-Identifier: CECILL-C
// Feature keys (M6-T9, ADR 0009 section 3): a feature binds keys that come after the host's
// keymap, which rebinds or frees them, and before core's frame, definitions and base keys; they
// leave composition keys to the input method.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import type { Command } from 'prosemirror-state'
import { afterEach, describe, expect, it } from 'vitest'
import { ConfigurationError, type Editor, type Feature } from '../src/index.ts'
import { testWindow } from './support/dom.ts'
import { closeAll, doc, em, h, open, p, press, select, strong, text } from './support/editing.ts'

afterEach(closeAll)

const words = doc(p('one two'))

/** A command that inserts `value` at the selection. */
const insert =
  (value: string): Command =>
  (state, dispatch) => {
    dispatch?.(state.tr.insertText(value))
    return true
  }

const never: Command = () => false

const feature = (keymap: Record<string, Command>, name = 'blocks'): Feature => ({ name, keymap })

/** Presses Mod-Shift-d, the key the test feature binds. */
const duplicate = (editor: Editor) => press(editor, { key: 'd', mod: true, shift: true })

/** Without the host's keymap, the feature's key runs: the control of the tests that rebind it. */
function control(features: Feature[]): void {
  const editor = open(words, { features })
  select(editor, 'two')
  expect(duplicate(editor)).toBe(true)
  expect(editor.getJSON()).toEqual(doc(p('one !')))
}

function compose(editor: Editor, phase: 'compositionstart' | 'compositionend'): void {
  const event = new testWindow.CompositionEvent(phase, { bubbles: true })
  editor.view.dom.dispatchEvent(event as unknown as Event)
}

describe('feature keys', () => {
  it('a feature binds a key to a ProseMirror command', () => {
    const editor = open(words, { features: [feature({ 'Mod-Shift-d': insert('!') })] })
    select(editor, 'two')
    expect(duplicate(editor)).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p('one !')))
  })

  it("M6-T9-1: the host's keymap rebinds a feature's key: the host's command runs, the feature's does not", () => {
    control([feature({ 'Mod-Shift-d': insert('!') })])
    const editor = open(words, {
      features: [feature({ 'Mod-Shift-d': insert('!') })],
      keymap: { 'Mod-Shift-d': 'toggleEm' },
    })
    select(editor, 'two')
    expect(duplicate(editor)).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p('one ', text('two', em))))
  })

  it("M6-T9-1: when the host's command does not apply, the feature's does not run either", () => {
    control([feature({ 'Mod-Shift-d': insert('!') })])
    const editor = open(words, {
      features: [feature({ 'Mod-Shift-d': insert('!') })],
      keymap: { 'Mod-Shift-d': ['setHeading', 9] },
    })
    select(editor, 'two')
    expect(duplicate(editor)).toBe(false)
    expect(editor.getJSON()).toEqual(words)
  })

  it('M6-T9-2: the host frees a feature key with false: neither command runs and the browser gets the key', () => {
    control([feature({ 'Mod-Shift-d': insert('!') })])
    const editor = open(words, {
      features: [feature({ 'Mod-Shift-d': insert('!'), 'Mod-b': insert('?') })],
      keymap: { 'Mod-Shift-d': false, 'Mod-b': false },
    })
    select(editor, 'two')
    expect(duplicate(editor)).toBe(false)
    expect(press(editor, { key: 'b', mod: true })).toBe(false)
    expect(editor.getJSON()).toEqual(words)
  })

  it('M6-T9-3: a feature key does not run during a composition (isComposing, key code 229)', () => {
    const editor = open(words, { features: [feature({ 'Mod-Shift-d': insert('!') })] })
    select(editor, 'two')
    expect(press(editor, { key: 'd', mod: true, shift: true, isComposing: true })).toBe(false)
    const event = new testWindow.KeyboardEvent('keydown', {
      key: 'd',
      keyCode: 229,
      ctrlKey: true,
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    })
    expect(event.keyCode).toBe(229)
    editor.view.dom.dispatchEvent(event as unknown as Event)
    expect(event.defaultPrevented).toBe(false)
    expect(editor.getJSON()).toEqual(words)
    expect(duplicate(editor)).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p('one !')))
  })

  it('M6-T9-3: a feature key does not run while view.composing', () => {
    const editor = open(words, { features: [feature({ 'Mod-Shift-d': insert('!') })] })
    select(editor, 'two')
    compose(editor, 'compositionstart')
    expect(editor.view.composing).toBe(true)
    expect(press(editor, { key: 'd', mod: true, shift: true, isComposing: true })).toBe(false)
    // A dispatched keydown whose isComposing is false ends prosemirror-view's composition: the
    // keyboard plugin is asked directly, as by a key event that the browser does not flag.
    const event = new testWindow.KeyboardEvent('keydown', {
      key: 'd',
      ctrlKey: true,
      shiftKey: true,
    })
    const { view } = editor
    expect(
      view.someProp('handleKeyDown', (f) => f(view, event as unknown as KeyboardEvent)),
    ).toBeFalsy()
    expect(editor.view.composing).toBe(true)
    expect(editor.getJSON()).toEqual(words)
    compose(editor, 'compositionend')
    expect(editor.view.composing).toBe(false)
    expect(duplicate(editor)).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p('one !')))
  })

  it("M6-T9-4: a feature key comes before core's frame, definitions and base keys", () => {
    const editor = open(words, {
      features: [feature({ 'Mod-b': insert('B'), 'Mod-z': insert('Z'), Enter: insert('E') })],
    })
    select(editor, 'two')
    expect(press(editor, { key: 'b', mod: true })).toBe(true) // strong's definition key
    expect(editor.getJSON()).toEqual(doc(p('one B')))
    expect(press(editor, { key: 'z', mod: true })).toBe(true) // the frame's undo
    expect(press(editor, { key: 'Enter' })).toBe(true) // ProseMirror's base key
    expect(editor.getJSON()).toEqual(doc(p('one BZE')))
  })

  it("M6-T9-4: when a feature's command does not apply, core's binding of the key runs", () => {
    const editor = open(words, { features: [feature({ 'Mod-b': never, 'Mod-Alt-1': never })] })
    select(editor, 'two')
    expect(press(editor, { key: 'b', mod: true })).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p('one ', text('two', strong))))
    expect(press(editor, { key: '1', mod: true, alt: true })).toBe(true)
    expect(editor.getJSON()).toEqual(doc(h(1, 'one ', text('two', strong))))
  })

  it('features binding the same key are tried in their order: the first whose command applies runs', () => {
    const first = feature({ 'Mod-Shift-d': never, 'Mod-Shift-e': insert('1') }, 'first')
    const second = feature({ 'Mod-Shift-d': insert('2'), 'Mod-Shift-e': insert('2') }, 'second')
    const editor = open(words, { features: [first, second] })
    select(editor, 'two')
    expect(duplicate(editor)).toBe(true)
    expect(press(editor, { key: 'e', mod: true, shift: true })).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p('one 21')))
  })

  it('a key name prosemirror-keymap refuses is a ConfigurationError naming the feature and the key', () => {
    const mount = document.createElement('div')
    mount.id = 'refused'
    expect(() => open(words, { mount, features: [feature({ 'Hyper-d': insert('!') })] })).toThrow(
      ConfigurationError,
    )
    expect(() => open(words, { mount, features: [feature({ 'Hyper-d': insert('!') })] })).toThrow(
      /blocks: keymap\["Hyper-d"\]/,
    )
    const notCommand = { name: 'blocks', keymap: { 'Mod-d': 'duplicate' } } as unknown as Feature
    expect(() => open(words, { mount, features: [notCommand] })).toThrow(
      /blocks: keymap\["Mod-d"\]: give a command/,
    )
    expect(mount.childNodes.length).toBe(0)
  })

  it('a feature key does nothing to the document while read-only', () => {
    const editor = open(words, {
      features: [feature({ 'Mod-Shift-d': insert('!') })],
      editable: false,
    })
    select(editor, 'two')
    duplicate(editor)
    expect(editor.getJSON()).toEqual(words)
  })
})
