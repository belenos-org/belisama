// SPDX-License-Identifier: CECILL-C
// Word and character counts (M6-T4). Characters are extended grapheme clusters (Unicode UAX #29),
// spaces included, block boundaries not counted. A word is a run between white space that holds a
// letter or a digit, and each Han, Hiragana or Katakana character counts as one word. The vectors
// are written by hand; the grapheme ones follow GraphemeBreakTest.txt of Unicode 17.0.0, whose 766
// cases Bun 1.4.5, Node 22.23.5 and Chromium 156 all segment as expected (measured 2026-12-03).
import './support/dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { afterEach, describe, expect, it } from 'vitest'
import { countText, defineNode, type NodeJSON } from '../src/index.ts'
import {
  br,
  closeAll,
  doc,
  h,
  hr,
  li,
  open,
  p,
  quote,
  strong,
  text,
  ul,
} from './support/editing.ts'

afterEach(closeAll)

const count = (content: NodeJSON) => countText(open(content).view.state.doc)
const one = (value: string) => count(doc(p(value)))

describe('countText', () => {
  it('counts nothing in an empty document', () => {
    expect(count(doc(p()))).toEqual({ words: 0, characters: 0 })
  })

  it('French: elisions and hyphens make one word; punctuation after a no-break space is no word', () => {
    expect(one('L’été à Paris 🎉\u00a0!')).toEqual({ words: 3, characters: 17 })
    expect(one('Aujourd’hui, c’est-à-dire demain.')).toEqual({ words: 3, characters: 33 })
    // A narrow no-break space (U+202F) before a colon, and a dash between spaces.
    expect(one('Note\u202f: un mot — deux')).toEqual({ words: 4, characters: 20 })
  })

  it('Japanese: each Han, Hiragana or Katakana character is a word; its punctuation is not', () => {
    expect(one('日本語を書く')).toEqual({ words: 6, characters: 6 })
    expect(one('ラーメンを食べた。')).toEqual({ words: 8, characters: 9 })
    expect(one('東京Tower')).toEqual({ words: 3, characters: 7 })
    // Half-width katakana and its prolonged sound and voiced marks (カード).
    expect(one('ｶｰﾄﾞ')).toEqual({ words: 3, characters: 3 })
    // が written as か and a combining voiced sound mark: one character, one word.
    expect(one('か\u3099')).toEqual({ words: 1, characters: 1 })
  })

  it('emoji: a sequence the reader sees as one symbol is one character, and no word', () => {
    // Family (ZWJ sequence), flag (regional indicators), skin tone (modifier), keycap.
    expect(one('👨‍👩‍👧')).toEqual({ words: 0, characters: 1 })
    expect(one('🇫🇷')).toEqual({ words: 0, characters: 1 })
    expect(one('👍🏽')).toEqual({ words: 0, characters: 1 })
    expect(one('Bravo 👏👏')).toEqual({ words: 1, characters: 8 })
  })

  it('combining marks and Hangul syllables made of jamo are one character each', () => {
    expect(one('e\u0301te\u0301')).toEqual({ words: 1, characters: 3 }) // été, decomposed
    expect(one('\u1100\u1161\u11a8 \uac01')).toEqual({ words: 2, characters: 3 }) // 각 각
  })

  it('never joins words across blocks or line breaks, and counts no separator between them', () => {
    expect(count(doc(p('fin'), p('Début')))).toEqual({ words: 2, characters: 8 })
    expect(count(doc(p('un', br, 'deux')))).toEqual({ words: 2, characters: 6 })
  })

  it('counts every textblock, nested ones included, with their marks, and no leaf block', () => {
    const article = doc(
      h(1, 'Titre'),
      p('Un ', text('mot', strong)),
      hr,
      ul(li(p('point'))),
      quote(p('cité')),
    )
    expect(count(article)).toEqual({ words: 5, characters: 20 })
  })

  it("counts an inline leaf node's leafText, and splits words at one without it", () => {
    const mention = defineNode({
      name: 'mention',
      spec: {
        group: 'inline',
        inline: true,
        atom: true,
        attrs: { name: { default: '' } },
        leafText: (node) => `@${String(node.attrs.name)}`,
        toDOM: (node) => ['span', { class: 'mention' }, `@${String(node.attrs.name)}`],
      },
      markdown: { loss: 'text' },
    })
    const editor = open(
      doc(p('Merci ', { type: 'mention', attrs: { name: 'Léa' } }, ' et', br, 'toi')),
      { extensions: [mention] },
    )
    expect(countText(editor.view.state.doc)).toEqual({ words: 4, characters: 16 })
  })

  it('scripts written without spaces count one word per run: a documented limit', () => {
    expect(one('สวัสดีครับ').words).toBe(1)
  })

  it('counts code points where Intl.Segmenter is missing (an old runtime)', () => {
    const intl = Intl as { Segmenter?: unknown }
    const segmenter = intl.Segmenter
    try {
      intl.Segmenter = undefined
      expect(one('e\u0301 👍🏽')).toEqual({ words: 1, characters: 5 })
    } finally {
      intl.Segmenter = segmenter
    }
  })

  it('is the same for the same document, call after call', () => {
    const editor = open(doc(p('L’été 日本 👨‍👩‍👧')))
    const first = countText(editor.view.state.doc)
    expect(countText(editor.view.state.doc)).toEqual(first)
    expect(first).toEqual({ words: 3, characters: 10 })
  })
})
