// SPDX-License-Identifier: CECILL-C
// Word and character counts (M6-T4), the same in every runtime: no dictionary segmentation, whose
// result depends on the ICU version. Each textblock is counted on its own, so that words never
// join across blocks; a line break separates words and is no character.
import type { Node } from 'prosemirror-model'

/** What `countText` returns. */
export type TextCount = {
  /** Runs between white space that hold a letter or a digit; each Han, Hiragana or Katakana character is one. */
  readonly words: number
  /** Extended grapheme clusters (Unicode UAX #29), spaces included; block boundaries and line breaks are not counted. */
  readonly characters: number
}

/** Characters of scripts written without spaces between words, counted one word each. */
const EAST_ASIAN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u30fc\uff70]/gu
/** Half-width voiced sound marks: letters that extend the character before them, as U+3099 does. */
const VOICED = /[\uff9e\uff9f]/gu
const WORDLIKE = /[\p{L}\p{N}]/u
const LINE = '\n'

function wordsOf(text: string): number {
  let words = 0
  for (const run of text.split(/\s+/u)) {
    const rest = run.replace(VOICED, '').replace(EAST_ASIAN, () => {
      words++
      return ' '
    })
    for (const part of rest.split(' ')) if (WORDLIKE.test(part)) words++
  }
  return words
}

function charactersOf(text: string): number {
  const clean = text.replaceAll(LINE, '')
  // Every supported browser, Node and Bun has Intl.Segmenter; code points otherwise.
  if (typeof Intl.Segmenter !== 'function') return [...clean].length
  let characters = 0
  for (const _ of new Intl.Segmenter('und', { granularity: 'grapheme' }).segment(clean))
    characters++
  return characters
}

/** Counts the words and characters of a document's text (see `TextCount`). */
export function countText(doc: Node): TextCount {
  let words = 0
  let characters = 0
  doc.descendants((node) => {
    if (!node.isTextblock) return true
    // A textblock holds inline nodes only: a leaf without `leafText` (a line break) separates words.
    const text = node.textBetween(0, node.content.size, LINE, (leaf) =>
      leaf.type.spec.leafText ? leaf.type.spec.leafText(leaf) : LINE,
    )
    words += wordsOf(text)
    characters += charactersOf(text)
    return false
  })
  return { words, characters }
}
