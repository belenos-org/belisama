// SPDX-License-Identifier: CECILL-C
// Suggestions, M5-T2 (ADR 0005, sections 2 and 3): untrusted payloads become held suggestions or
// typed refusals; held ones are shown as changeset decorations made of text only, mapped through
// every transaction and stale while the slice of their range differs from the one they were
// added on. The document never changes (invariant 1); nothing is dispatched during a composition.
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { closeHistory, undoDepth } from 'prosemirror-history'
import {
  type Command,
  EditorState,
  Plugin,
  TextSelection,
  type Transaction,
} from 'prosemirror-state'
import { afterEach, describe, expect, it } from 'vitest'
import type { Editor } from '../src/index.ts'
import { type SuggestionEvent, suggestions, suggestionsOf } from '../src/suggestions.ts'
import { testWindow } from './support/dom.ts'
import { br, closeAll, doc, find, h, hr, link, open, p, strong, text } from './support/editing.ts'
import {
  add,
  all,
  caption,
  editorWith,
  heldIds,
  icon,
  image,
  onText,
  state,
} from './support/suggestions.ts'

afterEach(closeAll)

describe('FR-SU1: valid suggestions are held as pending', () => {
  it('FR-SU1: holds a text suggestion without changing the document or the history', () => {
    const { editor, events } = editorWith(doc(p('Hello very long world')))
    const before = editor.getJSON()
    const from = find(editor, 'very long')
    expect(add(editor, onText(editor, 's1', 'very long', { text: 'long' }, 'Shorter'))).toBe('done')
    expect(events).toEqual([{ id: 's1', state: 'pending' }])
    expect(editor.getJSON()).toEqual(before)
    expect(undoDepth(state(editor))).toBe(0)
    expect(suggestionsOf(state(editor))).toEqual([
      {
        id: 's1',
        state: 'pending',
        range: { from, to: from + 9 },
        label: 'Shorter',
        deletes: 'very long',
        inserts: 'long',
        current: true,
      },
    ])
  })

  it('FR-SU1: holds inline and blocks replacements, ranges between blocks included', () => {
    const { editor, events } = editorWith(doc(p('One'), p('Hello world')))
    const inline = onText(editor, 'inline', 'world', {
      inline: [text('world', strong), br, icon('A cat')],
    })
    const blocks = {
      id: 'blocks',
      range: { from: 0, to: 5 },
      expected: 'One',
      replacement: { blocks: [h(2, 'One'), p('Two')] },
    }
    const both = {
      id: 'both',
      range: { from: 0, to: 18 },
      expected: 'One\nHello world',
      replacement: { blocks: [p('Other')] },
    }
    expect(add(editor, inline, blocks, both)).toBe('done')
    expect(events).toEqual([
      { id: 'inline', state: 'pending' },
      { id: 'blocks', state: 'pending' },
      { id: 'both', state: 'pending' },
    ])
    // In document order; of two ranges starting together, the wider first.
    expect(suggestionsOf(state(editor)).map((s) => [s.id, s.inserts])).toEqual([
      ['both', 'Other'],
      ['blocks', 'One\nTwo'],
      ['inline', 'world[hard_break][test_icon: A cat]'],
    ])
  })

  it('FR-SU1: cuts a label to 80 characters, counting code points', () => {
    const { editor } = editorWith(doc(p('Hello world')))
    add(
      editor,
      onText(editor, 'a', 'Hello', { text: 'Hi' }, 'x'.repeat(100)),
      onText(editor, 'b', 'world', { text: 'earth' }, '😀'.repeat(100)),
    )
    const [a, b] = suggestionsOf(state(editor))
    expect(a?.label).toBe('x'.repeat(80))
    expect(b?.label).toBe('😀'.repeat(80))
  })

  it('FR-SU1: an empty list or a list that is not an array is refused, with no event', () => {
    const { editor, events } = editorWith(doc(p('Hello')))
    expect(editor.run('addSuggestions', [])).toBe('refused')
    expect(editor.run('addSuggestions', 'nope')).toBe('refused')
    expect(editor.can('addSuggestions', [{}])).toBe(true)
    expect(events).toEqual([])
  })
})

describe('refusals', () => {
  const valid = (editor: Editor) => onText(editor, 'ok', 'Hello', { text: 'Hi' })

  it('FR-SU2: refuses payloads of the wrong shape with "shape", one event each, and holds the valid ones', () => {
    const { editor, events } = editorWith(doc(p('Hello world')))
    const base = valid(editor)
    const payloads: unknown[] = [
      null,
      'Hello',
      [],
      { ...base, id: '' },
      { ...base, id: 3 },
      { ...base, range: undefined },
      { ...base, range: { from: '1', to: 6 } },
      { ...base, replacement: {} },
      { ...base, replacement: null },
      { ...base, replacement: { text: 'a', inline: [] } },
      { ...base, replacement: { text: 3 } },
      { ...base, replacement: { inline: 'x' } },
      { ...base, replacement: { blocks: {} } },
      { ...base, label: 3 },
      { ...base, expected: undefined },
    ]
    add(editor, ...payloads, base)
    expect(events).toHaveLength(payloads.length + 1)
    expect(events.slice(0, -1).every((event) => event.state === 'refused')).toBe(true)
    expect(events.slice(0, -1).map((event) => 'reason' in event && event.reason)).toEqual(
      payloads.map(() => 'shape'),
    )
    expect(events.slice(0, 5).map((event) => event.id)).toEqual(['', '', '', '', ''])
    expect(events.at(-1)).toEqual({ id: 'ok', state: 'pending' })
    expect(heldIds(editor)).toEqual(['ok'])
  })

  const refusal = (editor: Editor, events: SuggestionEvent[], payload: unknown) => {
    const count = events.length
    add(editor, payload)
    const event = events[count]
    return event && 'reason' in event ? event.reason : event?.state
  }

  it('FR-SU3: refuses ranges outside the document, reversed, not whole, or across an isolating node with "range"', () => {
    const { editor, events } = editorWith(doc(p('Before'), caption('Caption')))
    const size = state(editor).doc.content.size
    const at = (from: number, to: number, expected = '') => ({
      id: `r${from}-${to}`,
      range: { from, to },
      expected,
      replacement: { text: 'x' },
    })
    for (const payload of [
      at(-1, 2),
      at(1, size + 1),
      at(4, 2),
      at(1.5, 3),
      at(Number.NaN, 3),
      at(1, Number.POSITIVE_INFINITY),
      // From a paragraph into the caption, an isolating textblock.
      at(3, 11, 'fore\nCapt'),
    ]) {
      expect(refusal(editor, events, payload), JSON.stringify(payload.range)).toBe('range')
    }
    const boxed = editorWith(doc({ type: 'test_box', content: [p('a')] }, p('b')))
    const across = {
      id: 'box',
      range: { from: 1, to: 8 },
      expected: 'a\nb',
      replacement: { blocks: [] },
    }
    expect(refusal(boxed.editor, boxed.events, across)).toBe('range')
    expect(heldIds(editor)).toEqual([])
  })

  it('FR-SU4: refuses an expected text that differs, with leaves read as U+FFFC, with "mismatch"', () => {
    const { editor, events } = editorWith(doc(p('a', br, 'b'), p('Hello very long world')))
    const leaf = (expected: string) => ({
      id: `leaf-${expected}`,
      range: { from: 1, to: 4 },
      expected,
      replacement: { text: 'ab' },
    })
    expect(refusal(editor, events, leaf('a\nb'))).toBe('mismatch')
    expect(refusal(editor, events, leaf('ab'))).toBe('mismatch')
    expect(refusal(editor, events, leaf('a\uFFFCb'))).toBe('pending')
    const wrong = { ...onText(editor, 'w', 'very long', { text: 'long' }), expected: 'very lang' }
    expect(refusal(editor, events, wrong)).toBe('mismatch')
    expect(events.some((event) => event.state === 'stale')).toBe(false)
    expect(heldIds(editor)).toEqual(['leaf-a\uFFFCb'])
  })

  it('FR-SU5: refuses replacements against the shape rules with "shape"', () => {
    const { editor, events } = editorWith(doc(p('One'), p('Two')))
    const cases: Array<[string, object, { from: number; to: number }, string]> = [
      ['newline', { text: 'a\nb' }, { from: 1, to: 4 }, 'One'],
      ['return', { text: 'a\rb' }, { from: 1, to: 4 }, 'One'],
      ['text across blocks', { text: 'x' }, { from: 2, to: 8 }, 'ne\nTw'],
      ['inline across blocks', { inline: [text('x')] }, { from: 2, to: 8 }, 'ne\nTw'],
      ['blocks inside a textblock', { blocks: [p('x')] }, { from: 1, to: 4 }, 'One'],
      ['blocks from inside a textblock', { blocks: [p('x')] }, { from: 1, to: 5 }, 'One'],
      ['a block in inline', { inline: [p('x')] }, { from: 1, to: 4 }, 'One'],
      ['inline in blocks', { blocks: [text('x')] }, { from: 0, to: 5 }, 'One'],
    ]
    for (const [name, replacement, range, expected] of cases) {
      expect(refusal(editor, events, { id: name, range, expected, replacement }), name).toBe(
        'shape',
      )
    }
    expect(heldIds(editor)).toEqual([])
  })

  it('FR-SU6: refuses what setJSON would refuse, or a slice the parent would not take as it is, with "schema"', () => {
    const { editor, events } = editorWith(doc(p('One'), p('Two')))
    const inline = (content: unknown[]) => ({ inline: content })
    const blocks = (content: unknown[]) => ({ blocks: content })
    const cases: Array<[string, object, boolean]> = [
      ['unknown node', inline([{ type: 'nope' }]), true],
      ['unknown mark', inline([text('x', { type: 'nope' })]), true],
      ['empty text', inline([{ type: 'text', text: '' }]), true],
      ['not a node', inline([42]), true],
      ['hostile link', inline([text('x', link('javascript:alert(1)'))]), true],
      [
        'hostile inline image',
        inline([{ ...icon('A'), attrs: { src: 'javascript:x', alt: 'A' } }]),
        true,
      ],
      ['refused heading level', blocks([h(9, 'x')]), false],
      ['hostile image', blocks([image('javascript:alert(1)')]), false],
      ['svg image', blocks([image('data:image/svg+xml,<svg/>')]), false],
      ['hostile embed', blocks([{ type: 'test_source', attrs: { url: 'javascript:x' } }]), false],
      ['a list item at the top', blocks([{ type: 'li', content: [p('x')] }]), false],
      [
        'a list item where a paragraph goes',
        blocks([{ type: 'list_item', content: [p('x')] }]),
        false,
      ],
      ['no block left', blocks([]), false],
    ]
    for (const [name, replacement, inText] of cases) {
      const payload = inText
        ? { id: name, range: { from: 1, to: 4 }, expected: 'One', replacement }
        : { id: name, range: { from: 0, to: 10 }, expected: 'One\nTwo', replacement }
      expect(refusal(editor, events, payload), name).toBe('schema')
    }
    expect(heldIds(editor)).toEqual([])
  })

  it('FR-SU7: refuses an id already held or repeated in one list with "duplicate", and a change that changes nothing with "unchanged"', () => {
    const { editor, events } = editorWith(doc(p('Hello very long world'), p('Two')))
    add(editor, onText(editor, 'a', 'Hello', { text: 'Hi' }))
    add(
      editor,
      onText(editor, 'a', 'world', { text: 'earth' }),
      onText(editor, 'b', 'world', { text: 'earth' }),
      onText(editor, 'b', 'very', { text: 'so' }),
    )
    const blocks = {
      range: { from: 23, to: 28 },
      expected: 'Two',
      replacement: { blocks: [p('Two')] },
    }
    add(
      editor,
      onText(editor, 'same', 'very long', { text: 'very long' }),
      onText(editor, 'same inline', 'world', { inline: [text('world')] }),
      { id: 'same blocks', ...blocks },
    )
    expect(
      events.map((event) => [event.id, 'reason' in event ? event.reason : event.state]),
    ).toEqual([
      ['a', 'pending'],
      ['a', 'duplicate'],
      ['b', 'pending'],
      ['b', 'duplicate'],
      ['same', 'unchanged'],
      ['same inline', 'unchanged'],
      ['same blocks', 'unchanged'],
    ])
  })
})

describe('FR-SU8, FR-SU9, FR-SU10: showing', () => {
  it('FR-SU8: shows deleted text as del and inserted text as an ins widget of text only', () => {
    const { editor } = editorWith(doc(p('Hello very long world')))
    const before = editor.getJSON()
    add(editor, onText(editor, 's', 'very long', { text: 'short <b>bold</b>' }))
    expect(all(editor, 'del.belisama-suggestion-deleted')).toEqual(['very long'])
    const [ins] = editor.view.dom.querySelectorAll('ins.belisama-suggestion-inserted')
    expect(ins?.getAttribute('contenteditable')).toBe('false')
    expect(ins?.textContent).toBe('short <b>bold</b>')
    expect(ins?.children).toHaveLength(0)
    expect(editor.getJSON()).toEqual(before)
    expect(undoDepth(state(editor))).toBe(0)
  })

  it('FR-SU8: shows an inline leaf as a text placeholder, from its leafText or its type and alt', () => {
    const { editor } = editorWith(doc(p('Hello world')))
    add(
      editor,
      onText(editor, 's', 'world', {
        inline: [icon('A cat'), { type: 'test_mention', attrs: { name: 'ada' } }, br],
      }),
    )
    expect(all(editor, 'ins.belisama-suggestion-inserted')).toEqual([
      '[test_icon: A cat]@ada[hard_break]',
    ])
  })

  it('FR-SU8: shows inserted blocks as block-side widgets, one paragraph of text per block', () => {
    const { editor } = editorWith(doc(p('One'), p('Three')))
    add(editor, {
      id: 's',
      range: { from: 5, to: 5 },
      expected: '',
      replacement: { blocks: [p('Two'), hr, h(2, 'Two and a half')] },
    })
    const widgets = editor.view.dom.querySelectorAll('div.belisama-suggestion-inserted-block')
    expect(widgets).toHaveLength(1)
    const [widget] = widgets
    expect(widget?.getAttribute('contenteditable')).toBe('false')
    expect(
      [...(widget?.children ?? [])].map((child) => [child.tagName, child.textContent]),
    ).toEqual([
      ['P', 'Two'],
      ['P', '[horizontal_rule]'],
      ['P', 'Two and a half'],
    ])
    // Between the two paragraphs of the document, not inside one.
    expect(widget?.previousElementSibling?.textContent).toBe('One')
  })

  it('FR-SU8: shows deleted blocks: their text as del, and a leaf block by a class', () => {
    const { editor } = editorWith(doc(p('One'), hr, p('Two'), p('Three')))
    add(editor, {
      id: 's',
      range: { from: 5, to: 11 },
      expected: '\uFFFC\nTwo',
      replacement: { blocks: [] },
    })
    expect(all(editor, 'del.belisama-suggestion-deleted')).toEqual(['Two'])
    expect(editor.view.dom.querySelectorAll('hr.belisama-suggestion-deleted')).toHaveLength(1)
  })

  it('FR-SU9: a changed link target, heading level or image source shows as a change', () => {
    const { editor, events } = editorWith(
      doc(
        h(1, 'Title'),
        p(text('Read', link('https://a.example/'))),
        image('https://a.example/x.png'),
      ),
    )
    add(
      editor,
      onText(editor, 'link', 'Read', { inline: [text('Read', link('https://b.example/'))] }),
      {
        id: 'level',
        range: { from: 0, to: 7 },
        expected: 'Title',
        replacement: { blocks: [h(2, 'Title')] },
      },
      {
        id: 'source',
        range: { from: 13, to: 14 },
        expected: '\uFFFC',
        replacement: { blocks: [image('https://b.example/x.png')] },
      },
    )
    expect(events.map((event) => event.state)).toEqual(['pending', 'pending', 'pending'])
    expect(all(editor, 'del.belisama-suggestion-deleted')).toEqual(['Title', 'Read'])
    expect(all(editor, 'ins.belisama-suggestion-inserted')).toEqual(['Read'])
    expect(all(editor, '.belisama-suggestion-inserted-block')).toEqual([
      'Title',
      '[test_image: A cat]',
    ])
    expect(editor.view.dom.querySelectorAll('img.belisama-suggestion-deleted')).toHaveLength(1)
  })

  it('FR-SU10: showing a figure-like, an embed-like or an inline image suggestion creates no element that loads', () => {
    const { editor } = editorWith(doc(p('Hello world')))
    const created: string[] = []
    const document = editor.view.dom.ownerDocument
    const createElement = document.createElement.bind(document)
    const createElementNS = document.createElementNS.bind(document)
    document.createElement = ((name: string, options?: ElementCreationOptions) => {
      created.push(name.toLowerCase())
      return createElement(name, options)
    }) as typeof document.createElement
    document.createElementNS = ((namespace: string | null, name: string) => {
      created.push(name.toLowerCase())
      return createElementNS(namespace, name)
    }) as typeof document.createElementNS
    try {
      add(
        editor,
        {
          id: 'figure',
          range: { from: 13, to: 13 },
          expected: '',
          replacement: {
            blocks: [
              image('https://tracker.example/pixel.png'),
              { type: 'test_source', attrs: { url: 'https://tracker.example/page' } },
            ],
          },
        },
        onText(editor, 'icon', 'world', { inline: [icon('Pixel')] }),
      )
    } finally {
      document.createElement = createElement
      document.createElementNS = createElementNS
    }
    const loading = [
      'img',
      'iframe',
      'video',
      'audio',
      'source',
      'link',
      'script',
      'picture',
      'object',
      'embed',
    ]
    expect(created.filter((name) => loading.includes(name))).toEqual([])
    expect(editor.view.dom.querySelectorAll(loading.join(','))).toHaveLength(0)
    expect(all(editor, '.belisama-suggestion-inserted-block p')).toEqual([
      '[test_image: A cat]',
      '[test_source]',
    ])
    expect(all(editor, 'ins.belisama-suggestion-inserted')).toEqual(['[test_icon: Pixel]'])
  })
})

describe('FR-SU11, FR-SU12: mapping and staleness', () => {
  const edit = (editor: Editor, change: (tr: ReturnType<typeof state>['tr']) => void) => {
    const tr = state(editor).tr
    change(tr)
    editor.view.dispatch(tr)
  }
  const states = (editor: Editor) => suggestionsOf(state(editor)).map((s) => [s.id, s.state])

  it('FR-SU11: typing outside or exactly at an edge moves the range and keeps it pending', () => {
    const { editor, events } = editorWith(doc(p('Hello very long world')))
    add(editor, onText(editor, 's', 'very long', { text: 'long' }))
    const from = find(editor, 'very long')
    edit(editor, (tr) => tr.insertText('A', 1)) // before
    edit(editor, (tr) => tr.insertText('B', from + 1)) // exactly at the start edge
    edit(editor, (tr) => tr.insertText('C', from + 11)) // exactly at the end edge
    edit(editor, (tr) => tr.insertText('D', state(editor).doc.content.size - 1)) // after
    expect(editor.getJSON()).toEqual(doc(p('AHello Bvery longC worldD')))
    const [held] = suggestionsOf(state(editor))
    expect(held?.range).toEqual({ from: from + 2, to: from + 11 })
    expect(held?.state).toBe('pending')
    expect(events).toEqual([{ id: 's', state: 'pending' }])
    expect(all(editor, 'del.belisama-suggestion-deleted')).toEqual(['very '])
  })

  it('FR-SU11: a change inside makes it stale, still shown; undo makes it pending again', () => {
    const { editor, events } = editorWith(doc(p('Hello very long world')))
    add(editor, onText(editor, 's', 'very long', { text: 'short' }))
    const from = find(editor, 'very long')
    edit(editor, (tr) => tr.insertText('X', from + 2))
    expect(states(editor)).toEqual([['s', 'stale']])
    expect(editor.view.dom.querySelectorAll('.belisama-suggestion-stale').length).toBeGreaterThan(0)
    expect(all(editor, 'del.belisama-suggestion-deleted')).toEqual(['veXry long'])
    expect(editor.run('undo')).toBe('done')
    expect(states(editor)).toEqual([['s', 'pending']])
    expect(editor.view.dom.querySelectorAll('.belisama-suggestion-stale')).toHaveLength(0)
    expect(events.map((event) => event.state)).toEqual(['pending', 'stale', 'pending'])
  })

  it('FR-SU11: a mark or an attribute changed inside makes it stale, which step maps alone would miss', () => {
    const { editor, events } = editorWith(doc(h(1, 'Title'), p('Hello very long world')))
    add(editor, onText(editor, 'text', 'very long', { text: 'long' }), {
      id: 'block',
      range: { from: 0, to: 7 },
      expected: 'Title',
      replacement: { blocks: [p('Title')] },
    })
    const from = find(editor, 'very long')
    edit(editor, (tr) => tr.addMark(from, from + 4, state(editor).schema.mark('strong')))
    edit(editor, (tr) => tr.setNodeMarkup(0, undefined, { level: 2 }))
    expect(states(editor)).toEqual([
      ['block', 'stale'],
      ['text', 'stale'],
    ])
    editor.run('undo')
    editor.run('undo')
    expect(states(editor)).toEqual([
      ['block', 'pending'],
      ['text', 'pending'],
    ])
    expect(events.filter((event) => event.state === 'stale')).toHaveLength(2)
  })

  it('FR-SU11: a range whose text is deleted is stale, and pending again when undo restores it', () => {
    const { editor } = editorWith(doc(p('Hello very long world')))
    add(editor, onText(editor, 's', 'very long', { text: 'long' }))
    const from = find(editor, 'very long')
    edit(editor, (tr) => closeHistory(tr.delete(from - 1, from + 10)))
    expect(states(editor)).toEqual([['s', 'stale']])
    edit(editor, (tr) => closeHistory(tr.insertText('Z', from - 1)))
    expect(states(editor)).toEqual([['s', 'stale']])
    editor.run('undo')
    expect(states(editor)).toEqual([['s', 'stale']])
    editor.run('undo')
    expect(states(editor)).toEqual([['s', 'pending']])
    expect(suggestionsOf(state(editor))[0]?.range).toEqual({ from, to: from + 9 })
  })

  it('FR-SU11: a range replaced with a wider one from the same start is pending again when undo restores it', () => {
    const { editor } = editorWith(doc(p('Hello very long world')))
    add(editor, onText(editor, 's', 'very', { text: 'so' }))
    const from = find(editor, 'very')
    edit(editor, (tr) => tr.insertText('short', from, from + 9))
    expect(states(editor)).toEqual([['s', 'stale']])
    expect(suggestionsOf(state(editor))[0]?.range).toEqual({ from, to: from })
    editor.run('undo')
    expect(states(editor)).toEqual([['s', 'pending']])
    expect(suggestionsOf(state(editor))[0]?.range).toEqual({ from, to: from + 4 })
  })

  it('FR-SU11: a stale suggestion is not pending again where its text lies inside its grown range (B1, repro 1)', () => {
    const { editor, events } = editorWith(doc(p('one three five')))
    add(editor, onText(editor, 's', 'three', { text: 'four' }))
    edit(editor, (tr) => tr.insertText('e', find(editor, 'three') + 4)) // "threee": stale
    edit(editor, (tr) => tr.insertText('!', state(editor).doc.content.size - 1)) // elsewhere
    expect(states(editor)).toEqual([['s', 'stale']])
    expect(editor.run('applySuggestion', 's')).toBe('refused')
    expect(editor.getJSON()).toEqual(doc(p('one threee five!')))
    expect(events.map((event) => event.state)).toEqual(['pending', 'stale'])
  })

  it('FR-SU11: a stale suggestion is not pending again on the same text typed next to it (B1, repro 2)', () => {
    const { editor, events } = editorWith(doc(p('the cat sat')))
    add(editor, onText(editor, 's', 'cat', { text: 'dog' }))
    const from = find(editor, 'cat')
    edit(editor, (tr) => tr.insertText('cow', from, from + 3))
    edit(editor, (tr) => tr.insertText(' and cat', from + 3))
    expect(states(editor)).toEqual([['s', 'stale']])
    expect(editor.run('applySuggestion', 's')).toBe('refused')
    expect(editor.getJSON()).toEqual(doc(p('the cow and cat sat')))
    expect(events.map((event) => event.state)).toEqual(['pending', 'stale'])
  })

  it('FR-SU11: a stale suggestion is pending again only when its whole range holds the kept slice', () => {
    const { editor } = editorWith(doc(p('Hello very long world')))
    add(editor, onText(editor, 's', 'very long', { text: 'long' }))
    const from = find(editor, 'very long')
    const range = () => suggestionsOf(state(editor))[0]?.range
    // Its text deleted exactly, then typed again by hand at the same place: still stale.
    edit(editor, (tr) => tr.delete(from, from + 9))
    edit(editor, (tr) => tr.insertText('very long', from))
    expect(editor.getJSON()).toEqual(doc(p('Hello very long world')))
    expect(states(editor)).toEqual([['s', 'stale']])
    expect(editor.run('applySuggestion', 's')).toBe('refused')
    // Typed next to its kept text after a change inside: still stale while the range differs.
    editor.run('ignoreSuggestion', 's')
    add(editor, onText(editor, 't', 'long', { text: 'short' }))
    const at = find(editor, 'long')
    edit(editor, (tr) => tr.insertText('X', at + 2))
    edit(editor, (tr) => tr.insertText('long', at + 5))
    edit(editor, (tr) => tr.insertText('long', at))
    expect(states(editor)).toEqual([['t', 'stale']])
    expect(range()).toEqual({ from: at + 4, to: at + 9 })
  })

  it('FR-SU11: an undo makes a stale suggestion pending again on exactly the span it restored, a redo never', () => {
    const { editor } = editorWith(doc(p('Hello very long world')))
    add(editor, onText(editor, 's', 'very long', { text: 'long' }))
    const from = find(editor, 'very long')
    const range = () => suggestionsOf(state(editor))[0]?.range
    // Its text deleted exactly (a selected word deleted), then undone.
    edit(editor, (tr) => tr.delete(from, from + 9))
    expect([states(editor), range()]).toEqual([[['s', 'stale']], { from, to: from }])
    editor.run('undo')
    expect([states(editor), range()]).toEqual([[['s', 'pending']], { from, to: from + 9 }])
    // A deletion across its start edge, then undone.
    edit(editor, (tr) => tr.delete(from - 2, from + 2))
    expect(states(editor)).toEqual([['s', 'stale']])
    editor.run('undo')
    expect([states(editor), range()]).toEqual([[['s', 'pending']], { from, to: from + 9 }])
    // Deleted, then typed again as a separate undo step: a redo brings back typed text, not the range.
    edit(editor, (tr) => closeHistory(tr.delete(from, from + 9)))
    edit(editor, (tr) => closeHistory(tr.insertText('very long', from)))
    expect(states(editor)).toEqual([['s', 'stale']])
    editor.run('undo')
    expect(states(editor)).toEqual([['s', 'stale']])
    editor.run('undo')
    expect([states(editor), range()]).toEqual([[['s', 'pending']], { from, to: from + 9 }])
    editor.run('redo')
    editor.run('redo')
    expect(editor.getJSON()).toEqual(doc(p('Hello very long world')))
    expect(states(editor)).toEqual([['s', 'stale']])
  })

  it('FR-SU11: an undo restoring other text of the same size where a lost edge waits leaves it stale (B1′)', () => {
    const { editor } = editorWith(doc(p('one three five eels and more')))
    add(editor, onText(editor, 's', 'three', { text: 'four' }))
    const from = find(editor, 'three')
    edit(editor, (tr) => closeHistory(tr.delete(from + 3, from + 11))) // "ee five "
    expect(editor.getJSON()).toEqual(doc(p('one threels and more')))
    edit(editor, (tr) => closeHistory(tr.delete(from + 3, from + 11))) // "eels and", as long
    expect(editor.getJSON()).toEqual(doc(p('one thr more')))
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(p('one threels and more')))
    expect(states(editor)).toEqual([['s', 'stale']])
    expect(editor.run('applySuggestion', 's')).toBe('refused')
    expect(editor.getJSON()).toEqual(doc(p('one threels and more')))
    editor.run('undo')
    expect(states(editor)).toEqual([['s', 'pending']])
    expect(suggestionsOf(state(editor))[0]?.range).toEqual({ from, to: from + 5 })
  })

  it('FR-SU11: an edge deleted with its text, then by a change outside the history, stays stale for good', () => {
    // The same text deleted earlier at that spot, and undone after a change the history only
    // rebases over, must not bring the edge back between letters that were never its own.
    const { editor } = editorWith(doc(p('xababy')))
    edit(editor, (tr) => closeHistory(tr.delete(2, 4)))
    add(editor, { id: 's', range: { from: 1, to: 3 }, expected: 'xa', replacement: { text: 'z' } })
    edit(editor, (tr) => tr.delete(2, 4).setMeta('addToHistory', false))
    expect(editor.getJSON()).toEqual(doc(p('xy')))
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(p('xaby')))
    expect(states(editor)).toEqual([['s', 'stale']])
    expect(editor.run('applySuggestion', 's')).toBe('refused')
  })

  it('FR-SU11: undoing one by one the changes made where a lost edge waits restores it', () => {
    const { editor } = editorWith(doc(p('one three five')))
    add(editor, onText(editor, 's', 'three', { text: 'four' }))
    const from = find(editor, 'three')
    const range = () => suggestionsOf(state(editor))[0]?.range
    // The last letter deleted, then the space after it, at the same spot.
    edit(editor, (tr) => closeHistory(tr.delete(from + 4, from + 5)))
    edit(editor, (tr) => closeHistory(tr.delete(from + 4, from + 5)))
    editor.run('undo')
    expect(states(editor)).toEqual([['s', 'stale']])
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(p('one three five')))
    expect([states(editor), range()]).toEqual([[['s', 'pending']], { from, to: from + 5 }])
    // Text deleted across its start, other text typed there and deleted, then three undos.
    edit(editor, (tr) => closeHistory(tr.delete(from - 2, from + 2))) // "e th"
    edit(editor, (tr) => closeHistory(tr.insertText('XYZW', from - 2)))
    edit(editor, (tr) => closeHistory(tr.delete(from - 2, from + 2)))
    for (let i = 0; i < 3; i++) editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(p('one three five')))
    expect([states(editor), range()]).toEqual([[['s', 'pending']], { from, to: from + 5 }])
  })

  it('FR-SU11: changes at a lost edge that the history merges into one undo step leave it stale (known limit)', () => {
    const { editor } = editorWith(doc(p('one three five')))
    add(editor, onText(editor, 's', 'three', { text: 'four' }))
    const from = find(editor, 'three')
    // The last letter deleted, then the space after it, in one undo group: one merged undo step.
    edit(editor, (tr) => tr.delete(from + 4, from + 5))
    edit(editor, (tr) => tr.delete(from + 4, from + 5))
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(p('one three five')))
    expect(states(editor)).toEqual([['s', 'stale']])
    expect(editor.run('applySuggestion', 's')).toBe('refused')
    // Its text deleted, then a letter typed there, in one undo group.
    editor.run('ignoreSuggestion', 's')
    add(editor, onText(editor, 't', 'three', { text: 'four' }))
    edit(editor, (tr) => closeHistory(tr.delete(from, from + 5)))
    edit(editor, (tr) => tr.insertText('Z', from))
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(p('one three five')))
    expect(states(editor)).toEqual([['t', 'stale']])
  })

  it('FR-SU11: an insertion point stays pending when text is typed exactly there', () => {
    const { editor } = editorWith(doc(p('Hello world')))
    add(editor, { id: 'i', range: { from: 6, to: 6 }, expected: '', replacement: { text: ',' } })
    edit(editor, (tr) => tr.insertText('!', 6))
    expect(states(editor)).toEqual([['i', 'pending']])
  })

  it('FR-SU11: an insertion point is stale when the text around it is deleted, and pending again on undo (M1)', () => {
    const { editor, events } = editorWith(doc(p('Hello world, friends')))
    add(editor, { id: 'i', range: { from: 6, to: 6 }, expected: '', replacement: { text: ',' } })
    edit(editor, (tr) => tr.delete(3, 13))
    expect(states(editor)).toEqual([['i', 'stale']])
    expect(editor.run('applySuggestion', 'i')).toBe('refused')
    expect(editor.getJSON()).toEqual(doc(p('He friends')))
    editor.run('undo')
    expect(states(editor)).toEqual([['i', 'pending']])
    expect(suggestionsOf(state(editor))[0]?.range).toEqual({ from: 6, to: 6 })
    expect(events.map((event) => event.state)).toEqual(['pending', 'stale', 'pending'])
  })

  it('FR-SU11: an insertion point is stale once text on either side of it is deleted, and pending again when undos reverse it (M1′)', () => {
    const { editor } = editorWith(doc(p('Hello world, friends')))
    add(editor, { id: 'i', range: { from: 6, to: 6 }, expected: '', replacement: { text: ',' } })
    const range = () => suggestionsOf(state(editor))[0]?.range
    edit(editor, (tr) => closeHistory(tr.delete(4, 6))) // before it
    expect([states(editor), range()]).toEqual([[['i', 'stale']], { from: 4, to: 4 }])
    editor.run('undo')
    expect([states(editor), range()]).toEqual([[['i', 'pending']], { from: 6, to: 6 }])
    edit(editor, (tr) => closeHistory(tr.delete(6, 8))) // after it
    expect(states(editor)).toEqual([['i', 'stale']])
    editor.run('undo')
    expect([states(editor), range()]).toEqual([[['i', 'pending']], { from: 6, to: 6 }])
    // Its context deleted by two transactions, one on each side: never applied in between.
    edit(editor, (tr) => closeHistory(tr.delete(3, 6)))
    edit(editor, (tr) => closeHistory(tr.delete(3, 10)))
    expect(editor.getJSON()).toEqual(doc(p('He friends')))
    expect(states(editor)).toEqual([['i', 'stale']])
    expect(editor.run('applySuggestion', 'i')).toBe('refused')
    editor.run('undo')
    expect(states(editor)).toEqual([['i', 'stale']])
    editor.run('undo')
    expect([states(editor), range()]).toEqual([[['i', 'pending']], { from: 6, to: 6 }])
    // Backspace three times, then Delete seven times, each its own undo step, then ten undos.
    for (const at of [6, 5, 4]) edit(editor, (tr) => closeHistory(tr.delete(at - 1, at)))
    for (let i = 0; i < 7; i++) edit(editor, (tr) => closeHistory(tr.delete(3, 4)))
    expect(editor.getJSON()).toEqual(doc(p('He friends')))
    expect(editor.run('applySuggestion', 'i')).toBe('refused')
    for (let i = 0; i < 10; i++) editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(p('Hello world, friends')))
    expect([states(editor), range()]).toEqual([[['i', 'pending']], { from: 6, to: 6 }])
    // The same keys as one undo group: the history merges them into one undo step (known limit).
    for (const at of [6, 5, 4]) edit(editor, (tr) => tr.delete(at - 1, at))
    for (let i = 0; i < 7; i++) edit(editor, (tr) => tr.delete(3, 4))
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(p('Hello world, friends')))
    expect(states(editor)).toEqual([['i', 'stale']])
    editor.run('ignoreSuggestion', 'i')
    add(editor, { id: 'i', range: { from: 6, to: 6 }, expected: '', replacement: { text: ',' } })
    // Both sides in one transaction.
    edit(editor, (tr) => tr.delete(6, 7).delete(5, 6))
    expect(states(editor)).toEqual([['i', 'stale']])
  })

  it('FR-SU11: a stale suggestion shows its pieces where they went; those whose content went are dropped', () => {
    const { editor } = editorWith(
      doc(p('Intro'), image('https://a.example/x.png'), p('Hello world')),
    )
    add(
      editor,
      {
        id: 'source',
        range: { from: 7, to: 8 },
        expected: '\uFFFC',
        replacement: { blocks: [image('https://b.example/x.png')] },
      },
      onText(editor, 'text', 'world', { text: 'earth' }),
    )
    expect(editor.view.dom.querySelectorAll('img.belisama-suggestion-deleted')).toHaveLength(1)
    edit(editor, (tr) => tr.insertText('Big ', 1).delete(11, 12))
    expect(states(editor)).toEqual([
      ['source', 'stale'],
      ['text', 'pending'],
    ])
    // The image went: its piece is dropped; the widget of the new image stays, marked stale.
    expect(all(editor, '.belisama-suggestion-inserted-block.belisama-suggestion-stale')).toEqual([
      '[test_image: A cat]',
    ])
    const world = find(editor, 'world')
    edit(editor, (tr) => tr.delete(world - 1, world + 5))
    expect(states(editor)).toEqual([
      ['source', 'stale'],
      ['text', 'stale'],
    ])
    expect(all(editor, 'del.belisama-suggestion-deleted')).toEqual([])
    expect(all(editor, 'ins.belisama-suggestion-stale')).toEqual(['earth'])
  })

  it('FR-SU12: overlapping suggestions are both held and shown; replacing one range makes the other stale', () => {
    const { editor, events } = editorWith(doc(p('Hello very long world')))
    const outer = onText(editor, 'outer', 'very long world', { text: 'long world' })
    const inner = onText(editor, 'inner', 'long', { text: 'short' })
    add(editor, outer, inner)
    expect(states(editor)).toEqual([
      ['outer', 'pending'],
      ['inner', 'pending'],
    ])
    expect(all(editor, 'del.belisama-suggestion-deleted').join('')).toContain('very ')
    expect(all(editor, 'ins.belisama-suggestion-inserted')).toContain('short')
    edit(editor, (tr) => tr.insertText('short', inner.range.from, inner.range.to))
    expect(states(editor)).toEqual([
      ['outer', 'stale'],
      ['inner', 'stale'],
    ])
    expect(events.map((event) => [event.id, event.state])).toEqual([
      ['outer', 'pending'],
      ['inner', 'pending'],
      ['outer', 'stale'],
      ['inner', 'stale'],
    ])
  })
})

describe('state-only transactions and compositions', () => {
  it('FR-SU13: adding is one transaction of metadata only, out of the history, that does not split an undo group', () => {
    const { editor } = editorWith(doc(p('Hello')))
    const { view } = editor
    const seen: Array<{ steps: number; addToHistory: unknown }> = []
    const dispatch = view.dispatch.bind(view)
    view.dispatch = (tr) => {
      seen.push({ steps: tr.steps.length, addToHistory: tr.getMeta('addToHistory') })
      dispatch(tr)
    }
    view.dispatch(state(editor).tr.insertText('a', 6))
    add(editor, onText(editor, 's', 'Hello', { text: 'Hi' }))
    view.dispatch(state(editor).tr.insertText('b', 7))
    expect(seen).toEqual([
      { steps: 1, addToHistory: undefined },
      { steps: 0, addToHistory: false },
      { steps: 1, addToHistory: undefined },
    ])
    editor.run('undo')
    expect(editor.getJSON()).toEqual(doc(p('Hello')))
    expect(heldIds(editor)).toEqual(['s'])
  })

  it('FR-SU14: addSuggestions during a composition is queued, then checked against the state after compositionend', async () => {
    const { editor, events } = editorWith(doc(p('Hello world')))
    const compose = (phase: string) =>
      editor.view.dom.dispatchEvent(
        new testWindow.CompositionEvent(phase, { bubbles: true }) as unknown as Event,
      )
    compose('compositionstart')
    expect(editor.view.composing).toBe(true)
    const payload = onText(editor, 's', 'world', { text: 'earth' })
    let dispatched = 0
    const dispatch = editor.view.dispatch.bind(editor.view)
    editor.view.dispatch = (tr) => {
      dispatched++
      dispatch(tr)
    }
    expect(add(editor, payload, onText(editor, 't', 'Hello', { text: 'Hi' }))).toBe('queued')
    expect(dispatched).toBe(0)
    expect(events).toEqual([])
    // The composition changed the text under the first payload: it is checked against that state.
    dispatch(state(editor).tr.insertText('W', payload.range.from, payload.range.from + 1))
    compose('compositionend')
    for (let i = 0; i < 3; i++) await Promise.resolve()
    expect(events).toEqual([
      { id: 's', state: 'refused', reason: 'mismatch' },
      { id: 't', state: 'pending' },
    ])
  })
})

describe('outcomes and suggestionsOf', () => {
  it('FR-SU17: outcomes come from the plugin view, never from applying a state', () => {
    const { editor } = editorWith(doc(p('Hello')))
    const events: SuggestionEvent[] = []
    const feature = suggestions({ onEvent: (event) => events.push(event) })
    const [plugin] =
      feature.plugins?.({
        schema: state(editor).schema,
        strings: {} as never,
        idPrefix: 'x',
        announce: () => {},
        run: () => 'refused',
        can: () => false,
        hostKey: () => false,
      }) ?? []
    let bare = EditorState.create({ doc: state(editor).doc, plugins: plugin ? [plugin] : [] })
    const command = feature.commands?.addSuggestions as unknown as (list: unknown[]) => Command
    const applied = command([
      { id: 's', range: { from: 1, to: 6 }, expected: 'Hello', replacement: { text: 'Hi' } },
      { id: 'bad' },
    ])(bare, (tr) => {
      bare = bare.apply(tr)
    })
    expect(applied).toBe(true)
    expect(suggestionsOf(bare).map((s) => s.id)).toEqual(['s'])
    expect(events).toEqual([])
  })

  it('FR-SU17: the outcomes of appended transactions reach the host with the one they follow', () => {
    const events: SuggestionEvent[] = []
    const feature = suggestions({ onEvent: (event) => events.push(event) })
    const command = feature.commands?.addSuggestions as unknown as (list: unknown[]) => Command
    const follower = {
      name: 'follower',
      plugins: () => [
        new Plugin({
          appendTransaction(trs, _, next) {
            if (!trs.some((tr) => tr.docChanged)) return null
            let appended: Transaction | null = null
            const payload = {
              id: 't',
              range: { from: 1, to: 2 },
              expected: 'H',
              replacement: { text: 'J' },
            }
            command([payload])(next, (tr) => {
              appended = tr
            })
            return appended
          },
        }),
      ],
    }
    const editor = open(doc(p('Hello world')), { features: [feature, follower] })
    add(editor, onText(editor, 's', 'world', { text: 'earth' }))
    editor.view.dispatch(state(editor).tr.insertText('X', find(editor, 'world') + 2))
    expect(events).toEqual([
      { id: 's', state: 'pending' },
      { id: 's', state: 'stale' },
      { id: 't', state: 'pending' },
    ])
  })

  it('FR-SU21: labels and texts holding markup stay text', () => {
    const { editor } = editorWith(doc(p('Hello world')))
    const label = '<img src=x onerror=alert(1)>'
    add(editor, onText(editor, 's', 'world', { text: '<script>alert(1)</script>' }, label))
    expect(suggestionsOf(state(editor))[0]?.label).toBe(label)
    expect(editor.view.dom.querySelectorAll('img, script')).toHaveLength(0)
    expect(all(editor, 'ins')).toEqual(['<script>alert(1)</script>'])
  })

  it('FR-SU22: lists the suggestions in document order with the current one, and nothing without the plugin', () => {
    const { editor } = editorWith(doc(p('Hello very long world')))
    add(
      editor,
      onText(editor, 'world', 'world', { text: 'earth' }),
      onText(editor, 'outer', 'very long', { text: 'long' }),
      onText(editor, 'inner', 'long', { text: 'short' }),
    )
    const order = () => suggestionsOf(state(editor)).map((s) => s.id)
    const current = () => suggestionsOf(state(editor)).find((s) => s.current)?.id
    expect(order()).toEqual(['outer', 'inner', 'world'])
    expect(current()).toBe('outer') // the caret is in none: the first in document order
    const caret = (pos: number) =>
      editor.view.dispatch(
        state(editor).tr.setSelection(TextSelection.create(state(editor).doc, pos)),
      )
    caret(find(editor, 'long') + 2)
    expect(current()).toBe('inner')
    caret(find(editor, 'very') + 1)
    expect(current()).toBe('outer')
    caret(find(editor, 'world') + 5)
    expect(current()).toBe('world')
    const before = state(editor)
    expect(suggestionsOf(before)).toEqual(suggestionsOf(before))
    expect(state(editor)).toBe(before)
    const plain = open(doc(p('Hello')))
    expect(suggestionsOf(plain.view.state)).toEqual([])
    // A loaded document starts a new state, without suggestions.
    editor.setJSON(doc(p('Hello very long world')))
    expect(suggestionsOf(state(editor))).toEqual([])
  })
})
