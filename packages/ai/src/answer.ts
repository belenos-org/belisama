// SPDX-License-Identifier: CECILL-C
// A model's answer, untrusted (AGENTS.md principle 11; ADR 0005, section 7): its JSON Schema, and
// `suggestFrom`, which reads it without trusting its shape, its prototype or its positions, and
// anchors each quote in the document: found exactly once, after NFC normalisation, inside one
// textblock, by walking the textblock's text to map string offsets to positions.
import type { Editor } from '@belisama/core'
import type { Suggestion } from '@belisama/core/suggestions'

/** A JSON value, as a schema holds it. */
export type JsonValue =
  | null
  | boolean
  | number
  | string
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue }
export type JsonSchema = { readonly [key: string]: JsonValue }
/** An editor state, as `editor.view.state` gives it. */
export type EditorState = Editor['view']['state']
/** Positions of an editor state, `from` before `to`. */
export type Span = { readonly from: number; readonly to: number }

/** Why an item of an answer, or the whole answer (`index: null`), is refused. */
export type AnswerRefusal = {
  /** The item's index in `suggestions`, or `null` for the answer as a whole. */
  readonly index: number | null
  /** `shape`: not what `answerSchema` describes; `anchor`: the quote is found zero or several times. */
  readonly reason: 'shape' | 'anchor'
}
export type Anchored = {
  /** Suggestions for core's `addSuggestions`, which checks them again. */
  readonly suggestions: Suggestion[]
  readonly refused: AnswerRefusal[]
}
export type AnchorOptions = {
  /** Quotes are looked for inside this range only; the whole document by default. */
  readonly range?: Span
  /** Ids are `<idPrefix>-<index>`; `ai` by default. Give each request its own prefix. */
  readonly idPrefix?: string
}

/** Limits on an answer: more is refused, so that a hostile answer costs little. */
const MAX_ITEMS = 200
const MAX_TEXT = 10_000
const MAX_ANSWER = 1_000_000
/** What a leaf (an image, a hard break, an embed) reads as, as in core's `expected`. */
const OBJECT = '\uFFFC'
const LINE_BREAK = /[\n\r]/

const frozen = <T extends object>(value: T): T => Object.freeze(value)
const string = (description: string): JsonSchema => frozen({ type: 'string', description })

/** The JSON Schema of the answer `suggestFrom` expects from a model. */
export const answerSchema: JsonSchema = frozen({
  type: 'object',
  properties: frozen({
    suggestions: frozen({
      type: 'array',
      description: 'Changes to suggest; an empty list when nothing should change.',
      items: frozen({
        type: 'object',
        properties: frozen({
          quote: string(
            'Text of the document to replace, copied exactly, inside one paragraph, and found only once.',
          ),
          replacement: string('The text that replaces the quote, without line breaks.'),
          label: string('A few words saying what the change does, such as "Shorter".'),
        }),
        required: frozen(['quote', 'replacement']),
        additionalProperties: false,
      }),
    }),
  }),
  required: frozen(['suggestions']),
  additionalProperties: false,
})

/** An own data property, never a getter nor an inherited one; nothing from a throwing proxy. */
export function own(value: unknown, key: string): unknown {
  if (typeof value !== 'object' || value === null) return undefined
  try {
    return Object.getOwnPropertyDescriptor(value, key)?.value
  } catch {
    return undefined
  }
}

const text = (value: unknown, empty: boolean): value is string =>
  typeof value === 'string' && value.length <= MAX_TEXT && (empty || value !== '')

/**
 * The items of an answer, or `undefined` when it is not `{ suggestions: [...] }`. The list's
 * length and elements are read as own data properties, never through a getter or a proxy's `get`;
 * anything that throws (a revoked proxy, a trap) refuses the answer.
 */
function itemsOf(answer: unknown): unknown[] | undefined {
  try {
    let value = answer
    if (typeof value === 'string') {
      if (value.length > MAX_ANSWER) return undefined
      value = JSON.parse(value)
    }
    if (Array.isArray(value)) return undefined
    const list = own(value, 'suggestions')
    if (!Array.isArray(list)) return undefined
    const length = own(list, 'length')
    if (typeof length !== 'number' || length > MAX_ITEMS) return undefined
    return Array.from({ length }, (_, index) => own(list, String(index)))
  } catch {
    return undefined
  }
}

type Item = { quote: string; replacement: string; label?: string }

/** Whether `value` is an array; a revoked proxy, which throws, counts as one: it is refused. */
function listLike(value: unknown): boolean {
  try {
    return Array.isArray(value)
  } catch {
    return true
  }
}

function itemOf(value: unknown): Item | undefined {
  if (listLike(value)) return undefined
  const [quote, replacement, label] = ['quote', 'replacement', 'label'].map((key) =>
    own(value, key),
  )
  if (!text(quote, false) || !text(replacement, true) || LINE_BREAK.test(replacement)) return
  if (label === undefined || label === null) return { quote, replacement }
  return text(label, true) ? { quote, replacement, label } : undefined
}

/** The text of one textblock inside a range, with the position of each UTF-16 unit. */
export type Block = { readonly text: string; readonly at: readonly number[] }

/** The textblocks of `range`, each as text: text nodes as they are, inline leaves as U+FFFC. */
export function blocksOf(state: EditorState, { from, to }: Span): Block[] {
  const blocks: Block[] = []
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isTextblock) return true
    let value = ''
    const at: number[] = []
    node.descendants((child, offset) => {
      const start = pos + 1 + offset
      const piece = child.isText ? (child.text ?? '') : child.isLeaf ? OBJECT : ''
      for (let i = Math.max(0, from - start); i < Math.min(piece.length, to - start); i++) {
        value += piece[i]
        at.push(start + i)
      }
      return true
    })
    blocks.push({ text: value, at })
    return false
  })
  return blocks
}

/**
 * The text NFC-normalised, with the original offset of each cluster boundary: a cluster is a
 * character with its combining marks (decomposed Hangul syllables included), which NFC composes
 * only among themselves. A match must start and end on such boundaries.
 */
function normalised(value: string): { text: string; offsets: Map<number, number> } {
  const offsets = new Map([[0, 0]])
  let result = ''
  let original = 0
  for (const [cluster] of value.matchAll(/[^\p{M}\u1160-\u11ff]?[\p{M}\u1160-\u11ff]*/gsu)) {
    if (cluster === '') continue
    result += cluster.normalize('NFC')
    original += cluster.length
    offsets.set(result.length, original)
  }
  return { text: result, offsets }
}

/** A textblock with its normalised text, computed once per answer. */
type Searched = { readonly at: readonly number[] } & ReturnType<typeof normalised>

/** The range of `quote`, found exactly once in the blocks, or `undefined`. */
function anchor(blocks: readonly Searched[], quote: string): Span | undefined {
  const needle = quote.normalize('NFC')
  let found: Span | undefined
  for (const block of blocks) {
    const { text: haystack, offsets } = block
    for (let index = haystack.indexOf(needle); index >= 0; ) {
      const start = offsets.get(index)
      const end = offsets.get(index + needle.length)
      if (start !== undefined && end !== undefined) {
        if (found) return undefined // several matches
        found = { from: block.at[start] as number, to: (block.at[end - 1] as number) + 1 }
      }
      index = haystack.indexOf(needle, index + 1)
    }
  }
  return found
}

/** The whole document, or `range` when it is whole positions inside it, in order. */
export function rangeIn(state: EditorState, range?: Span): Span {
  const size = state.doc.content.size
  if (range === undefined) return { from: 0, to: size }
  const { from, to } = range
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from > to || to > size) {
    throw new RangeError(`range ${JSON.stringify(range)} is not inside the document (0 to ${size})`)
  }
  return { from, to }
}

/**
 * Turns a model's answer — an object or JSON text, untrusted — into suggestions on `state`. Each
 * quote must be found exactly once, after NFC normalisation, inside one textblock (refused with
 * `anchor` otherwise); a malformed item is refused with `shape`, a malformed answer as a whole
 * with the index `null`. Positions or other fields given by the model are ignored.
 */
export function suggestFrom(
  answer: unknown,
  state: EditorState,
  options: AnchorOptions = {},
): Anchored {
  const items = itemsOf(answer)
  if (!items) return { suggestions: [], refused: [{ index: null, reason: 'shape' }] }
  const blocks = blocksOf(state, rangeIn(state, options.range)).map((block) => ({
    ...normalised(block.text),
    at: block.at,
  }))
  const prefix = options.idPrefix ?? 'ai'
  const suggestions: Suggestion[] = []
  const refused: AnswerRefusal[] = []
  items.forEach((value, index) => {
    const item = itemOf(value)
    const range = item && anchor(blocks, item.quote)
    if (!item || !range) {
      refused.push({ index, reason: item ? 'anchor' : 'shape' })
      return
    }
    suggestions.push({
      id: `${prefix}-${index}`,
      range,
      expected: state.doc.textBetween(range.from, range.to, '\n', OBJECT),
      replacement: { text: item.replacement },
      ...(item.label !== undefined && { label: item.label }),
    })
  })
  return { suggestions, refused }
}
