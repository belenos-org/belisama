// SPDX-License-Identifier: CECILL-C
// Block commands, M6-T11 (ADR 0009, sections 1 and 2): select, move, duplicate and delete the
// top-level block of the selection or of block mode, one undo step each, through the composition
// guard, refused in read-only and for a block the host protects, and announced.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import type { Node } from 'prosemirror-model'
import { type Command, NodeSelection, TextSelection } from 'prosemirror-state'
import { afterEach, describe, expect, it } from 'vitest'
import { blockActions, blockActionsFeature } from '../src/block-actions.ts'
import {
  ConfigurationError,
  defaultStrings,
  defineNode,
  type Editor,
  type EditorOptions,
  type NodeJSON,
} from '../src/index.ts'
import { closeAll, doc, find, h, li, open, p, press, select, type, ul } from './support/editing.ts'
import { compose, settle } from './support/suggestions.ts'

afterEach(closeAll)

type Movable = (node: Node) => boolean
function editorWith(
  content: NodeJSON,
  options: Partial<EditorOptions> & { movable?: Movable } = {},
): { editor: Editor; said: string[] } {
  const said: string[] = []
  const { movable, ...rest } = options
  const editor = open(content, {
    features: [blockActionsFeature(movable ? { movable } : undefined)],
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
const head = (editor: Editor) => editor.view.state.selection.head
/** A command of the feature, called as a key binding calls it: with `dispatch` and the view. */
const direct = (editor: Editor, name: string, ...args: unknown[]): boolean => {
  const factory = blockActionsFeature().commands?.[name] as (...a: unknown[]) => Command
  const { view } = editor
  return factory(...args)(view.state, view.dispatch, view)
}
const NAMES = ['moveBlockUp', 'moveBlockDown', 'duplicateBlock', 'deleteBlock', 'selectBlock']

describe('M6-T11-1: the block of a command', () => {
  it('M6-T11-1: moveBlockUp and moveBlockDown swap the top-level block of the selection head with its sibling', () => {
    const { editor } = editorWith(four())
    select(editor, 'Bravo', 2)
    expect(editor.run('moveBlockUp')).toBe('done')
    expect(texts(editor)).toEqual(['Bravo', 'Alpha', 'Charlie', 'Delta'])
    expect(head(editor)).toBe(find(editor, 'Bravo') + 2) // the caret keeps its offset
    expect(editor.run('moveBlockDown')).toBe('done')
    expect(editor.run('moveBlockDown')).toBe('done')
    expect(texts(editor)).toEqual(['Alpha', 'Charlie', 'Bravo', 'Delta'])
    expect(head(editor)).toBe(find(editor, 'Bravo') + 2)
  })

  it('M6-T11-1: a list moves whole when the caret is in one of its items', () => {
    const { editor } = editorWith(doc(p('Alpha'), ul(li(p('one')), li(p('two'))), p('Delta')))
    select(editor, 'two', 1)
    expect(editor.run('moveBlockUp')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(ul(li(p('one')), li(p('two'))), p('Alpha'), p('Delta')))
    expect(head(editor)).toBe(find(editor, 'two') + 1)
  })

  it('M6-T11-1: moves are refused at the edges, and can is false there', () => {
    const { editor } = editorWith(four())
    select(editor, 'Alpha', 0)
    expect(editor.can('moveBlockUp')).toBe(false)
    expect(editor.run('moveBlockUp')).toBe('refused')
    select(editor, 'Delta', 0)
    expect(editor.can('moveBlockDown')).toBe(false)
    expect(editor.run('moveBlockDown')).toBe('refused')
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta'])
  })

  it('M6-T11-1: every command is refused in read-only, run, checked or bound to a key', () => {
    const { editor } = editorWith(four(), { editable: false })
    select(editor, 'Bravo', 0)
    for (const name of NAMES) {
      expect([name, editor.can(name)]).toEqual([name, false])
      expect([name, editor.run(name)]).toEqual([name, 'refused'])
      expect([name, direct(editor, name)]).toEqual([name, false])
    }
    expect(editor.can('moveBlockTo', 3)).toBe(false)
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta'])
  })

  it('M6-T11-1: a block that movable() rejects is neither moved, duplicated nor deleted; others move across it', () => {
    const movable = (node: Node) => node.type.name !== 'heading'
    const { editor } = editorWith(doc(p('Alpha'), h(1, 'Title'), p('Charlie')), { movable })
    select(editor, 'Title', 0)
    for (const name of ['moveBlockUp', 'moveBlockDown', 'duplicateBlock', 'deleteBlock']) {
      expect([name, editor.run(name)]).toEqual([name, 'refused'])
    }
    expect(editor.run('moveBlockTo', 0)).toBe('refused')
    select(editor, 'Alpha', 0)
    expect(editor.run('moveBlockDown')).toBe('done')
    expect(texts(editor)).toEqual(['Title', 'Alpha', 'Charlie'])
  })

  it('M6-T11-1: in block mode the commands act on block mode’s block, not on the caret’s', () => {
    const { editor } = editorWith(four())
    select(editor, 'Alpha', 1)
    expect(editor.run('selectBlock', 2)).toBe('done')
    expect(head(editor)).toBe(find(editor, 'Alpha') + 1) // the selection is not changed
    expect(editor.run('moveBlockUp')).toBe('done')
    expect(texts(editor)).toEqual(['Alpha', 'Charlie', 'Bravo', 'Delta'])
    expect(head(editor)).toBe(find(editor, 'Alpha') + 1)
    expect(editor.run('moveBlockUp')).toBe('done') // block mode followed the block
    expect(texts(editor)).toEqual(['Charlie', 'Alpha', 'Bravo', 'Delta'])
    // A selection change made by someone else ends block mode: the caret's block acts again.
    select(editor, 'Delta', 0)
    expect(editor.run('moveBlockUp')).toBe('done')
    expect(texts(editor)).toEqual(['Charlie', 'Alpha', 'Delta', 'Bravo'])
  })

  it('M6-T11-1: selectBlock refuses an index outside the document', () => {
    const { editor } = editorWith(four())
    for (const index of [-1, 4, 1.5, '1']) {
      expect([index, editor.run('selectBlock', index)]).toEqual([index, 'refused'])
    }
  })

  it('M6-T11-1: blockActions(editor) throws a ConfigurationError without the feature', () => {
    const editor = open(four())
    expect(() => blockActions(editor)).toThrow(ConfigurationError)
    expect(() => blockActions(editorWith(four()).editor)).not.toThrow()
  })
})

describe('M6-T11-2: moveBlockTo', () => {
  it('M6-T11-2: counts boundaries in the document before the block is removed', () => {
    const cases: Array<[number, string[]]> = [
      [0, ['Bravo', 'Alpha', 'Charlie', 'Delta']],
      [3, ['Alpha', 'Charlie', 'Bravo', 'Delta']],
      [4, ['Alpha', 'Charlie', 'Delta', 'Bravo']],
    ]
    for (const [boundary, expected] of cases) {
      const { editor } = editorWith(four())
      select(editor, 'Bravo', 3)
      expect([boundary, editor.run('moveBlockTo', boundary)]).toEqual([boundary, 'done'])
      expect(texts(editor)).toEqual(expected)
      expect(head(editor)).toBe(find(editor, 'Bravo') + 3)
    }
  })

  it('M6-T11-2: refuses the block’s own boundaries and anything but an integer from 0 to count', () => {
    const { editor } = editorWith(four())
    select(editor, 'Bravo', 0)
    for (const boundary of [1, 2, -1, 5, 2.5, '3', undefined]) {
      expect([boundary, editor.run('moveBlockTo', boundary)]).toEqual([boundary, 'refused'])
    }
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta'])
  })
})

describe('M6-T11-3: undo', () => {
  it('M6-T11-3: each command is one undo step, apart from the typing before and after it', () => {
    const { editor } = editorWith(four())
    select(editor, 'Bravo', 5)
    type(editor, 'x')
    expect(editor.run('moveBlockUp')).toBe('done')
    type(editor, 'y')
    expect(texts(editor)).toEqual(['Bravoxy', 'Alpha', 'Charlie', 'Delta'])
    editor.run('undo')
    expect(texts(editor)).toEqual(['Bravox', 'Alpha', 'Charlie', 'Delta'])
    editor.run('undo')
    expect(texts(editor)).toEqual(['Alpha', 'Bravox', 'Charlie', 'Delta'])
    editor.run('undo')
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta'])
  })

  it('M6-T11-3: two commands in a row are two undo steps', () => {
    const { editor } = editorWith(four())
    select(editor, 'Bravo', 0)
    editor.run('duplicateBlock')
    editor.run('moveBlockTo', 0)
    editor.run('deleteBlock')
    const steps = [
      ['Bravo', 'Alpha', 'Bravo', 'Charlie', 'Delta'],
      ['Alpha', 'Bravo', 'Bravo', 'Charlie', 'Delta'],
      ['Alpha', 'Bravo', 'Charlie', 'Delta'],
    ]
    for (const expected of steps) {
      editor.run('undo')
      expect(texts(editor)).toEqual(expected)
    }
  })
})

const gate = { open: true }
const gated = defineNode({
  name: 'gated',
  spec: {
    group: 'block',
    atom: true,
    attrs: { label: { default: 'G' } },
    parseDOM: [{ tag: 'div.gated' }],
    toDOM: () => ['div', { class: 'gated' }],
  },
  markdown: 'fenced',
  validate: () => (gate.open ? null : 'the gate is closed'),
})

describe('M6-T11-4: duplicate and delete', () => {
  it('M6-T11-4: duplicateBlock inserts a copy after the block, or at a boundary; the caret goes to the copy', () => {
    const { editor } = editorWith(four())
    select(editor, 'Bravo', 2)
    expect(editor.run('duplicateBlock')).toBe('done')
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Bravo', 'Charlie', 'Delta'])
    expect(head(editor)).toBe(15 + 2) // the copy starts at 14: its text at 15
    expect(editor.run('duplicateBlock', 0)).toBe('done')
    expect(texts(editor)).toEqual(['Bravo', 'Alpha', 'Bravo', 'Bravo', 'Charlie', 'Delta'])
    expect(head(editor)).toBe(1 + 2)
    for (const boundary of [-1, 7, 0.5, '0']) {
      expect([boundary, editor.run('duplicateBlock', boundary)]).toEqual([boundary, 'refused'])
    }
  })

  it('M6-T11-4: duplicateBlock checks the copy with nodeRefusal and refuses an invalid one', () => {
    gate.open = true
    const content = doc(p('Alpha'), { type: 'gated', attrs: { label: 'G' } })
    const { editor } = editorWith(content, { extensions: [gated] })
    editor.view.dispatch(
      editor.view.state.tr.setSelection(NodeSelection.create(editor.view.state.doc, 7)),
    )
    gate.open = false
    try {
      expect(editor.can('duplicateBlock')).toBe(false)
      expect(editor.run('duplicateBlock')).toBe('refused')
      gate.open = true
      expect(editor.run('duplicateBlock')).toBe('done')
      expect(editor.view.state.doc.childCount).toBe(3)
      expect(editor.view.state.selection.from).toBe(8) // the copy, selected as the node was
    } finally {
      gate.open = true
    }
  })

  it('M6-T11-4: deleteBlock puts the caret at the start of the next block, or of the previous one at the end', () => {
    const { editor } = editorWith(four())
    select(editor, 'Bravo', 3)
    expect(editor.run('deleteBlock')).toBe('done')
    expect(texts(editor)).toEqual(['Alpha', 'Charlie', 'Delta'])
    expect(head(editor)).toBe(find(editor, 'Charlie'))
    select(editor, 'Delta', 2)
    expect(editor.run('deleteBlock')).toBe('done')
    expect(texts(editor)).toEqual(['Alpha', 'Charlie'])
    expect(head(editor)).toBe(find(editor, 'Charlie'))
  })

  it('M6-T11-4: deleteBlock on the only block leaves an empty paragraph', () => {
    const { editor } = editorWith(doc(h(1, 'Title')))
    select(editor, 'Title', 2)
    expect(editor.run('deleteBlock')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(p()))
    expect(editor.view.state.selection).toBeInstanceOf(TextSelection)
    expect(head(editor)).toBe(1)
  })

  it('M6-T11-4: deleteBlock ends block mode', () => {
    const { editor } = editorWith(four())
    select(editor, 'Alpha', 0)
    editor.run('selectBlock', 1)
    editor.run('deleteBlock')
    expect(head(editor)).toBe(find(editor, 'Charlie'))
    expect(editor.run('moveBlockDown')).toBe('done') // the caret's block, Charlie
    expect(texts(editor)).toEqual(['Alpha', 'Delta', 'Charlie'])
  })
})

describe('M6-T11-5: compositions', () => {
  it('M6-T11-5: a move queued during a composition moves the block at replay, with the composed text', async () => {
    const { editor } = editorWith(four())
    select(editor, 'Charlie', 7)
    compose(editor, 'compositionstart')
    expect(editor.run('moveBlockUp')).toBe('queued')
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta'])
    // The composed text, read by ProseMirror before the replay.
    editor.view.dispatch(editor.view.state.tr.insertText('é'))
    compose(editor, 'compositionend')
    await settle()
    expect(texts(editor)).toEqual(['Alpha', 'Charlieé', 'Bravo', 'Delta'])
    expect(head(editor)).toBe(find(editor, 'Charlieé') + 8)
    editor.run('undo')
    expect(texts(editor)).toEqual(['Alpha', 'Bravo', 'Charlieé', 'Delta'])
  })

  it('M6-T11-5: in block mode, a queued command acts on block mode’s block mapped through the composition', async () => {
    const { editor } = editorWith(four())
    select(editor, 'Alpha', 5)
    compose(editor, 'compositionstart')
    // A composition ends block mode (M6-T12): block mode is entered by a queued command.
    expect(editor.run('selectBlock', 3)).toBe('queued')
    expect(editor.run('deleteBlock')).toBe('queued')
    editor.view.dispatch(editor.view.state.tr.insertText('ü', find(editor, 'Alpha') + 5))
    compose(editor, 'compositionend')
    await settle()
    expect(texts(editor)).toEqual(['Alphaü', 'Bravo', 'Charlie'])
  })
})

describe('M6-T11-6: announcements', () => {
  it('M6-T11-6: each command announces its result with the default strings', () => {
    const { editor, said } = editorWith(four())
    select(editor, 'Bravo', 0)
    editor.run('selectBlock')
    editor.run('moveBlockDown')
    editor.run('moveBlockTo', 0)
    editor.run('duplicateBlock')
    editor.run('deleteBlock')
    expect(said).toEqual([
      'Block 2 of 4 selected',
      'Moved to position 3 of 4',
      'Moved to position 1 of 4',
      'Copy at position 2 of 5',
      'Block deleted, 4 blocks left',
    ])
  })

  it('M6-T11-6: a move refused at an edge by a key announces it; a check announces nothing', () => {
    const keymap = { 'Mod-Shift-ArrowUp': 'moveBlockUp', 'Mod-Shift-ArrowDown': 'moveBlockDown' }
    const { editor, said } = editorWith(doc(p('Alpha'), p('Bravo')), { keymap })
    select(editor, 'Alpha', 0)
    expect(editor.can('moveBlockUp')).toBe(false)
    expect(said).toEqual([])
    press(editor, { key: 'ArrowUp', mod: true, shift: true })
    select(editor, 'Bravo', 0)
    press(editor, { key: 'ArrowDown', mod: true, shift: true })
    expect(said).toEqual(['Already the first block', 'Already the last block'])
  })

  it('M6-T11-6: the strings are functions with English defaults that a host replaces', () => {
    expect(defaultStrings.blockMoved(3, 7)).toBe('Moved to position 3 of 7')
    expect(defaultStrings.blockNotMoved('up')).toBe('Already the first block')
    expect(defaultStrings.blockNotMoved('down')).toBe('Already the last block')
    expect(defaultStrings.blockDuplicated(3, 7)).toBe('Copy at position 3 of 7')
    expect(defaultStrings.blockDeleted(1)).toBe('Block deleted, 1 block left')
    expect(defaultStrings.blockSelected(3, 7)).toBe('Block 3 of 7 selected')
    expect(defaultStrings.blockReleased()).toBe('Block released')
    const strings = { blockMoved: (at: number, count: number) => `Bloc ${at} sur ${count}` }
    const { editor, said } = editorWith(four(), { strings })
    select(editor, 'Alpha', 0)
    editor.run('moveBlockDown')
    expect(said).toEqual(['Bloc 2 sur 4'])
  })
})
