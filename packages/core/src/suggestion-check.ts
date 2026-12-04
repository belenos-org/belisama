// SPDX-License-Identifier: CECILL-C
// Checking a suggestion (ADR 0005, section 2): a payload is untrusted. It becomes a held suggestion,
// or a typed refusal reason: its shape, its id, its range, the text the host saw there, the rules of
// its replacement kind, the schema's and validators' checks, and a visible change.
import { Fragment, Mark, type ResolvedPos, Slice } from 'prosemirror-model'
import type { EditorState } from 'prosemirror-state'
import { ReplaceStep } from 'prosemirror-transform'
import { DocumentError } from './errors.ts'
import { fragmentFromJSON } from './json.ts'
import { type Piece, piecesOf, placeholder } from './suggestion-show.ts'

export type RefusalReason = 'range' | 'mismatch' | 'shape' | 'schema' | 'duplicate' | 'unchanged'

/** A suggestion as the plugin holds it. */
export type Held = {
  readonly id: string
  readonly label: string | undefined
  readonly from: number
  readonly to: number
  /** The slice of the range when it was added: a different one makes the suggestion stale. */
  readonly kept: Slice
  /** What applying it inserts in the range. */
  readonly slice: Slice
  readonly stale: boolean
  readonly deletes: string
  readonly inserts: string
  /** What shows it, relative to `from`, exact while it is pending. */
  readonly pieces: readonly Piece[]
  /** Where its pieces are in the document while it is stale, mapped from where they were. */
  readonly shown?: readonly Piece[] | undefined
  /** For `from` and `to`: the changes made where they were since they were lost, the last on top. */
  readonly lost?: readonly [readonly Lost[], readonly Lost[]] | undefined
}

/**
 * A change made where an edge was: what it deleted and inserted there, and where in the deleted
 * span the edge was. The edge waits at its start until an undo makes exactly the reverse change.
 */
export type Lost = { readonly deleted: Slice; readonly inserted: Slice; readonly offset: number }

export type Checked =
  | { readonly held: Held }
  | { readonly id: string; readonly reason: RefusalReason }

/** Labels and announced texts are cut to 80 characters (code points). */
export const cut = (text: string): string => Array.from(text).slice(0, 80).join('')
/** How `expected` reads a leaf, such as an image or a hard break. */
const OBJECT = '\uFFFC'
const KINDS = ['text', 'inline', 'blocks'] as const

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Whether the range leaves or enters an isolating node, such as a caption. */
function crossesIsolating($from: ResolvedPos, $to: ResolvedPos): boolean {
  const shared = $from.sharedDepth($to.pos)
  return [$from, $to].some(($pos) => {
    for (let depth = shared + 1; depth <= $pos.depth; depth++) {
      if ($pos.node(depth).type.spec.isolating) return true
    }
    return false
  })
}

/**
 * Checks `payload` against `state`; `ids` holds the ids already taken and gains this one. A
 * `ConfigurationError` from a definition's render check is a defect of the host and is thrown.
 */
export function checkSuggestion(state: EditorState, payload: unknown, ids: Set<string>): Checked {
  const record = isRecord(payload) ? payload : {}
  const id = typeof record.id === 'string' ? record.id : ''
  const refuse = (reason: RefusalReason): Checked => ({ id, reason })
  const { range, replacement, expected, label } = record
  const kinds = isRecord(replacement) ? KINDS.filter((kind) => kind in replacement) : []
  const kind = kinds.length === 1 ? kinds[0] : undefined
  const value = kind && (replacement as Record<string, unknown>)[kind]
  if (
    id === '' ||
    !isRecord(range) ||
    typeof range.from !== 'number' ||
    typeof range.to !== 'number' ||
    typeof expected !== 'string' ||
    (label !== undefined && typeof label !== 'string') ||
    (kind === 'text' ? typeof value !== 'string' : !Array.isArray(value))
  ) {
    return refuse('shape')
  }
  if (ids.has(id)) return refuse('duplicate')
  ids.add(id)

  const { doc, schema } = state
  const { from, to } = range as { from: number; to: number }
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from > to) {
    return refuse('range')
  }
  if (to > doc.content.size) return refuse('range')
  const $from = doc.resolve(from)
  const $to = doc.resolve(to)
  if (crossesIsolating($from, $to)) return refuse('range')
  if (doc.textBetween(from, to, '\n', OBJECT) !== expected) return refuse('mismatch')

  const same = $from.sameParent($to)
  if (
    kind === 'blocks' ? !same || $from.parent.inlineContent : !same || !$from.parent.isTextblock
  ) {
    return refuse('shape')
  }
  // Tables keep their shape: suggestions work in a cell's paragraph (ADR 0010, section 6).
  if (kind === 'blocks' && $from.parent.type.spec.tableRole) return refuse('shape')
  let slice: Slice
  if (kind === 'text') {
    const text = value as string
    if (/[\n\r]/.test(text)) return refuse('shape')
    // As Transaction.insertText: the marks across the range, or at the caret.
    const marks = from === to ? $from.marks() : ($from.marksAcross($to) ?? Mark.none)
    slice = text === '' ? Slice.empty : new Slice(Fragment.from(schema.text(text, marks)), 0, 0)
  } else {
    let fragment: Fragment
    try {
      fragment = fragmentFromJSON(schema, value as unknown[])
    } catch (error) {
      if (error instanceof DocumentError) return refuse('schema')
      throw error
    }
    let fits = true
    fragment.forEach((node) => {
      fits &&= kind === 'blocks' ? node.isBlock : node.isInline
    })
    if (!fits) return refuse('shape')
    slice = new Slice(fragment, 0, 0)
  }

  // A raw replace step inserts exactly this slice or fails: no wrapping, splitting or dropping.
  const step = new ReplaceStep(from, to, slice)
  const after = step.apply(doc).doc
  if (!after) return refuse('schema')
  const pieces = piecesOf(doc, after, step, from)
  if (pieces === null) return refuse('unchanged')
  return {
    held: {
      id,
      label: label === undefined ? undefined : cut(label as string),
      from,
      to,
      kept: doc.slice(from, to),
      slice,
      stale: false,
      deletes: doc.textBetween(from, to, '\n', placeholder),
      inserts: slice.content.textBetween(0, slice.content.size, '\n', placeholder),
      pieces,
    },
  }
}
