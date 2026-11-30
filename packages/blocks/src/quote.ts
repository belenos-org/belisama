// SPDX-License-Identifier: CECILL-C
// The quote with attribution (ADR 0004, section 8), on the WHATWG pattern: a figure holding the
// quotation, a blockquote that may name its source with `cite`, and a figcaption for the
// attribution. The body is a node of blocks, not core's blockquote, so that it can carry `cite`.
import {
  defineNode,
  insertBlock,
  type NodeDefinition,
  nodeRefusal,
  type Validator,
} from '@belisama/core'
import type { Node } from 'prosemirror-model'
import { type Command, type EditorState, TextSelection } from 'prosemirror-state'
import { type BlockStrings, stringsOf } from './strings.ts'

export type QuoteOptions = {
  /** The slash entry's label; English default. */
  readonly strings?: Partial<BlockStrings>
  /** The host's rule for the source: it receives `{ cite }`, after the link check. */
  readonly validate?: Validator
}

/** The quote around the selection's start, and its position. */
function quoteAt(state: EditorState): { pos: number; node: Node } | null {
  const { $from } = state.selection
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth)
    if (node.type.name === 'quote') return { pos: $from.before(depth), node }
  }
  return null
}

/** Inserts an empty quote at the selection, never inside a caption, with the caret in its body. */
export const insertQuote = (): Command =>
  insertBlock((schema) => {
    const { quote, quote_body, quote_attribution, paragraph } = schema.nodes
    if (!quote || !quote_body || !quote_attribution || !paragraph) return null
    return quote.create(null, [
      quote_body.create(null, paragraph.create()),
      quote_attribution.create(),
    ])
  }, 'inside')

/** Sets the source address of the quote around the selection; `null` removes it. */
export const setQuoteSource =
  (cite: unknown): Command =>
  (state, dispatch) => {
    const found = quoteAt(state)
    const body = found?.node.firstChild
    if (!found || !body) return false
    const attrs = { ...body.attrs, cite }
    let checked: Node
    try {
      checked = body.type.create(attrs, body.content)
    } catch {
      return false
    }
    if (nodeRefusal(checked) !== null) return false
    dispatch?.(state.tr.setNodeMarkup(found.pos + 1, null, attrs).scrollIntoView())
    return true
  }

/**
 * Enter in the empty last paragraph of the body: the caret goes to the end of the attribution,
 * and the paragraph goes too unless it is the only one.
 */
const toAttribution: Command = (state, dispatch) => {
  const { $from, empty } = state.selection
  if (!empty || $from.depth < 2) return false
  const body = $from.node(-1)
  const paragraph = $from.parent
  if (body.type.name !== 'quote_body' || paragraph.content.size > 0) return false
  if ($from.index(-1) !== body.childCount - 1) return false
  if (dispatch) {
    const tr = state.tr
    if (body.childCount > 1) tr.delete($from.before(), $from.after())
    const bodyEnd = tr.mapping.map($from.after(-1))
    const attribution = tr.doc.nodeAt(bodyEnd)
    const end = bodyEnd + 1 + (attribution?.content.size ?? 0)
    dispatch(tr.setSelection(TextSelection.create(tr.doc, end)).scrollIntoView())
  }
  return true
}

/** Enter in the attribution: a paragraph after the quote, with the caret in it. */
const leaveAttribution: Command = (state, dispatch, view) =>
  state.selection.$from.parent.type.name === 'quote_attribution' &&
  insertBlock((schema) => schema.nodes.paragraph?.create() ?? null, 'inside')(state, dispatch, view)

/** Backspace at the start of an empty quote replaces it with an empty paragraph. */
const removeEmpty: Command = (state, dispatch) => {
  const { $from, empty } = state.selection
  const found = quoteAt(state)
  if (!empty || !found || $from.parentOffset !== 0 || found.node.textContent !== '') return false
  const body = found.node.firstChild
  if (body?.childCount !== 1 || $from.parent.type.name !== 'paragraph') return false
  const paragraph = state.schema.nodes.paragraph
  if (!paragraph) return false
  if (dispatch) {
    const tr = state.tr.replaceWith(found.pos, found.pos + found.node.nodeSize, paragraph.create())
    dispatch(tr.setSelection(TextSelection.create(tr.doc, found.pos + 1)).scrollIntoView())
  }
  return true
}

/** The three node definitions of the quote: `quote`, `quote_body` and `quote_attribution`. */
export function quote(options: QuoteOptions = {}): NodeDefinition[] {
  const strings = stringsOf(options.strings)
  const host = options.validate
  return [
    defineNode({
      name: 'quote',
      spec: {
        group: 'block',
        content: 'quote_body quote_attribution',
        isolating: true,
        parseDOM: [{ tag: 'figure.belisama-quote', priority: 60 }],
        toDOM: () => ['figure', { class: 'belisama-quote' }, 0],
      },
      markdown: 'fenced',
      commands: {
        insertQuote: () => insertQuote(),
        setQuoteSource: (cite: unknown) => setQuoteSource(cite),
      },
      keymap: { Backspace: removeEmpty },
      slash: [
        {
          id: 'quote',
          label: strings.slashQuote,
          keywords: ['quote', 'attribution', 'citation', 'source'],
          icon: 'quote',
          command: insertQuote(),
        },
      ],
    }),
    defineNode({
      name: 'quote_body',
      spec: {
        content: 'paragraph+',
        defining: true,
        // Isolating too, so that ProseMirror's paste never closes the body to fit a block.
        isolating: true,
        attrs: { cite: { default: null } },
        parseDOM: [
          {
            tag: 'blockquote.belisama-quote-body',
            context: 'quote/',
            priority: 60,
            getAttrs: (dom) => ({ cite: dom.getAttribute('cite') }),
          },
        ],
        toDOM: (node) => ['blockquote', { class: 'belisama-quote-body', cite: node.attrs.cite }, 0],
      },
      resources: { cite: 'link' },
      ...(host && { validate: host }),
      markdown: 'fenced',
      keymap: { Enter: toAttribution },
    }),
    defineNode({
      name: 'quote_attribution',
      spec: {
        content: 'inline*',
        isolating: true,
        parseDOM: [
          { tag: 'figcaption.belisama-quote-attribution', context: 'quote/', priority: 60 },
        ],
        toDOM: () => ['figcaption', { class: 'belisama-quote-attribution' }, 0],
      },
      markdown: 'fenced',
      keymap: { Enter: leaveAttribution },
    }),
  ]
}
