// SPDX-License-Identifier: CECILL-C
// The demo's fake suggestion source and fake recogniser (M5-T6): deterministic, offline, and
// without a clock; the page drives the recogniser from a timer that these tests never need.
import { describe, expect, it } from 'vitest'
import {
  announcement,
  fakeAnswer,
  fakeHighlighter,
  fakeRecogniser,
  fresh,
  MADE_UP,
} from '../../demo/fakes.ts'

describe('fakeAnswer', () => {
  it('quotes each wordy phrase, repeated word and Latinate verb once, in text order', () => {
    const text =
      'In order to try it, it finds a number of phrases.\n\nA repeated repeated word that it utilises.'
    expect(fakeAnswer(text).suggestions).toEqual([
      { quote: 'In order to', replacement: 'To', label: 'Shorter' },
      { quote: 'a number of', replacement: 'several', label: 'Shorter' },
      { quote: 'repeated repeated', replacement: 'repeated', label: 'Repeated word' },
      { quote: 'utilises', replacement: 'uses', label: 'Plainer' },
      MADE_UP,
    ])
  })

  it('gives the same answer for the same text, and only the made-up quote for plain text', () => {
    const text = 'Plain text, nothing to say.'
    expect(fakeAnswer(text)).toEqual(fakeAnswer(text))
    expect(fakeAnswer(text).suggestions).toEqual([MADE_UP])
  })

  it('quotes a phrase found twice once, so that the anchoring refuses it as ambiguous', () => {
    const quotes = fakeAnswer('in order to go, in order to stay').suggestions.map((s) => s.quote)
    expect(quotes).toEqual(['in order to', MADE_UP.quote])
  })

  it('does not take a word followed by a longer one for a repeated word', () => {
    expect(fakeAnswer('the theme, and andante').suggestions).toEqual([MADE_UP])
  })
})

describe('fresh', () => {
  const held = [{ id: 'a', range: { from: 3, to: 12 }, inserts: 'short' }]
  it('drops a suggestion whose id is held, whatever it replaces', () => {
    const again = { id: 'a', range: { from: 20, to: 22 }, replacement: { blocks: [] } }
    expect(fresh([again], held)).toEqual([])
  })

  it('drops a suggestion that one held already makes, and keeps the others', () => {
    const same = { id: 'b', range: { from: 3, to: 12 }, replacement: { text: 'short' } }
    const other = { id: 'c', range: { from: 3, to: 12 }, replacement: { text: 'brief' } }
    const moved = { id: 'd', range: { from: 4, to: 12 }, replacement: { text: 'short' } }
    const blocks = { id: 'e', range: { from: 3, to: 12 }, replacement: { blocks: [] } }
    expect(fresh([same, other, moved, blocks], held).map((s) => s.id)).toEqual(['c', 'd', 'e'])
  })
})

describe('fakeRecogniser', () => {
  it('hears one word at a time, then the whole phrase as final, then the next phrase', () => {
    const recogniser = fakeRecogniser([' One two three.', ' Next.'])
    expect(recogniser.hear()).toEqual({ final: false, text: ' One' })
    expect(recogniser.hear()).toEqual({ final: false, text: ' One two' })
    expect(recogniser.hear()).toEqual({ final: true, text: ' One two three.' })
    expect(recogniser.hear()).toEqual({ final: true, text: ' Next.' })
    expect(recogniser.hear()).toEqual({ final: false, text: ' One' })
  })

  it('finishes the phrase at once, and forgets what it heard of it', () => {
    const recogniser = fakeRecogniser([' One two three.', ' Next.'])
    recogniser.hear()
    recogniser.forget()
    expect(recogniser.hear()).toEqual({ final: false, text: ' One' })
    expect(recogniser.finish()).toBe(' One two three.')
    expect(recogniser.hear()).toEqual({ final: true, text: ' Next.' })
  })

  it('refuses an empty list of phrases', () => {
    expect(() => fakeRecogniser([])).toThrow(RangeError)
  })
})

describe('announcement', () => {
  it("joins what the editor said during an action with the demo's own message", () => {
    expect(announcement('1 suggestion applied.', 'Done.')).toBe('1 suggestion applied. Done.')
    expect(announcement('', 'Done.')).toBe('Done.')
    expect(announcement('Said.', undefined)).toBe('Said.')
  })
})

describe('fakeHighlighter (M6-T28)', () => {
  const marked = (text: string, language: string) =>
    fakeHighlighter(text, language).map(({ from, to, className }) => [
      text.slice(from, to),
      className,
    ])

  it('M6-T28: marks keywords, strings, numbers and comments of JavaScript and TypeScript, in text order', () => {
    const text = 'const answer = 42 // the \'answer\'\nreturn "if" + `x` /* let */'
    for (const language of ['js', 'ts', 'javascript', 'typescript', 'TS']) {
      expect(marked(text, language)).toEqual([
        ['const', 'tok-keyword'],
        ['42', 'tok-number'],
        ["// the 'answer'", 'tok-comment'],
        ['return', 'tok-keyword'],
        ['"if"', 'tok-string'],
        ['`x`', 'tok-string'],
        ['/* let */', 'tok-comment'],
      ])
    }
  })

  it('M6-T28: keeps a keyword inside a word as text, and an unclosed string to the end of its line', () => {
    expect(marked('constant iffy', 'ts')).toEqual([])
    expect(marked("let a = 'open\nif", 'js')).toEqual([
      ['let', 'tok-keyword'],
      ["'open", 'tok-string'],
      ['if', 'tok-keyword'],
    ])
  })

  it('M6-T28: gives nothing for another language or none, and the same spans for the same text', () => {
    expect(fakeHighlighter('const x = 1', 'python')).toEqual([])
    expect(fakeHighlighter('const x = 1', '')).toEqual([])
    expect(fakeHighlighter('const x = 1', 'ts')).toEqual(fakeHighlighter('const x = 1', 'ts'))
  })
})
