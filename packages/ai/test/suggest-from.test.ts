// SPDX-License-Identifier: CECILL-C
// FR-AI1 and FR-AI2 (M5 specification; ADR 0005, section 7): the answer schema, and a model's
// answer — untrusted — turned into suggestions by finding each quote in the document, exactly
// after NFC normalisation, inside one textblock. Positions given by a model are never used.
import './support/editing.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { afterEach, describe, expect, it, vi } from 'vitest'
import { answerSchema, packageName, suggestFrom } from '../src/index.ts'
import {
  blockquote,
  br,
  closeAll,
  doc,
  icon,
  open,
  p,
  stateOf,
  strong,
  text,
} from './support/editing.ts'

afterEach(closeAll)

const answer = (...suggestions: unknown[]) => ({ suggestions })

describe('@belisama/ai entry point', () => {
  it('exposes its package name', () => {
    expect(packageName).toBe('@belisama/ai')
  })
})

describe('FR-AI1: answerSchema', () => {
  it('FR-AI1: is a JSON Schema for a list of { quote, replacement, label? }', () => {
    expect(answerSchema).toMatchObject({
      type: 'object',
      required: ['suggestions'],
      additionalProperties: false,
      properties: {
        suggestions: {
          type: 'array',
          items: {
            type: 'object',
            required: ['quote', 'replacement'],
            additionalProperties: false,
            properties: {
              quote: { type: 'string' },
              replacement: { type: 'string' },
              label: { type: 'string' },
            },
          },
        },
      },
    })
    expect(JSON.parse(JSON.stringify(answerSchema))).toEqual(answerSchema) // plain JSON
    expect(Object.isFrozen(answerSchema)).toBe(true)
    const items = (answerSchema.properties as { suggestions: { items: object } }).suggestions.items
    expect(Object.isFrozen(items)).toBe(true)
  })
})

describe('FR-AI2: suggestFrom', () => {
  it('FR-AI2: a quote found once becomes a suggestion whose range comes from the document', () => {
    const state = stateOf(doc(p('A very long sentence.'), p('Another one.')))
    const result = suggestFrom(
      answer(
        { quote: 'very long', replacement: 'short', label: 'Shorter', from: 0, to: 99 },
        { quote: 'Another', replacement: 'A second', label: null },
      ),
      state,
    )
    expect(result).toEqual({
      suggestions: [
        {
          id: 'ai-0',
          range: { from: 3, to: 12 },
          expected: 'very long',
          replacement: { text: 'short' },
          label: 'Shorter',
        },
        {
          id: 'ai-1',
          range: { from: 24, to: 31 },
          expected: 'Another',
          replacement: { text: 'A second' },
        },
      ],
      refused: [],
    })
    expect(state.doc.textBetween(3, 12)).toBe('very long')
  })

  it('FR-AI2: the suggestions are those core holds, and applying one gives the expected text', () => {
    const { editor, events } = open(doc(p('Hello ', text('bold', strong), ' world')))
    const { suggestions } = suggestFrom(
      answer({ quote: 'bold world', replacement: 'brave world' }),
      editor.view.state,
      { idPrefix: 'request-7' },
    )
    expect(editor.run('addSuggestions', suggestions)).toBe('done')
    expect(events).toEqual([{ id: 'request-7-0', state: 'pending' }])
    expect(editor.run('applySuggestion', 'request-7-0')).toBe('done')
    expect(editor.getJSON()).toEqual(doc(p('Hello ', text('brave world', strong))))
  })

  it('FR-AI2: zero or several matches are refused with anchor', () => {
    const state = stateOf(doc(p('the cat and the dog'), p('aaa')))
    const result = suggestFrom(
      answer(
        { quote: 'the', replacement: 'a' },
        { quote: 'bird', replacement: 'fish' },
        { quote: 'aa', replacement: 'b' }, // overlapping matches count
        { quote: 'cat', replacement: 'kitten' },
      ),
      state,
    )
    expect(result.refused).toEqual([
      { index: 0, reason: 'anchor' },
      { index: 1, reason: 'anchor' },
      { index: 2, reason: 'anchor' },
    ])
    expect(result.suggestions.map((s) => [s.id, s.expected])).toEqual([['ai-3', 'cat']])
  })

  it('FR-AI2: a quote across textblocks is never found, whatever separates them', () => {
    const state = stateOf(doc(p('The end.'), blockquote(p('A start.'))))
    const quotes = ['end.\n\nA start', 'end.\nA start', 'end. A start', 'end.A start']
    const result = suggestFrom(
      answer(...quotes.map((quote) => ({ quote, replacement: 'x' }))),
      state,
    )
    expect(result.suggestions).toEqual([])
    expect(result.refused.map((r) => r.reason)).toEqual(['anchor', 'anchor', 'anchor', 'anchor'])
  })

  it('FR-AI2: matching is exact after NFC normalisation, and expected keeps the document text', () => {
    const decomposed = 'Cafe\u0301 au lait'
    const state = stateOf(doc(p(decomposed), p('Déjà vu')))
    const result = suggestFrom(
      answer(
        { quote: 'Café', replacement: 'Thé' }, // composed quote, decomposed text
        { quote: 'De\u0301ja\u0300', replacement: 'Already' }, // decomposed quote, composed text
        { quote: 'Cafe', replacement: 'Bar' }, // stops inside a character
        { quote: 'cafe\u0301', replacement: 'x' }, // not case-insensitive
      ),
      state,
    )
    expect(result.suggestions.map((s) => [s.range, s.expected])).toEqual([
      [{ from: 1, to: 6 }, 'Cafe\u0301'],
      [{ from: 16, to: 20 }, 'Déjà'],
    ])
    expect(result.refused).toEqual([
      { index: 2, reason: 'anchor' },
      { index: 3, reason: 'anchor' },
    ])
  })

  it('FR-AI2: a match must start and end between whole characters, combining marks included', () => {
    const state = stateOf(doc(p('a\u0300\u0301 b')))
    const result = suggestFrom(answer({ quote: '\u00e0', replacement: 'x' }), state)
    expect(result).toEqual({ suggestions: [], refused: [{ index: 0, reason: 'anchor' }] })
  })

  it('FR-AI2: decomposed Hangul is matched whole, and an inline leaf reads as U+FFFC', () => {
    const state = stateOf(doc(p('\u1100\u1161\u11a8 x'), p('Look ', icon, ' here', br, 'now')))
    const result = suggestFrom(
      answer(
        { quote: '\uac01', replacement: 'y' },
        { quote: '\u1100\u1161', replacement: 'y' }, // part of one syllable
        { quote: 'Look \ufffc here\ufffcnow', replacement: 'Look' },
      ),
      state,
    )
    expect(result.suggestions.map((s) => [s.id, s.range, s.expected])).toEqual([
      ['ai-0', { from: 1, to: 4 }, '\u1100\u1161\u11a8'],
      ['ai-2', { from: 8, to: 23 }, 'Look \ufffc here\ufffcnow'],
    ])
    expect(result.refused).toEqual([{ index: 1, reason: 'anchor' }])
  })

  it('FR-AI2: with a range, quotes are looked for inside it only', () => {
    const state = stateOf(doc(p('the cat'), p('the dog')))
    const result = suggestFrom(answer({ quote: 'the', replacement: 'a' }), state, {
      range: { from: 10, to: 18 },
    })
    expect(result.suggestions.map((s) => s.range)).toEqual([{ from: 10, to: 13 }])
    const cut = suggestFrom(answer({ quote: 'the dog', replacement: 'a' }), state, {
      range: { from: 11, to: 18 },
    })
    expect(cut.refused).toEqual([{ index: 0, reason: 'anchor' }])
  })

  it('FR-AI2: refuses malformed answers as a whole, with the index null', () => {
    const state = stateOf(doc(p('Hello')))
    const huge = `{"suggestions":[${'{"quote":"Hello","replacement":"Hi"},'.repeat(60_000)}]}`
    for (const bad of [
      null,
      undefined,
      42,
      'not JSON',
      '[]',
      huge,
      [],
      { suggestions: 'Hello' },
      { suggestions: { length: 1, 0: { quote: 'Hello', replacement: 'Hi' } } },
      { items: [] },
      answer(...Array.from({ length: 201 }, () => ({ quote: 'Hello', replacement: 'Hi' }))),
      Object.create({ suggestions: [{ quote: 'Hello', replacement: 'Hi' }] }),
    ]) {
      expect(suggestFrom(bad, state), String(bad)).toEqual({
        suggestions: [],
        refused: [{ index: null, reason: 'shape' }],
      })
    }
  })

  it('FR-AI2: a hostile list — a throwing getter, a throwing or revoked proxy — never throws', () => {
    const state = stateOf(doc(p('Hello world')))
    const item = { quote: 'world', replacement: 'earth' }
    const hostile = [{ quote: 'Hello', replacement: 'Hi' }, item]
    Object.defineProperty(hostile, 0, {
      get() {
        throw new Error('hostile element')
      },
    })
    const read = suggestFrom({ suggestions: hostile }, state)
    expect(read.refused).toEqual([{ index: 0, reason: 'shape' }])
    expect(read.suggestions.map((s) => s.id)).toEqual(['ai-1'])
    const throwing = () => {
      throw new Error('hostile proxy')
    }
    const { proxy: revoked, revoke } = Proxy.revocable([item], {})
    revoke()
    const lists = [
      new Proxy([item], { get: throwing }),
      new Proxy([item], { get: throwing, getOwnPropertyDescriptor: throwing }),
      revoked,
    ]
    const results = lists.map((list) => suggestFrom({ suggestions: list }, state))
    expect(results[0]?.refused).toEqual([]) // its own data is read, never through `get`
    expect(results[0]?.suggestions.map((s) => s.expected)).toEqual(['world'])
    for (const result of results.slice(1)) {
      expect(result).toEqual({ suggestions: [], refused: [{ index: null, reason: 'shape' }] })
    }
    expect(suggestFrom(revoked, state).refused).toEqual([{ index: null, reason: 'shape' }])
    expect(suggestFrom(answer(revoked, item), state).refused).toEqual([
      { index: 0, reason: 'shape' },
    ])
  })

  it('FR-AI2: each textblock is normalised once per answer, not once per item', () => {
    const state = stateOf(doc(p('first block'), p('second block'), p('third block')))
    const items = Array.from({ length: 50 }, () => ({ quote: 'block', replacement: 'x' }))
    const normalize = vi.spyOn(String.prototype, 'normalize')
    try {
      suggestFrom(answer(...items), state)
      const characters = 'first blocksecond blockthird block'.length
      expect(normalize.mock.calls.length).toBeLessThanOrEqual(characters + items.length)
    } finally {
      normalize.mockRestore()
    }
  })

  it('FR-AI2: reads an answer given as JSON text', () => {
    const state = stateOf(doc(p('Hello')))
    const result = suggestFrom('{"suggestions":[{"quote":"Hello","replacement":"Hi"}]}', state)
    expect(result.suggestions.map((s) => s.expected)).toEqual(['Hello'])
  })

  it('FR-AI2: refuses malformed items with shape, keeping the valid ones', () => {
    const state = stateOf(doc(p('Hello world')))
    const long = 'x'.repeat(10_001)
    const getter = {
      get quote() {
        throw new Error('hostile getter')
      },
      replacement: 'x',
    }
    const items = [
      null,
      'Hello',
      ['Hello', 'Hi'],
      { quote: 'Hello' },
      { replacement: 'Hi' },
      { quote: '', replacement: 'Hi' },
      { quote: 42, replacement: 'Hi' },
      { quote: 'Hello', replacement: { text: 'Hi' } },
      { quote: 'Hello', replacement: 'two\nlines' },
      { quote: 'Hello', replacement: 'Hi\r' },
      { quote: 'Hello', replacement: 'Hi', label: 7 },
      { quote: long, replacement: 'Hi' },
      { quote: 'Hello', replacement: long },
      { quote: 'Hello', replacement: 'Hi', label: long },
      JSON.parse('{"__proto__":{"quote":"Hello","replacement":"Hi"}}'),
      Object.assign(Object.create({ quote: 'Hello' }), { replacement: 'Hi' }),
      getter,
      { quote: 'world', replacement: 'earth', constructor: 'x', __defineGetter__: 1 },
    ]
    const result = suggestFrom(answer(...items), state)
    expect(result.refused).toEqual(
      items.slice(0, -1).map((_, index) => ({ index, reason: 'shape' })),
    )
    expect(result.suggestions).toEqual([
      {
        id: `ai-${items.length - 1}`,
        range: { from: 7, to: 12 },
        expected: 'world',
        replacement: { text: 'earth' },
      },
    ])
    expect(Object.getPrototypeOf(result.suggestions[0])).toBe(Object.prototype)
  })

  it('FR-AI2: a huge document and a long quote are searched without trouble', () => {
    const long = `${'lorem ipsum '.repeat(2_000)}needle`
    const state = stateOf(doc(p(long)))
    const quote = `ipsum ${'lorem ipsum '.repeat(10)}`
    expect(suggestFrom(answer({ quote, replacement: 'x' }), state).refused).toEqual([
      { index: 0, reason: 'anchor' },
    ])
    const found = suggestFrom(answer({ quote: 'ipsum needle', replacement: 'x' }), state)
    expect(found.suggestions.map((s) => s.expected)).toEqual(['ipsum needle'])
  })
})
