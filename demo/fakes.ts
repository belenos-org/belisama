// SPDX-License-Identifier: CECILL-C
// The demo's fake sources (M5-T6): a fake model that answers like one, from rules on the text it
// is sent, and a fake recogniser that hears a phrase one word at a time. No network, no model, no
// clock and no randomness: the page drives the recogniser from a timer, the tests call it directly.
// Since M6-T28, a fake highlighter for the code blocks, given to `codeHighlight` (no dependency).
// Pure functions, without the DOM, tested in scripts/test/demo-fakes.test.ts.
import type { Highlighter, HighlightSpan } from '@belisama/blocks'

/** One item of a model's answer, as `answerSchema` of `@belisama/ai` describes it. */
export type FakeItem = {
  readonly quote: string
  readonly replacement: string
  readonly label: string
}
export type FakeAnswer = { readonly suggestions: FakeItem[] }

/** Wordy phrases and Latinate verbs, with what the fake model proposes instead. */
const RULES: ReadonlyArray<readonly [pattern: RegExp, replacement: string, label: string]> = [
  [/(?<!\p{L})in order to(?!\p{L})/giu, 'to', 'Shorter'],
  [/(?<!\p{L})a number of(?!\p{L})/giu, 'several', 'Shorter'],
  [/(?<!\p{L})utili[sz]es(?!\p{L})/giu, 'uses', 'Plainer'],
  [/(?<!\p{L})utili[sz]e(?!\p{L})/giu, 'use', 'Plainer'],
]
/** A word written twice in a row. */
const REPEATED = /(?<!\p{L})(\p{L}+) \1(?!\p{L})/giu

/**
 * A quote that no document holds, as a model sometimes invents one: `suggestFrom` refuses it with
 * the reason `anchor`, which the demo shows.
 */
export const MADE_UP: FakeItem = {
  quote: 'a sentence that the document does not hold',
  replacement: 'an invented quote',
  label: 'Made up',
}

/** Keeps the case of the quote's first letter. */
const cased = (quote: string, replacement: string): string =>
  quote[0] !== undefined && quote[0] !== quote[0].toLowerCase()
    ? (replacement[0]?.toUpperCase() ?? '') + replacement.slice(1)
    : replacement

/**
 * What the fake model answers for `text`: each wordy phrase, Latinate verb and repeated word,
 * quoted once in the order of the text (a quote found twice is quoted once, and refused as
 * ambiguous when it is anchored), then the made-up quote.
 */
export function fakeAnswer(text: string): FakeAnswer {
  const found: Array<FakeItem & { at: number }> = []
  for (const [pattern, replacement, label] of RULES) {
    for (const match of text.matchAll(pattern)) {
      found.push({
        at: match.index,
        quote: match[0],
        replacement: cased(match[0], replacement),
        label,
      })
    }
  }
  for (const match of text.matchAll(REPEATED)) {
    found.push({
      at: match.index,
      quote: match[0],
      replacement: match[1] ?? '',
      label: 'Repeated word',
    })
  }
  const seen = new Set<string>()
  const suggestions: FakeItem[] = []
  for (const { quote, replacement, label } of found.sort((a, b) => a.at - b.at)) {
    if (seen.has(quote)) continue
    seen.add(quote)
    suggestions.push({ quote, replacement, label })
  }
  return { suggestions: [...suggestions, MADE_UP] }
}

type Span = { readonly from: number; readonly to: number }

/**
 * The suggestions of `list` that none of `held` already makes — the same id, or the same range
 * and text — so that asking twice does not show the same change twice.
 */
export function fresh<
  T extends { readonly id: string; readonly range: Span; readonly replacement: object },
>(
  list: readonly T[],
  held: ReadonlyArray<{ readonly id: string; readonly range: Span; readonly inserts: string }>,
): T[] {
  return list.filter(({ id, range, replacement }) => {
    const text = 'text' in replacement ? replacement.text : undefined
    return !held.some(
      (one) =>
        one.id === id ||
        (one.range.from === range.from && one.range.to === range.to && one.inserts === text),
    )
  })
}

/** What the fake recogniser heard: interim words, or the whole phrase once it is final. */
export type Heard = { readonly final: boolean; readonly text: string }
export type FakeRecogniser = {
  /** Hears one more word of the current phrase; the last one makes it final, then the next starts. */
  hear(): Heard
  /** The whole current phrase, final at once; the next phrase starts. */
  finish(): string
  /** Forgets what it heard of the current phrase (a cancelled phrase starts again). */
  forget(): void
}

/**
 * A recogniser that hears `phrases` in turn, one word at a time. Each phrase holds its own leading
 * space and punctuation, as a host's recogniser would give them.
 */
export function fakeRecogniser(phrases: readonly string[]): FakeRecogniser {
  if (phrases.length === 0) throw new RangeError('fakeRecogniser: no phrase to hear')
  let phrase = 0
  let heard = 0
  const words = () => (phrases[phrase] ?? '').split(/(?=\s)/)
  const next = (): string => {
    const text = phrases[phrase] ?? ''
    phrase = (phrase + 1) % phrases.length
    heard = 0
    return text
  }
  return {
    hear() {
      heard += 1
      const all = words()
      if (heard >= all.length) return { final: true, text: next() }
      return { final: false, text: all.slice(0, heard).join('') }
    },
    finish: next,
    forget() {
      heard = 0
    },
  }
}

/** What the live region says after an action: what the editor said meanwhile, then the demo's. */
export const announcement = (said: string, own: string | undefined): string =>
  [said, own].filter(Boolean).join(' ')

/** The languages the fake highlighter knows, lower-cased. */
const SCRIPT = new Set(['js', 'javascript', 'ts', 'typescript'])
const KEYWORDS =
  'as|async|await|break|case|catch|class|const|continue|default|do|else|export|extends|false|' +
  'finally|for|from|function|if|import|in|interface|let|new|null|of|return|switch|this|throw|' +
  'true|try|type|typeof|undefined|var|while'
/** One token per match, by the group that matched: comments and strings first, so that they win. */
const TOKENS = new RegExp(
  [
    /(?<comment>\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))/.source,
    /(?<string>'(?:\\.|[^'\\\n])*(?:'|(?=\n)|$)|"(?:\\.|[^"\\\n])*(?:"|(?=\n)|$)|`(?:\\.|[^`\\])*(?:`|$))/
      .source,
    /(?<number>(?<![\w$])\d+(?:\.\d+)?(?![\w$]))/.source,
    `(?<keyword>(?<![\\w$])(?:${KEYWORDS})(?![\\w$]))`,
  ].join('|'),
  'g',
)

/**
 * A tiny highlighter for JavaScript and TypeScript, standing for a host's (lowlight, Shiki…):
 * keywords, strings, numbers and comments, as classes `tok-<kind>` that demo.css colours with
 * belisama's tokens. Nothing for any other language.
 */
export const fakeHighlighter: Highlighter = (text, language) => {
  if (!SCRIPT.has(language.toLowerCase())) return []
  const spans: HighlightSpan[] = []
  for (const match of text.matchAll(TOKENS)) {
    const kind = Object.entries(match.groups ?? {}).find(([, value]) => value !== undefined)?.[0]
    if (kind)
      spans.push({ from: match.index, to: match.index + match[0].length, className: `tok-${kind}` })
  }
  return spans
}
