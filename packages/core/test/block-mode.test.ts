// SPDX-License-Identifier: CECILL-C
// Block mode and the default block keys, M6-T12 (ADR 0009, section 3): Escape marks the block of
// the caret without changing the selection; any input, composition, paste, click, foreign
// selection change, blur or Escape ends it, and the ending key then acts as without block mode.
// Mod-Shift-arrows and Delete act on the block only in block mode; Mod-Shift-d always.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { NodeSelection, TextSelection } from 'prosemirror-state'
import { afterEach, describe, expect, it } from 'vitest'
import { blockActionsFeature } from '../src/block-actions.ts'
import {
  defaultStrings,
  type Editor,
  type EditorOptions,
  isBlockMode,
  type KeyBinding,
  type NodeJSON,
} from '../src/index.ts'
import { testWindow } from './support/dom.ts'
import {
  closeAll,
  doc,
  hr,
  type Keys,
  li,
  open,
  p,
  press,
  select,
  type,
  ul,
} from './support/editing.ts'
import { compose } from './support/suggestions.ts'

afterEach(closeAll)

const SELECTED = 'belisama-block-selected'

function editorWith(
  content: NodeJSON,
  options: Partial<EditorOptions> & { keys?: false } = {},
): { editor: Editor; said: string[] } {
  const said: string[] = []
  const { keys, ...rest } = options
  const editor = open(content, {
    features: [blockActionsFeature(keys === false ? { keys } : {})],
    onAnnounce: (text) => said.push(text),
    ...rest,
  })
  return { editor, said }
}
const four = () => doc(p('Alpha'), p('Bravo'), p('Charlie'), p('Delta'))
const texts = (editor: Editor) => {
  const out: string[] = []
  editor.view.state.doc.forEach((child) => {
    out.push(child.textContent)
  })
  return out
}
/** The indices of the top-level blocks whose DOM carries block mode's class. */
const marked = (editor: Editor) =>
  [...editor.view.dom.children].flatMap((child, index) =>
    child.classList.contains(SELECTED) ? [index] : [],
  )
const ESCAPE: Keys = { key: 'Escape' }
const UP: Keys = { key: 'ArrowUp', mod: true, shift: true }
const DOWN: Keys = { key: 'ArrowDown', mod: true, shift: true }
const DUPLICATE: Keys = { key: 'd', mod: true, shift: true }
const DELETE: Keys = { key: 'Delete' }
const BACKSPACE: Keys = { key: 'Backspace' }
const domEvent = (editor: Editor, name: string, Kind: typeof Event = testWindow.Event as never) =>
  editor.view.dom.dispatchEvent(new Kind(name, { bubbles: true, cancelable: true }) as Event)

/** An editor in block mode on Bravo, the caret at Bravo's third character. */
function inBlockMode(options: Parameters<typeof editorWith>[1] = {}) {
  const opened = editorWith(four(), options)
  select(opened.editor, 'Bravo', 2)
  expect(press(opened.editor, ESCAPE)).toBe(true)
  expect(marked(opened.editor)).toEqual([1])
  opened.said.length = 0
  return opened
}

describe('M6-T12-1: Escape enters block mode', () => {
  it('M6-T12-1: Escape marks the block of the caret, leaves the selection alone and announces it', () => {
    const { editor, said } = editorWith(four())
    select(editor, 'Bravo', 2)
    const before = editor.view.state.selection
    expect(press(editor, ESCAPE)).toBe(true)
    expect(editor.view.state.selection.eq(before)).toBe(true)
    expect(marked(editor)).toEqual([1])
    expect(said).toEqual(['Block 2 of 4 selected'])
    expect(editor.getJSON()).toEqual(four())
    // Not an undo step.
    expect(editor.can('undo')).toBe(false)
  })

  it('M6-T12-1: with the slash menu open, Escape closes the menu and does not enter block mode', () => {
    const { editor } = editorWith(doc(p('Alpha'), p()))
    editor.view.focus()
    const end = editor.view.state.doc.content.size - 1
    editor.view.dispatch(
      editor.view.state.tr.setSelection(TextSelection.create(editor.view.state.doc, end)),
    )
    type(editor, '/')
    expect(editor.menu.state().open).toBe(true)
    expect(press(editor, ESCAPE)).toBe(true)
    expect(editor.menu.state().open).toBe(false)
    expect(marked(editor)).toEqual([])
  })

  it('M6-T12-1: on an atom block, the node selection stays and the block is marked', () => {
    const { editor, said } = editorWith(doc(p('Alpha'), hr, p('Charlie')))
    editor.view.dispatch(
      editor.view.state.tr.setSelection(NodeSelection.create(editor.view.state.doc, 7)),
    )
    expect(press(editor, ESCAPE)).toBe(true)
    expect(editor.view.state.selection).toBeInstanceOf(NodeSelection)
    expect(editor.view.state.selection.from).toBe(7)
    expect(marked(editor)).toEqual([1])
    expect(said).toEqual(['Block 2 of 3 selected'])
  })

  it('M6-T12-1: in read-only, Escape does not enter block mode', () => {
    const { editor, said } = editorWith(four(), { editable: false })
    select(editor, 'Bravo', 2)
    expect(press(editor, ESCAPE)).toBe(false)
    expect(marked(editor)).toEqual([])
    expect(said).toEqual([])
  })

  it('M6-T12-1: in read-only, Escape is never consumed, so that a dialog around the editor gets it', () => {
    const { editor } = inBlockMode()
    editor.setEditable(false)
    expect(press(editor, ESCAPE)).toBe(false)
  })
})

describe('M6-T12-2: block mode ends, and the ending key acts as usual', () => {
  it('M6-T12-2: Escape in block mode ends it and announces the release', () => {
    const { editor, said } = inBlockMode()
    expect(press(editor, ESCAPE)).toBe(true)
    expect(marked(editor)).toEqual([])
    expect(said).toEqual(['Block released'])
    expect(editor.getJSON()).toEqual(four())
  })

  it('M6-T12-2: typed text ends it and goes at the caret, replacing nothing', () => {
    const { editor, said } = inBlockMode()
    type(editor, 'x')
    expect(marked(editor)).toEqual([])
    expect(texts(editor)).toEqual(['Alpha', 'Brxavo', 'Charlie', 'Delta'])
    expect(said).toEqual(['Block released'])
  })

  it('M6-T12-2: Enter ends it, then splits the paragraph at the caret', () => {
    const { editor } = inBlockMode()
    expect(press(editor, { key: 'Enter' })).toBe(true)
    expect(marked(editor)).toEqual([])
    expect(texts(editor)).toEqual(['Alpha', 'Br', 'avo', 'Charlie', 'Delta'])
  })

  it('M6-T12-2: an arrow ends it and is left to the caret', () => {
    for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End']) {
      const { editor, said } = inBlockMode()
      press(editor, { key })
      expect([key, marked(editor)]).toEqual([key, []])
      expect([key, said]).toEqual([key, ['Block released']])
      closeAll()
    }
  })

  it('M6-T12-2: a paste ends it and pastes at the caret, replacing nothing', () => {
    const { editor } = inBlockMode()
    domEvent(editor, 'paste')
    expect(marked(editor)).toEqual([])
    select(editor, 'Bravo', 2)
    press(editor, ESCAPE)
    editor.view.pasteText('x')
    expect(marked(editor)).toEqual([])
    expect(texts(editor)).toEqual(['Alpha', 'Brxavo', 'Charlie', 'Delta'])
  })

  it('M6-T12-2: a click, a blur and a selection change made elsewhere end it', () => {
    const { editor } = inBlockMode()
    domEvent(editor, 'mousedown', testWindow.MouseEvent as never)
    expect(marked(editor)).toEqual([])
    select(editor, 'Bravo', 2)
    press(editor, ESCAPE)
    domEvent(editor, 'blur', testWindow.FocusEvent as never)
    expect(marked(editor)).toEqual([])
    select(editor, 'Bravo', 2)
    press(editor, ESCAPE)
    expect(marked(editor)).toEqual([1])
    select(editor, 'Delta', 0)
    expect(marked(editor)).toEqual([])
    expect(editor.getJSON()).toEqual(four())
  })

  it('M6-T12-2: block mode survives a move and follows its block', () => {
    const { editor, said } = inBlockMode()
    press(editor, UP)
    expect(marked(editor)).toEqual([0])
    expect(said).toEqual(['Moved to position 1 of 4'])
  })
})

describe('M6-T12-3: compositions', () => {
  it('M6-T12-3: compositionstart ends block mode without changing the document; the composed text goes at the caret', () => {
    const { editor, said } = inBlockMode()
    compose(editor, 'compositionstart')
    expect(marked(editor)).toEqual([])
    expect(editor.getJSON()).toEqual(four())
    expect(said).toEqual(['Block released'])
    // A block key during the composition is the input method's.
    expect(press(editor, { ...UP, isComposing: true })).toBe(false)
    expect(press(editor, { ...DELETE, isComposing: true })).toBe(false)
    editor.view.dispatch(editor.view.state.tr.insertText('é'))
    compose(editor, 'compositionend')
    expect(texts(editor)).toEqual(['Alpha', 'Bréavo', 'Charlie', 'Delta'])
  })
  it('M6-T12-3: a key flagged as composing is the input method’s: it does not end block mode', () => {
    const { editor, said } = inBlockMode()
    expect(press(editor, { key: 'ArrowLeft', isComposing: true })).toBe(false)
    expect(press(editor, { key: 'Enter', isComposing: true })).toBe(false)
    expect(marked(editor)).toEqual([1])
    expect(said).toEqual([])
  })
})

describe('M6-T12-4: Mod-Shift-arrows', () => {
  it('M6-T12-4: with a caret, Mod-Shift-arrows are left to the browser and move nothing', () => {
    const { editor, said } = editorWith(four())
    select(editor, 'Bravo', 2)
    expect(press(editor, UP)).toBe(false)
    expect(press(editor, DOWN)).toBe(false)
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta'])
    expect(said).toEqual([])
  })

  it('M6-T12-4: in block mode they move the block; at an edge the refusal is announced and the key kept', () => {
    const { editor, said } = inBlockMode()
    expect(press(editor, DOWN)).toBe(true)
    expect(press(editor, DOWN)).toBe(true)
    expect(texts(editor)).toEqual(['Alpha', 'Charlie', 'Delta', 'Bravo'])
    expect(press(editor, DOWN)).toBe(true)
    expect(texts(editor)).toEqual(['Alpha', 'Charlie', 'Delta', 'Bravo'])
    expect(marked(editor)).toEqual([3])
    expect(press(editor, UP)).toBe(true)
    expect(texts(editor)).toEqual(['Alpha', 'Charlie', 'Bravo', 'Delta'])
    expect(said).toEqual([
      'Moved to position 3 of 4',
      'Moved to position 4 of 4',
      'Already the last block',
      'Moved to position 3 of 4',
    ])
  })

  it('M6-T12-4: Mod-Shift-d duplicates the block with or without block mode', () => {
    const { editor } = editorWith(four())
    select(editor, 'Bravo', 2)
    expect(press(editor, DUPLICATE)).toBe(true)
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Bravo', 'Charlie', 'Delta'])
    press(editor, ESCAPE)
    expect(press(editor, DUPLICATE)).toBe(true)
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Bravo', 'Bravo', 'Charlie', 'Delta'])
    expect(marked(editor)).toEqual([3])
  })
})

describe('M6-T12-5: Delete and Backspace', () => {
  it('M6-T12-5: with a selection, Delete and Backspace keep their text meaning', () => {
    const { editor } = editorWith(four())
    select(editor, 'rav')
    expect(press(editor, BACKSPACE)).toBe(true)
    expect(texts(editor)).toEqual(['Alpha', 'Bo', 'Charlie', 'Delta'])
    select(editor, 'harl')
    expect(press(editor, DELETE)).toBe(true)
    expect(texts(editor)).toEqual(['Alpha', 'Bo', 'Cie', 'Delta'])
  })

  it('M6-T12-5: in block mode, Delete and Backspace delete the block', () => {
    for (const key of [DELETE, BACKSPACE]) {
      const { editor, said } = inBlockMode()
      expect(press(editor, key)).toBe(true)
      expect(texts(editor)).toEqual(['Alpha', 'Charlie', 'Delta'])
      expect(marked(editor)).toEqual([])
      expect(said).toEqual(['Block deleted, 3 blocks left'])
      closeAll()
    }
  })

  it('M6-T12-5: in block mode, a protected block is not deleted, the refusal is announced, and the key deletes no text either', () => {
    const said: string[] = []
    const guarded = open(four(), {
      features: [blockActionsFeature({ movable: (node) => node.textContent !== 'Bravo' })],
      onAnnounce: (text) => said.push(text),
    })
    select(guarded, 'Bravo', 2)
    press(guarded, ESCAPE)
    expect(press(guarded, DELETE)).toBe(true)
    expect(texts(guarded)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta'])
    expect(marked(guarded)).toEqual([1])
    expect(press(guarded, BACKSPACE)).toBe(true)
    expect(texts(guarded)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta'])
    expect(said).toEqual([
      'Block 2 of 4 selected',
      'This block cannot be changed',
      'This block cannot be changed',
    ])
    expect(defaultStrings.blockProtected()).toBe('This block cannot be changed')
    said.length = 0
    expect(guarded.run('deleteBlock')).toBe('refused') // editor.run announces no refusal
    expect(said).toEqual([])
  })
})

describe('M6-T12-6: keys: false and the host keymap', () => {
  const ALL: Array<[string, Keys]> = [
    ['Escape', ESCAPE],
    ['Mod-Shift-ArrowUp', UP],
    ['Mod-Shift-ArrowDown', DOWN],
    ['Mod-Shift-d', DUPLICATE],
    ['Delete', DELETE],
    ['Backspace', BACKSPACE],
  ]

  it('M6-T12-6: keys: false binds none of the keys; the commands stay', () => {
    const { editor, said } = editorWith(four(), { keys: false })
    select(editor, 'Bravo', 2)
    for (const [name, key] of ALL) {
      expect([name, press(editor, key)]).toEqual([name, false])
    }
    expect(marked(editor)).toEqual([])
    expect(editor.run('selectBlock')).toBe('done')
    for (const [name, key] of ALL.slice(1)) {
      expect([name, press(editor, key)]).toEqual([name, false])
    }
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta'])
    expect(said).toEqual(['Block 2 of 4 selected'])
  })

  it('M6-T12-6: the host frees each key: nothing runs and the browser gets it', () => {
    for (const [name, key] of ALL) {
      const keymap: Record<string, KeyBinding> = { [name]: false }
      const { editor } = editorWith(four(), { keymap })
      select(editor, 'Bravo', 2)
      if (name !== 'Escape') editor.run('selectBlock')
      expect([name, press(editor, key)]).toEqual([name, false])
      expect([name, texts(editor)]).toEqual([name, ['Alpha', 'Bravo', 'Charlie', 'Delta']])
      if (name === 'Escape') expect(marked(editor)).toEqual([])
      closeAll()
    }
  })

  it('M6-T12-6: the host rebinds each key: its command runs, the feature’s does not', () => {
    for (const [name, key] of ALL) {
      const keymap: Record<string, KeyBinding> = { [name]: ['setHeading', 2] }
      const { editor } = editorWith(four(), { keymap })
      select(editor, 'Bravo', 2)
      if (name !== 'Escape') editor.run('selectBlock')
      expect([name, press(editor, key)]).toEqual([name, true])
      expect([name, texts(editor)]).toEqual([name, ['Alpha', 'Bravo', 'Charlie', 'Delta']])
      expect([name, editor.view.state.doc.child(1).type.name]).toEqual([name, 'heading'])
      if (name === 'Escape') expect(marked(editor)).toEqual([])
      closeAll()
    }
  })
})

describe('M6-T21: block mode lets Tab through (ADR 0010, section 2.5)', () => {
  const list = () => doc(ul(li(p('Alpha')), li(p('Bravo'))), p('Charlie'))

  it('isBlockMode tells whether block mode is on', () => {
    const { editor } = editorWith(list())
    select(editor, 'Bravo', 2)
    expect(isBlockMode(editor.view.state)).toBe(false)
    press(editor, ESCAPE)
    expect(isBlockMode(editor.view.state)).toBe(true)
    press(editor, ESCAPE)
    expect(isBlockMode(editor.view.state)).toBe(false)
  })

  it('isBlockMode is false without the block-actions feature', () => {
    expect(isBlockMode(open(list()).view.state)).toBe(false)
  })

  it('in block mode, Tab and Shift-Tab in a list item are not handled and change nothing', () => {
    for (const keys of [{ key: 'Tab' }, { key: 'Tab', shift: true }] as Keys[]) {
      const { editor } = editorWith(list())
      select(editor, 'Bravo', 2)
      // Out of block mode, Tab sinks the item: it is handled.
      if (!keys.shift) {
        expect(press(editor, keys)).toBe(true)
        editor.run('undo')
        select(editor, 'Bravo', 2)
      }
      press(editor, ESCAPE)
      const before = JSON.stringify(editor.getJSON())
      expect(press(editor, keys), JSON.stringify(keys)).toBe(false)
      expect(JSON.stringify(editor.getJSON())).toBe(before)
      closeAll()
    }
  })

  it('a key the host binds to Tab still wins in block mode', () => {
    const { editor } = editorWith(list(), { keymap: { Tab: 'sinkListItem' } })
    select(editor, 'Bravo', 2)
    press(editor, ESCAPE)
    expect(press(editor, { key: 'Tab' })).toBe(true)
  })
})
