// SPDX-License-Identifier: CECILL-C
// The host's keymap (M6-T7): `keymap` binds keys to commands by name, with arguments, before
// core's own keys, or removes core's binding of a key with `false`, leaving the key to the
// browser and the host. Unknown command names and key names are configuration errors.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { afterEach, describe, expect, it } from 'vitest'
import { ConfigurationError, createEditor, type Feature } from '../src/index.ts'
import { closeAll, doc, em, h, open, p, press, select, text } from './support/editing.ts'

afterEach(closeAll)

const words = doc(p('one two'))

describe('the keymap option', () => {
  it('binds a free key to a command by name', () => {
    const editor = open(words, { keymap: { 'Mod-u': 'toggleEm' } })
    select(editor, 'two')
    expect(press(editor, { key: 'u', mod: true })).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p('one ', text('two', em))))
  })

  it('binds a key to a command with arguments', () => {
    const editor = open(words, { keymap: { 'Mod-Shift-h': ['setHeading', 2] } })
    select(editor, 'two')
    // happy-dom has no key codes: the key name stays lower case, as the existing key tests do.
    expect(press(editor, { key: 'h', mod: true, shift: true })).toBe(true)
    expect(editor.getJSON()).toEqual(doc(h(2, 'one two')))
  })

  it("runs before core's own binding of the same key", () => {
    const editor = open(words, { keymap: { 'Mod-b': 'toggleEm' } })
    select(editor, 'two')
    press(editor, { key: 'b', mod: true })
    expect(editor.getJSON()).toEqual(doc(p('one ', text('two', em))))
  })

  it("replaces core's binding: when the host's command does not apply, core's does not run either", () => {
    const editor = open(words, { keymap: { 'Mod-b': ['setHeading', 9] } })
    select(editor, 'two')
    expect(press(editor, { key: 'b', mod: true })).toBe(false)
    expect(editor.getJSON()).toEqual(words)
  })

  it("with false, removes core's binding and leaves the key to the browser; other keys stay", () => {
    const editor = open(words, { keymap: { 'Mod-b': false, Enter: false } })
    select(editor, 'two')
    expect(press(editor, { key: 'b', mod: true })).toBe(false)
    expect(press(editor, { key: 'Enter' })).toBe(false)
    expect(editor.getJSON()).toEqual(words)
    expect(press(editor, { key: 'i', mod: true })).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p('one ', text('two', em))))
  })

  it("binds a feature's command", () => {
    const feature: Feature = {
      name: 'host',
      commands: {
        shout: () => (state, dispatch) => {
          dispatch?.(state.tr.insertText('!'))
          return true
        },
      },
    }
    const editor = open(words, { features: [feature], keymap: { 'Mod-Alt-s': 'shout' } })
    select(editor, 'two')
    expect(press(editor, { key: 's', mod: true, alt: true })).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p('one !')))
  })

  it('leaves its keys to the input method during a composition', () => {
    const editor = open(words, { keymap: { 'Mod-u': 'toggleEm' } })
    select(editor, 'two')
    expect(press(editor, { key: 'u', mod: true, isComposing: true })).toBe(false)
    expect(editor.getJSON()).toEqual(words)
  })

  it('does nothing while read-only', () => {
    const editor = open(words, { keymap: { 'Mod-u': 'toggleEm' }, editable: false })
    select(editor, 'two')
    expect(press(editor, { key: 'u', mod: true })).toBe(false)
    expect(editor.getJSON()).toEqual(words)
  })
})

describe('keymap errors', () => {
  const refused = (keymap: unknown) => {
    const mount = document.createElement('div')
    mount.id = 'article'
    let error: unknown
    try {
      createEditor({ mount, keymap: keymap as Record<string, string> })
    } catch (caught) {
      error = caught
    }
    expect(error).toBeInstanceOf(ConfigurationError)
    expect(mount.childNodes.length).toBe(0)
    return (error as Error).message
  }

  it('refuses an unknown command name, naming the key and the name', () => {
    expect(refused({ 'Mod-u': 'toggleUnderline' })).toBe(
      'keymap["Mod-u"]: no command is named "toggleUnderline"',
    )
    expect(refused({ 'Mod-u': ['setHeadings', 2] })).toBe(
      'keymap["Mod-u"]: no command is named "setHeadings"',
    )
  })

  it('refuses a key name that prosemirror-keymap does not know', () => {
    expect(refused({ 'Hyper-u': 'toggleEm' })).toMatch(/^keymap\["Hyper-u"\]: /)
  })

  it('refuses a binding that is not a name, a name with arguments, or false', () => {
    for (const binding of [true, 1, null, [], [1], { name: 'toggleEm' }]) {
      expect(refused({ 'Mod-u': binding })).toBe(
        'keymap["Mod-u"]: give a command name, [name, ...args] or false',
      )
    }
  })
})
