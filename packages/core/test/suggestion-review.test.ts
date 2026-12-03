// SPDX-License-Identifier: CECILL-C
// Reviewing suggestions, M5-T3 (ADR 0005, sections 4 and 5): apply, ignore, apply all, ignore all,
// next and previous, through `editor.run` and the composition guard; their outcomes, history and
// announcements; the current suggestion. Apply is one transaction and one undo step in every apply
// test (invariant 2); nothing is dispatched during a composition (invariant 3).
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { undoDepth } from 'prosemirror-history'
import { type Command, type EditorState, TextSelection, type Transaction } from 'prosemirror-state'
import { afterEach, describe, expect, it } from 'vitest'
import { defaultStrings, type Editor, type Strings } from '../src/index.ts'
import { type SuggestionEvent, suggestions, suggestionsOf } from '../src/suggestions.ts'
import { closeAll, doc, find, h, open, p, press, type } from './support/editing.ts'
import {
  add,
  all,
  compose,
  editorWith,
  heldIds,
  image,
  onText,
  settle,
  state,
} from './support/suggestions.ts'

afterEach(closeAll)

/** Records every transaction dispatched from now on. */
function record(editor: Editor): Transaction[] {
  const seen: Transaction[] = []
  const { view } = editor
  const dispatch = view.dispatch.bind(view)
  view.dispatch = (tr) => {
    seen.push(tr)
    dispatch(tr)
  }
  return seen
}
const changes = (seen: readonly Transaction[]) => seen.filter((tr) => tr.docChanged)
const states = (editor: Editor) => suggestionsOf(state(editor)).map((s) => [s.id, s.state])
const current = (editor: Editor) => suggestionsOf(state(editor)).find((s) => s.current)?.id
const caret = (editor: Editor, pos: number) =>
  editor.view.dispatch(state(editor).tr.setSelection(TextSelection.create(state(editor).doc, pos)))
const edit = (editor: Editor, change: (tr: Transaction) => void) => {
  const tr = state(editor).tr
  change(tr)
  editor.view.dispatch(tr)
}

/** An editor whose announcements are collected. */
function announcing(content = doc(p('Hello very long world')), strings?: Partial<Strings>) {
  const announced: string[] = []
  const opened = editorWith(content, {
    onAnnounce: (text) => announced.push(text),
    ...(strings && { strings }),
  })
  return { ...opened, announced }
}

describe('FR-SU15: apply', () => {
  it('FR-SU15: applies by id in one transaction and one undo step; undo restores the text and the suggestion does not come back', () => {
    const { editor, events } = editorWith(doc(p('Hello very long world')))
    add(editor, onText(editor, 's', 'very long', { text: 'long' }))
    type(editor, 'Hi ') // an open undo group of typed text, at the start
    const seen = record(editor)
    expect(editor.can('applySuggestion', 's')).toBe(true)
    expect(editor.run('applySuggestion', 's')).toBe('done')
    expect(changes(seen)).toHaveLength(1)
    expect(editor.getJSON()).toEqual(doc(p('Hi Hello long world')))
    expect(heldIds(editor)).toEqual([])
    expect(events).toEqual([
      { id: 's', state: 'pending' },
      { id: 's', state: 'applied' },
    ])
    expect(editor.view.dom.querySelectorAll('del, ins')).toHaveLength(0)
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(p('Hi Hello very long world')))
    expect(heldIds(editor)).toEqual([])
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(p('Hello very long world')))
    expect(editor.run('applySuggestion', 's')).toBe('refused')
  })

  it('FR-SU15: applies the current suggestion without an id, inline and block replacements included', () => {
    const { editor } = editorWith(doc(h(1, 'Title'), p('Hello world')))
    add(editor, onText(editor, 'text', 'world', { inline: [{ type: 'text', text: 'earth' }] }), {
      id: 'block',
      range: { from: 0, to: 7 },
      expected: 'Title',
      replacement: { blocks: [h(2, 'Title'), p('Intro')] },
    })
    caret(editor, find(editor, 'world') + 2)
    expect(current(editor)).toBe('text')
    const seen = record(editor)
    expect(editor.run('applySuggestion')).toBe('done')
    expect(current(editor)).toBe('block') // the only one left: the first in document order
    expect(editor.run('applySuggestion')).toBe('done')
    expect(changes(seen)).toHaveLength(2)
    expect(editor.getJSON()).toEqual(doc(h(2, 'Title'), p('Intro'), p('Hello earth')))
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(h(1, 'Title'), p('Hello earth')))
  })

  it('FR-SU15: refuses a stale suggestion, an unknown id, an id that is not a string, and nothing to apply', () => {
    const { editor, events } = editorWith(doc(p('Hello very long world')))
    expect(editor.run('applySuggestion')).toBe('refused')
    add(editor, onText(editor, 's', 'very long', { text: 'long' }))
    edit(editor, (tr) => tr.insertText('X', find(editor, 'long')))
    expect(states(editor)).toEqual([['s', 'stale']])
    const seen = record(editor)
    expect(editor.can('applySuggestion', 's')).toBe(false)
    expect(editor.run('applySuggestion', 's')).toBe('refused')
    expect(editor.run('applySuggestion')).toBe('refused')
    expect(editor.run('applySuggestion', 'other')).toBe('refused')
    expect(editor.run('applySuggestion', 42)).toBe('refused')
    expect(seen).toHaveLength(0)
    expect(events.map((event) => event.state)).toEqual(['pending', 'stale'])
  })

  it('FR-SU15: a command run on a view outside the guard goes through runCommand as applySuggestion:<id>', async () => {
    const settled: Array<{ name: string; outcome: string }> = []
    const events: SuggestionEvent[] = []
    const feature = suggestions({ onEvent: (event) => events.push(event) })
    const editor = open(doc(p('Hello world')), {
      features: [feature],
      onSettled: (one) => settled.push(one),
    })
    add(editor, onText(editor, 's', 'world', { text: 'earth' }))
    const apply = feature.commands?.applySuggestion as unknown as (id?: string) => Command
    const { view } = editor
    compose(editor, 'compositionstart')
    expect(apply('s')(view.state, view.dispatch, view)).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p('Hello world')))
    expect(events.at(-1)).toEqual({ id: 's', state: 'queued' })
    compose(editor, 'compositionend')
    await settle()
    expect(settled).toEqual([{ name: 'applySuggestion:s', outcome: 'done' }])
    expect(editor.getJSON()).toEqual(doc(p('Hello earth')))
    expect(undoDepth(view.state)).toBe(1)
  })

  it('FR-SU15: applies on a bare state, without a view, in one transaction', () => {
    const { editor } = editorWith(doc(p('Hello world')))
    add(editor, onText(editor, 's', 'world', { text: 'earth' }))
    const feature = suggestions()
    const apply = feature.commands?.applySuggestion as unknown as (id?: string) => Command
    let bare: EditorState = state(editor)
    const trs: Transaction[] = []
    // The editor's plugin is the first suggestion plugin of the state: commands find it by key.
    expect(
      apply('s')(bare, (tr) => {
        trs.push(tr)
        bare = bare.apply(tr)
      }),
    ).toBe(true)
    expect(trs).toHaveLength(1)
    expect(bare.doc.textContent).toBe('Hello earth')
    expect(suggestionsOf(bare)).toEqual([])
  })
})

describe('FR-SU12, FR-SU16: overlaps and ignore', () => {
  it('FR-SU12: applying one of two overlapping suggestions makes the other stale; undo makes it pending again', () => {
    const { editor, events } = editorWith(doc(p('Hello very long world')))
    add(
      editor,
      onText(editor, 'outer', 'very long world', { text: 'long world' }),
      onText(editor, 'inner', 'long', { text: 'short' }),
    )
    const seen = record(editor)
    expect(editor.run('applySuggestion', 'inner')).toBe('done')
    expect(changes(seen)).toHaveLength(1)
    expect(states(editor)).toEqual([['outer', 'stale']])
    expect(events.slice(2)).toEqual([
      { id: 'inner', state: 'applied' },
      { id: 'outer', state: 'stale' },
    ])
    expect(editor.run('applySuggestion', 'outer')).toBe('refused')
    editor.run('undo')
    expect(states(editor)).toEqual([['outer', 'pending']])
    expect(editor.run('applySuggestion', 'outer')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(p('Hello long world')))
  })

  it('FR-SU16: ignoring removes the decorations, leaves the document and the history alone, and reports it', () => {
    const { editor, events } = editorWith(doc(p('Hello very long world')))
    add(
      editor,
      onText(editor, 'a', 'very long', { text: 'long' }),
      onText(editor, 'b', 'world', { text: 'earth' }),
    )
    edit(editor, (tr) => tr.insertText('X', find(editor, 'world') + 1)) // b is stale
    const before = editor.getJSON()
    const depth = undoDepth(state(editor))
    const seen = record(editor)
    expect(editor.run('ignoreSuggestion', 'a')).toBe('done')
    expect(editor.run('ignoreSuggestion')).toBe('done') // the current one: b, stale, can be ignored
    expect(editor.run('ignoreSuggestion')).toBe('refused')
    expect(editor.run('ignoreSuggestion', 'a')).toBe('refused')
    expect(seen.map((tr) => [tr.steps.length, tr.getMeta('addToHistory')])).toEqual([
      [0, false],
      [0, false],
    ])
    expect(editor.getJSON()).toEqual(before)
    expect(undoDepth(state(editor))).toBe(depth)
    expect(editor.view.dom.querySelectorAll('del, ins')).toHaveLength(0)
    expect(events.slice(-2)).toEqual([
      { id: 'a', state: 'ignored' },
      { id: 'b', state: 'ignored' },
    ])
  })
})

describe('FR-SU18: apply all and ignore all', () => {
  it('FR-SU18: applyAll takes the pending ones in descending position, skips overlaps, in one transaction and one undo step', () => {
    const { editor, events } = editorWith(doc(p('One two three four'), p('Five')))
    add(
      editor,
      onText(editor, 'one', 'One', { text: '1' }),
      onText(editor, 'two-three', 'two three', { text: '2 3' }),
      onText(editor, 'three', 'three', { text: '3' }), // overlaps two-three, after it
      onText(editor, 'four', 'four', { text: '4' }),
      { id: 'at', range: { from: 4, to: 4 }, expected: '', replacement: { text: '!' } },
      onText(editor, 'five', 'Five', { text: '5' }),
    )
    edit(editor, (tr) => tr.insertText('i', find(editor, 'Five') + 2)) // five is stale
    caret(editor, 1)
    type(editor, 'x') // typed text before, in its own undo group
    const typed = editor.getJSON()
    const seen = record(editor)
    expect(editor.run('applyAll')).toBe('done')
    expect(changes(seen)).toHaveLength(1)
    // Descending: four, three, two-three skipped (it overlaps three), at, one.
    expect(editor.getJSON()).toEqual(doc(p('x1! two 3 4'), p('Fiive')))
    expect(states(editor)).toEqual([
      ['two-three', 'stale'],
      ['five', 'stale'],
    ])
    expect(events.filter((event) => event.state === 'applied').map((event) => event.id)).toEqual([
      'four',
      'three',
      'at',
      'one',
    ])
    expect(events.at(-1)).toEqual({ id: 'two-three', state: 'stale' })
    editor.run('undo')
    expect(editor.getJSON()).toEqual(typed)
    expect(editor.run('applyAll')).toBe('done') // two-three is pending again; the applied ones are gone
    expect(heldIds(editor)).toEqual(['five'])
    expect(editor.run('applyAll')).toBe('refused')
  })

  it('FR-SU18: applyAll never applies a stale suggestion whose text lies again in its range or next to it', () => {
    const { editor } = editorWith(doc(p('one three five, the cat sat')))
    add(
      editor,
      onText(editor, 'one', 'one', { text: '1' }),
      onText(editor, 'three', 'three', { text: 'four' }),
      onText(editor, 'cat', 'cat', { text: 'dog' }),
    )
    edit(editor, (tr) => tr.insertText('e', find(editor, 'three') + 4)) // "threee": stale
    const cat = find(editor, 'cat')
    edit(editor, (tr) => tr.insertText('cow', cat, cat + 3))
    edit(editor, (tr) => tr.insertText(' and cat', cat + 3))
    edit(editor, (tr) => tr.insertText('!', state(editor).doc.content.size - 1))
    expect(editor.run('applyAll')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(p('1 threee five, the cow and cat sat!')))
    expect(states(editor)).toEqual([
      ['three', 'stale'],
      ['cat', 'stale'],
    ])
  })

  it('FR-SU18: applyAll applies an insertion point inside a wider range first and skips the wider one, which becomes stale', () => {
    const { editor, events } = editorWith(doc(p('Hello world')))
    add(editor, onText(editor, 'wide', 'Hello world', { text: 'Hi' }), {
      id: 'point',
      range: { from: 6, to: 6 },
      expected: '',
      replacement: { text: ',' },
    })
    events.length = 0
    expect(editor.run('applyAll')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(p('Hello, world')))
    expect(states(editor)).toEqual([['wide', 'stale']])
    expect(events).toEqual([
      { id: 'point', state: 'applied' },
      { id: 'wide', state: 'stale' },
    ])
  })

  it('FR-SU18: ignoreAll removes every pending one in one state-only transaction; stale ones stay', () => {
    const { editor, events } = editorWith(doc(p('One two three')))
    add(
      editor,
      onText(editor, 'one', 'One', { text: '1' }),
      onText(editor, 'two', 'two', { text: '2' }),
      onText(editor, 'three', 'three', { text: '3' }),
    )
    edit(editor, (tr) => tr.insertText('X', find(editor, 'three') + 1))
    const before = editor.getJSON()
    const seen = record(editor)
    expect(editor.run('ignoreAll')).toBe('done')
    expect(seen.map((tr) => [tr.steps.length, tr.getMeta('addToHistory')])).toEqual([[0, false]])
    expect(editor.getJSON()).toEqual(before)
    expect(heldIds(editor)).toEqual(['three'])
    expect(events.filter((event) => event.state === 'ignored').map((event) => event.id)).toEqual([
      'two',
      'one',
    ])
    expect(editor.run('ignoreAll')).toBe('refused')
    expect(editor.can('ignoreAll')).toBe(false)
  })
})

describe('FR-SU19: commands, keys and the current suggestion', () => {
  it('FR-SU19: next and previous move the caret into each suggestion in document order, wrapping, as selection changes only', () => {
    const { editor } = editorWith(doc(p('Hello very long world'), p('Second line')))
    expect(editor.run('nextSuggestion')).toBe('refused')
    add(
      editor,
      onText(editor, 'world', 'world', { text: 'earth' }),
      onText(editor, 'very', 'very long', { text: 'long' }),
      onText(editor, 'line', 'line', { text: 'row' }),
    )
    caret(editor, 1)
    const seen = record(editor)
    const visit = (name: string) => {
      expect(editor.run(name)).toBe('done')
      expect(state(editor).selection.empty).toBe(true)
      return current(editor)
    }
    expect([1, 2, 3, 4].map(() => visit('nextSuggestion'))).toEqual([
      'very',
      'world',
      'line',
      'very',
    ])
    expect(state(editor).selection.head).toBe(find(editor, 'very long'))
    expect([1, 2].map(() => visit('previousSuggestion'))).toEqual(['line', 'world'])
    expect(seen.every((tr) => !tr.docChanged && tr.getMeta('addToHistory') === false)).toBe(true)
    // From a caret in none: the next one after it, the previous one before it.
    caret(editor, find(editor, 'Second'))
    expect(visit('previousSuggestion')).toBe('world')
    caret(editor, find(editor, 'Second'))
    expect(visit('nextSuggestion')).toBe('line')
    // With one suggestion and the caret in it, there is nowhere else to go.
    editor.run('ignoreSuggestion', 'world')
    editor.run('ignoreSuggestion', 'very')
    expect(editor.can('nextSuggestion')).toBe(false)
    expect(editor.can('previousSuggestion')).toBe(false)
  })

  it('FR-SU19: the current one is the one last reached while the caret is in it, else the innermost holding the caret, else the first', () => {
    const { editor } = editorWith(doc(p('Hello very long world')))
    add(
      editor,
      onText(editor, 'outer', 'very long', { text: 'long' }),
      onText(editor, 'inner', 'very', { text: 'so' }),
      onText(editor, 'world', 'world', { text: 'earth' }),
    )
    caret(editor, find(editor, 'very') + 1)
    expect(current(editor)).toBe('inner') // the innermost holding the caret
    caret(editor, 1)
    expect(editor.run('nextSuggestion')).toBe('done')
    expect(current(editor)).toBe('outer') // reached, though inner holds the caret too
    expect(editor.run('nextSuggestion')).toBe('done')
    expect(current(editor)).toBe('inner')
    expect(editor.run('previousSuggestion')).toBe('done')
    expect(current(editor)).toBe('outer')
    caret(editor, find(editor, 'long') + 2)
    expect(current(editor)).toBe('outer') // still inside it
    caret(editor, find(editor, 'very') + 1)
    expect(current(editor)).toBe('outer')
    caret(editor, find(editor, 'world') + 1)
    expect(current(editor)).toBe('world') // left it: the innermost holding the caret
    caret(editor, find(editor, 'very') + 1)
    expect(current(editor)).toBe('inner')
    caret(editor, 1)
    expect(current(editor)).toBe('outer') // in none: the first in document order
    expect(editor.run('applySuggestion')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(p('Hello long world')))
  })

  it('FR-SU19: moving to a block suggestion or an insertion point between blocks keeps it current', () => {
    const { editor } = editorWith(
      doc(p('Intro'), image('https://a.example/x.png'), p('Hello world')),
    )
    add(
      editor,
      {
        id: 'image',
        range: { from: 7, to: 8 },
        expected: '\uFFFC',
        replacement: { blocks: [image('https://b.example/x.png')] },
      },
      { id: 'gap', range: { from: 8, to: 8 }, expected: '', replacement: { blocks: [p('New')] } },
    )
    caret(editor, 1)
    editor.run('nextSuggestion')
    expect(current(editor)).toBe('image')
    editor.run('nextSuggestion')
    expect(current(editor)).toBe('gap')
    edit(editor, (tr) => tr.insertText('Big ', 1)) // the caret is mapped with it
    expect(current(editor)).toBe('gap')
    expect(editor.run('applySuggestion')).toBe('done')
    expect(editor.getJSON()).toEqual(
      doc(p('Big Intro'), image('https://a.example/x.png'), p('New'), p('Hello world')),
    )
  })

  it('FR-SU19: a command made once and used again, as in a keymap, acts on the current suggestion each time', () => {
    const feature = suggestions()
    const editor = open(doc(p('One two three four')), { features: [feature] })
    add(
      editor,
      onText(editor, 'one', 'One', { text: '1' }),
      onText(editor, 'two', 'two', { text: '2' }),
      onText(editor, 'three', 'three', { text: '3' }),
      onText(editor, 'four', 'four', { text: '4' }),
    )
    const commands = feature.commands as Record<string, () => Command>
    const apply = commands.applySuggestion?.() as Command
    const ignore = commands.ignoreSuggestion?.() as Command
    const { view } = editor
    for (const [needle, command] of [
      ['One', apply],
      ['two', apply],
      ['three', ignore],
      ['four', ignore],
    ] as const) {
      caret(editor, find(editor, needle) + 1)
      expect(command(view.state, view.dispatch, view)).toBe(true)
    }
    expect(editor.getJSON()).toEqual(doc(p('1 2 three four')))
    expect(heldIds(editor)).toEqual([])
  })

  it('FR-SU19: a command checked and then run again, as a toolbar button, acts on the suggestion current when it runs (S1)', () => {
    const feature = suggestions()
    const editor = open(doc(p('One two three four')), { features: [feature] })
    add(
      editor,
      onText(editor, 'one', 'One', { text: '1' }),
      onText(editor, 'two', 'two', { text: '2' }),
      onText(editor, 'three', 'three', { text: '3' }),
      onText(editor, 'four', 'four', { text: '4' }),
    )
    const commands = feature.commands as Record<string, () => Command>
    const apply = commands.applySuggestion?.() as Command
    const ignore = commands.ignoreSuggestion?.() as Command
    const { view } = editor
    // Enabled checks with the caret in one suggestion, then in another, then a click.
    caret(editor, find(editor, 'One') + 1)
    expect(apply(view.state)).toBe(true)
    expect(ignore(view.state, undefined, view)).toBe(true)
    caret(editor, find(editor, 'two') + 1)
    expect(apply(view.state)).toBe(true)
    expect(ignore(view.state, undefined, view)).toBe(true)
    expect(apply(view.state, view.dispatch, view)).toBe(true)
    expect(editor.getJSON()).toEqual(doc(p('One 2 three four')))
    caret(editor, find(editor, 'four') + 1)
    expect(ignore(view.state, view.dispatch, view)).toBe(true)
    expect(heldIds(editor)).toEqual(['one', 'three'])
  })

  it('FR-SU18: applyAll and ignoreAll checked, then run outside a composition, refuse no id they did not queue (S1)', () => {
    const events: SuggestionEvent[] = []
    const feature = suggestions({ onEvent: (event) => events.push(event) })
    const editor = open(doc(p('One two three four')), { features: [feature] })
    add(
      editor,
      onText(editor, 'one', 'One', { text: '1' }),
      onText(editor, 'two', 'two', { text: '2' }),
      onText(editor, 'three', 'three', { text: '3' }),
      onText(editor, 'four', 'four', { text: '4' }),
    )
    const commands = feature.commands as Record<string, () => Command>
    const applyAll = commands.applyAll?.() as Command
    const ignoreAll = commands.ignoreAll?.() as Command
    const { view } = editor
    expect(applyAll(view.state, undefined, view)).toBe(true)
    expect(ignoreAll(view.state)).toBe(true)
    edit(editor, (tr) => tr.insertText('X', find(editor, 'two') + 1)) // two is stale
    edit(editor, (tr) => tr.insertText('X', find(editor, 'four') + 1)) // four is stale
    events.length = 0
    expect(applyAll(view.state, view.dispatch, view)).toBe(true)
    expect(events).toEqual([
      { id: 'three', state: 'applied' },
      { id: 'one', state: 'applied' },
    ])
    events.length = 0
    edit(editor, (tr) => tr.delete(find(editor, 'tXwo') + 1, find(editor, 'tXwo') + 2))
    expect(ignoreAll(view.state, view.dispatch, view)).toBe(true)
    expect(events).toEqual([
      { id: 'two', state: 'pending' },
      { id: 'two', state: 'ignored' },
    ])
    expect(heldIds(editor)).toEqual(['four'])
  })

  it('FR-SU19: the seven commands run through editor.run and editor.can, and no key is bound to them', () => {
    const { editor, events } = editorWith(doc(p('Hello very long world')))
    for (const name of [
      'applySuggestion',
      'ignoreSuggestion',
      'nextSuggestion',
      'previousSuggestion',
      'applyAll',
      'ignoreAll',
    ]) {
      expect(editor.can(name)).toBe(false)
    }
    expect(editor.can('addSuggestions', [onText(editor, 's', 'very', { text: 'so' })])).toBe(true)
    add(
      editor,
      onText(editor, 's', 'very', { text: 'so' }),
      onText(editor, 't', 'world', { text: 'earth' }),
    )
    caret(editor, find(editor, 'very') + 1)
    const keys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown']
    const extra = ['Home', 'End', 'Escape', 'Tab', 'Delete', 'a', 'y', 'n', '.', ',', '[', ']']
    const before = editor.getJSON()
    for (const key of [...keys, ...extra]) {
      for (const mod of [false, true]) {
        for (const alt of [false, true]) {
          for (const shift of [false, true]) {
            if (!mod && !alt) continue // plain keys move the caret or type: ProseMirror's own
            caret(editor, find(editor, 'very') + 1)
            press(editor, { key, mod, alt, shift })
          }
        }
      }
    }
    expect(events.map((event) => event.state)).toEqual(['pending', 'pending'])
    expect(editor.getJSON()).toEqual(before)
    expect(heldIds(editor)).toEqual(['s', 't'])
  })
})

describe('FR-SU13, FR-SU14: history and compositions', () => {
  it('FR-SU13: ignoring and moving while text is typed do not split its undo group', () => {
    const { editor } = editorWith(doc(p('Hello world')))
    add(
      editor,
      onText(editor, 's', 'Hello', { text: 'Hi' }),
      onText(editor, 't', 'world', { text: 'earth' }),
    )
    caret(editor, find(editor, 'world') + 5)
    const seen = record(editor)
    type(editor, 'a')
    editor.run('nextSuggestion')
    caret(editor, state(editor).doc.content.size - 1)
    type(editor, 'b')
    editor.run('ignoreSuggestion', 's')
    caret(editor, state(editor).doc.content.size - 1)
    type(editor, 'c')
    const meta = seen.filter(
      (tr) => !tr.docChanged && tr.steps.length === 0 && tr.getMeta('addToHistory') === false,
    )
    expect(meta).toHaveLength(2)
    expect(editor.getJSON()).toEqual(doc(p('Hello worldabc')))
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(p('Hello world')))
  })

  it('FR-SU14: every command run during a composition is queued, dispatches nothing, and checks again after compositionend', async () => {
    const { editor, events } = editorWith(doc(p('One two three four')))
    add(
      editor,
      onText(editor, 'one', 'One', { text: '1' }),
      onText(editor, 'two', 'two', { text: '2' }),
      onText(editor, 'three', 'three', { text: '3' }),
      onText(editor, 'four', 'four', { text: '4' }),
    )
    caret(editor, 1)
    events.length = 0
    const seen = record(editor)
    compose(editor, 'compositionstart')
    expect(editor.run('nextSuggestion')).toBe('queued')
    expect(editor.run('previousSuggestion')).toBe('queued')
    expect(editor.run('nextSuggestion')).toBe('queued')
    expect(editor.run('applySuggestion')).toBe('queued') // bound to the current one: one
    expect(editor.run('ignoreSuggestion', 'two')).toBe('queued')
    expect(editor.run('applySuggestion', 'three')).toBe('queued')
    expect(editor.run('applyAll')).toBe('queued')
    expect(editor.run('ignoreAll')).toBe('queued')
    expect(seen).toHaveLength(0)
    expect(events).toEqual([
      { id: 'one', state: 'queued' },
      { id: 'two', state: 'queued' },
      { id: 'three', state: 'queued' },
      ...['four', 'three', 'two', 'one'].map((id) => ({ id, state: 'queued' })),
      ...['four', 'three', 'two', 'one'].map((id) => ({ id, state: 'queued' })),
    ])
    expect(editor.getJSON()).toEqual(doc(p('One two three four')))
    // The composition changes the text under "three": it is stale when its apply is replayed.
    edit(editor, (tr) => tr.insertText('X', find(editor, 'three') + 2))
    events.length = 0
    compose(editor, 'compositionend')
    await settle()
    expect(editor.getJSON()).toEqual(doc(p('1 two thXree 4')))
    expect(events).toEqual([
      { id: 'one', state: 'applied' },
      { id: 'two', state: 'ignored' },
      { id: 'three', state: 'refused', reason: 'stale' },
      { id: 'four', state: 'applied' },
      // applyAll and ignoreAll reported three as queued too: each refuses it.
      { id: 'three', state: 'refused', reason: 'stale' },
      { id: 'three', state: 'refused', reason: 'stale' },
    ])
    expect(heldIds(editor)).toEqual(['three'])
  })

  it('FR-SU14: used as ProseMirror commands with a view, the commands dispatch nothing during a composition', async () => {
    const settled: Array<{ name: string; outcome: string }> = []
    const feature = suggestions()
    const editor = open(doc(p('One two three')), {
      features: [feature],
      onSettled: (one) => settled.push(one),
    })
    add(
      editor,
      onText(editor, 'one', 'One', { text: '1' }),
      onText(editor, 'two', 'two', { text: '2' }),
      onText(editor, 'three', 'three', { text: '3' }),
    )
    edit(editor, (tr) => tr.insertText('X', find(editor, 'three') + 2)) // three is stale
    caret(editor, 1)
    const commands = feature.commands as Record<string, (...args: unknown[]) => Command>
    const { view } = editor
    const call = (name: string, ...args: unknown[]) =>
      commands[name]?.(...args)(view.state, view.dispatch, view)
    const seen = record(editor)
    compose(editor, 'compositionstart')
    const payload = {
      id: 'new',
      range: { from: 1, to: 4 },
      expected: 'One',
      replacement: { text: 'A' },
    }
    expect(call('addSuggestions', [payload])).toBe(false)
    expect(call('ignoreSuggestion', 'two')).toBe(false)
    expect(call('ignoreSuggestion')).toBe(false)
    expect(call('ignoreAll')).toBe(false)
    expect(call('nextSuggestion')).toBe(false)
    expect(call('previousSuggestion')).toBe(false)
    expect(call('applySuggestion', 'three')).toBe(false) // stale: refused, nothing dispatched
    expect(call('applySuggestion', 'one')).toBe(true) // queued through runCommand
    expect(call('applyAll')).toBe(true) // queued through runCommand
    expect(seen).toHaveLength(0)
    compose(editor, 'compositionend')
    await settle()
    expect(settled).toEqual([
      { name: 'applySuggestion:one', outcome: 'done' },
      { name: 'applyAll', outcome: 'done' },
    ])
    expect(editor.getJSON()).toEqual(doc(p('1 2 thXree')))
    // Without a composition they run at once; without a view, they are not guarded at all.
    expect(call('ignoreSuggestion', 'three')).toBe(true)
    expect(heldIds(editor)).toEqual([])
  })

  it('FR-SU14: next and previous queued during a composition move from the caret where the composition left it', async () => {
    const { editor } = editorWith(doc(p('One two three')))
    add(
      editor,
      onText(editor, 'one', 'One', { text: '1' }),
      onText(editor, 'three', 'three', { text: '3' }),
    )
    caret(editor, find(editor, 'two') + 1)
    compose(editor, 'compositionstart')
    expect(editor.run('nextSuggestion')).toBe('queued')
    expect(state(editor).selection.head).toBe(find(editor, 'two') + 1)
    edit(editor, (tr) => tr.insertText('wo', 1, 1)) // text composed before
    compose(editor, 'compositionend')
    await settle()
    expect(current(editor)).toBe('three')
    expect(state(editor).selection.head).toBe(find(editor, 'three'))
  })
})

describe('FR-SU17: outcomes', () => {
  it('FR-SU17: each outcome reaches the host once, from the view, in order', () => {
    const { editor, events } = editorWith(doc(p('Hello very long world')))
    add(
      editor,
      onText(editor, 'a', 'very', { text: 'so' }),
      onText(editor, 'b', 'world', { text: 'earth' }),
      { id: 'c' },
    )
    edit(editor, (tr) => tr.insertText('X', find(editor, 'world') + 1))
    editor.run('undo')
    editor.run('applySuggestion', 'a')
    editor.run('ignoreSuggestion', 'b')
    expect(events).toEqual([
      { id: 'a', state: 'pending' },
      { id: 'b', state: 'pending' },
      { id: 'c', state: 'refused', reason: 'shape' },
      { id: 'b', state: 'stale' },
      { id: 'b', state: 'pending' },
      { id: 'a', state: 'applied' },
      { id: 'b', state: 'ignored' },
    ])
  })

  it('FR-SU17: every id reported queued by applyAll or ignoreAll ends applied, ignored or refused', async () => {
    const feature = suggestions({ onEvent: (event) => events.push(event) })
    const events: SuggestionEvent[] = []
    const editor = open(doc(p('One two three four')), { features: [feature] })
    add(
      editor,
      onText(editor, 'one', 'One', { text: '1' }),
      onText(editor, 'two', 'two', { text: '2' }),
      onText(editor, 'three', 'three', { text: '3' }),
      onText(editor, 'four', 'four', { text: '4' }),
    )
    events.length = 0
    const { view } = editor
    const applyAll = feature.commands?.applyAll as unknown as () => Command
    compose(editor, 'compositionstart')
    expect(editor.run('applyAll')).toBe('queued')
    expect(editor.run('ignoreAll')).toBe('queued')
    expect(applyAll()(view.state, view.dispatch, view)).toBe(true) // queued through runCommand
    // The composition changes the text under "two": it is stale when they run.
    edit(editor, (tr) => tr.insertText('X', find(editor, 'two') + 1))
    compose(editor, 'compositionend')
    await settle()
    expect(editor.getJSON()).toEqual(doc(p('1 tXwo 3 4')))
    const queued = ['four', 'three', 'two', 'one'].map((id) => ({ id, state: 'queued' }))
    expect(events).toEqual([
      ...queued,
      ...queued,
      ...queued,
      { id: 'two', state: 'stale' },
      { id: 'four', state: 'applied' },
      { id: 'three', state: 'applied' },
      { id: 'one', state: 'applied' },
      { id: 'two', state: 'refused', reason: 'stale' },
      { id: 'two', state: 'refused', reason: 'stale' },
      { id: 'two', state: 'refused', reason: 'stale' },
    ])
  })
})

describe('FR-SU20, FR-SU21: announcements', () => {
  it('FR-SU20: entering a suggestion announces its label, what it deletes and what it inserts', () => {
    const { editor, announced } = announcing()
    add(editor, onText(editor, 's', 'very long', { text: 'long' }, 'Shorter'))
    expect(announced).toEqual([])
    caret(editor, find(editor, 'very') + 1)
    caret(editor, find(editor, 'very') + 2) // still in it: nothing more
    expect(announced).toEqual(['Suggestion: Shorter. Deletes: very long. Inserts: long.'])
    caret(editor, 1)
    editor.run('nextSuggestion')
    expect(announced.at(-1)).toBe('Suggestion: Shorter. Deletes: very long. Inserts: long.')
    expect(announced).toHaveLength(2)
  })

  it('FR-SU20: cuts each text to 80 characters, leaves out empty parts, and says when it is stale', () => {
    const long = 'a'.repeat(100)
    const { editor, announced } = announcing(doc(p(`Hello ${long} world`)))
    add(
      editor,
      onText(editor, 'cut', long, { text: 'é'.repeat(100) }, 'L'.repeat(100)),
      { id: 'insert', range: { from: 6, to: 6 }, expected: '', replacement: { text: ',' } },
      onText(editor, 'delete', 'world', { text: '' }),
    )
    caret(editor, find(editor, long) + 1)
    expect(announced.at(-1)).toBe(
      `Suggestion: ${'L'.repeat(80)}. Deletes: ${'a'.repeat(80)}. Inserts: ${'é'.repeat(80)}.`,
    )
    caret(editor, 6)
    expect(announced.at(-1)).toBe('Suggestion. Inserts: ,.')
    caret(editor, find(editor, 'world') + 2)
    expect(announced.at(-1)).toBe('Suggestion. Deletes: world.')
    edit(editor, (tr) => tr.insertText('X', find(editor, 'world') + 1))
    expect(announced.at(-1)).toBe('Suggestion out of date.')
    caret(editor, 1)
    caret(editor, find(editor, 'wXorld') + 2)
    expect(announced.at(-1)).toBe('Out-of-date suggestion. Deletes: world.')
  })

  it('FR-SU20: apply, ignore and staleness are announced, one or several at a time', () => {
    const { editor, announced } = announcing(doc(p('One two three four')))
    add(
      editor,
      onText(editor, 'one', 'One', { text: '1' }),
      onText(editor, 'two', 'two', { text: '2' }),
      onText(editor, 'three', 'three', { text: '3' }),
      onText(editor, 'four', 'four', { text: '4' }),
      onText(editor, 'tt', 'two three', { text: '2 3' }),
    )
    editor.run('applySuggestion', 'one')
    expect(announced.at(-1)).toBe('Suggestion applied.')
    editor.run('ignoreSuggestion', 'four')
    expect(announced.at(-1)).toBe('Suggestion ignored.')
    editor.run('applySuggestion', 'two')
    expect(announced.at(-1)).toBe('Suggestion applied. Suggestion out of date.')
    editor.run('undo')
    editor.run('ignoreAll')
    expect(announced.at(-1)).toBe('2 suggestions ignored.')
    add(
      editor,
      onText(editor, 'a', 'two', { text: '2' }),
      onText(editor, 'b', 'three', { text: '3' }),
    )
    editor.run('applyAll')
    expect(announced.at(-1)).toBe('2 suggestions applied.')
    edit(editor, (tr) => tr.insertText('x', 1))
    expect(announced.at(-1)).toBe('2 suggestions applied.') // nothing to say
  })

  it('FR-SU20: with the host strings, no default text is announced or shown', () => {
    const strings = Object.fromEntries(
      Object.entries(defaultStrings).map(([key, value]) => [
        key,
        typeof value === 'string' ? `[${key}]` : () => `[${key}]`,
      ]),
    ) as unknown as Strings
    const { editor, announced } = announcing(doc(p('One two three')), strings)
    add(
      editor,
      onText(editor, 'one', 'One', { text: '1' }, 'Label'),
      onText(editor, 'two', 'two', { text: '2' }),
      onText(editor, 'tt', 'two three', { text: '2 3' }),
      onText(editor, 'three', 'three', { text: '3' }),
    )
    caret(editor, 2)
    editor.run('applySuggestion', 'one')
    editor.run('ignoreSuggestion', 'three')
    editor.run('applyAll')
    editor.run('undo')
    editor.run('ignoreAll')
    expect(announced).toEqual([
      '[suggestionEntered]',
      '[suggestionsApplied]',
      '[suggestionsIgnored]',
      '[suggestionsApplied] [suggestionsStale]',
      '[suggestionsIgnored]',
    ])
    const defaults = {
      ...defaultStrings,
      entered: defaultStrings.suggestionEntered({
        label: '',
        deletes: '',
        inserts: '',
        stale: false,
      }),
      applied: defaultStrings.suggestionsApplied(1),
      ignored: defaultStrings.suggestionsIgnored(1),
      stale: defaultStrings.suggestionsStale(1),
    }
    const html = editor.view.dom.parentElement?.outerHTML ?? ''
    for (const value of Object.values(defaults)) {
      // The empty default placeholder shows nothing, and any text contains the empty string.
      if (typeof value === 'string' && value !== '') {
        expect(html + announced.join()).not.toContain(value)
      }
    }
  })

  it("FR-SU20: announcements go through the editor's polite live region", () => {
    const { editor } = editorWith(doc(p('Hello world')))
    const region = editor.view.dom.parentElement?.querySelector('[aria-live="polite"]')
    add(editor, onText(editor, 's', 'world', { text: 'earth' }, 'Planet'))
    caret(editor, find(editor, 'world') + 1)
    expect(region?.textContent).toBe('Suggestion: Planet. Deletes: world. Inserts: earth.')
    editor.run('applySuggestion')
    expect(region?.textContent).toBe('Suggestion applied.')
  })

  it('FR-SU21: labels and texts holding markup are announced as text only', () => {
    const { editor } = editorWith(doc(p('Hello world')))
    const region = editor.view.dom.parentElement?.querySelector('[aria-live="polite"]')
    const label = '<img src=x onerror=alert(1)>'
    add(editor, onText(editor, 's', 'world', { text: '<script>alert(1)</script>' }, label))
    caret(editor, find(editor, 'world') + 1)
    expect(region?.textContent).toBe(
      `Suggestion: ${label}. Deletes: world. Inserts: <script>alert(1)</script>.`,
    )
    expect(region?.children).toHaveLength(0)
    expect(editor.view.dom.parentElement?.querySelectorAll('img, script')).toHaveLength(0)
  })
})

describe('FR-SU22: suggestionsOf and the current mark', () => {
  it('FR-SU22: reports the current one as next and previous reach it, and marks it while the caret is in it', () => {
    const { editor } = editorWith(doc(p('Hello very long world')))
    add(
      editor,
      onText(editor, 'outer', 'very long', { text: 'long' }),
      onText(editor, 'inner', 'very', { text: 'so' }),
    )
    const before = state(editor)
    expect(suggestionsOf(before)).toEqual(suggestionsOf(before))
    expect(all(editor, '.belisama-suggestion-current')).toEqual([])
    caret(editor, 1)
    editor.run('nextSuggestion')
    expect(suggestionsOf(state(editor)).map((s) => [s.id, s.current])).toEqual([
      ['outer', true],
      ['inner', false],
    ])
    const marked = all(editor, '.belisama-suggestion-current')
    expect(marked.length).toBeGreaterThan(0)
    expect(marked.every((text) => 'very long'.includes(text ?? '-'))).toBe(true)
    caret(editor, 1)
    expect(all(editor, '.belisama-suggestion-current')).toEqual([])
  })
})
