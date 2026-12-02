// SPDX-License-Identifier: CECILL-C
// Showing a suggestion (ADR 0005, section 3): the replacement's step goes through
// prosemirror-changeset with belisama's own token encoder, and each change becomes pieces of text
// only — deleted spans, inserted text and inserted blocks. No node is rendered: nothing a model
// writes can make the browser load anything before someone accepts it (principle 4).
import { ChangeSet, simplifyChanges, type TokenEncoder } from 'prosemirror-changeset'
import type { Mark, Node } from 'prosemirror-model'
import type { Mappable, Step } from 'prosemirror-transform'
import { Decoration, type EditorView } from 'prosemirror-view'

/** What shows a suggestion: deleted spans and leaf blocks, inserted text and blocks (widgets). */
export type Piece = {
  readonly kind: 'deleted' | 'node' | 'inserted' | 'block'
  readonly from: number
  readonly to: number
  /** The text of a widget: one line for inserted text, one per block for inserted blocks. */
  readonly lines?: readonly string[]
}

/** The text that stands for a leaf: its `leafText`, else its type name and `alt` attribute. */
export function placeholder(node: Node): string {
  const own = node.type.spec.leafText
  if (own) return own(node)
  const alt = node.attrs.alt
  return typeof alt === 'string' && alt !== ''
    ? `[${node.type.name}: ${alt}]`
    : `[${node.type.name}]`
}

const marksOf = (marks: readonly Mark[]) =>
  marks.map((mark) => `${mark.type.name}${JSON.stringify(mark.attrs)}`).join('')

/** The default encoder ignores marks and attributes; this one does not, so that changing them shows. */
const ENCODER: TokenEncoder<number | string> = {
  encodeCharacter: (char, marks) => (marks.length === 0 ? char : `${char}${marksOf(marks)}`),
  encodeNodeStart: (node) =>
    `<${node.type.name}${JSON.stringify(node.attrs)}${marksOf(node.marks)}`,
  encodeNodeEnd: (node) => `>${node.type.name}`,
  compareTokens: (a, b) => a === b,
}

/** Joins overlapping or touching spans. */
function merge(spans: Array<[number, number]>): Array<[number, number]> {
  const merged: Array<[number, number]> = []
  for (const [from, to] of spans.sort((a, b) => a[0] - b[0])) {
    const last = merged.at(-1)
    if (last && from <= last[1]) last[1] = Math.max(last[1], to)
    else merged.push([from, to])
  }
  return merged
}

/** The widget showing what `after` holds from `from` to `to`, placed at `at` in `doc`. */
function insertion(doc: Node, after: Node, at: number, from: number, to: number): Piece {
  const $from = after.resolve(from)
  if ($from.sameParent(after.resolve(to)) && $from.parent.inlineContent) {
    return {
      kind: 'inserted',
      from: at,
      to: at,
      lines: [after.textBetween(from, to, '', placeholder)],
    }
  }
  // Blocks go at a block boundary of the current document: after the textblock holding `at`.
  const $at = doc.resolve(at)
  const boundary = $at.parent.inlineContent ? $at.after() : at
  const lines: string[] = []
  after.nodesBetween(from, to, (node, pos) => {
    const whole = pos >= from
    if (node.isTextblock) {
      const text = whole
        ? node.textBetween(0, node.content.size, '', placeholder)
        : after.textBetween(from, Math.min(to, pos + node.nodeSize - 1), '', placeholder)
      if (whole || text !== '') lines.push(text)
      return false
    }
    if (node.isAtom && whole) lines.push(placeholder(node))
    return !node.isAtom
  })
  return { kind: 'block', from: boundary, to: boundary, lines }
}

/**
 * The pieces that show `step` applied to `doc` (giving `after`), relative to `base`; `null` when the
 * change set is empty, so that nothing is applied that cannot be seen.
 */
export function piecesOf(doc: Node, after: Node, step: Step, base: number): Piece[] | null {
  const set = ChangeSet.create(doc, undefined, ENCODER).addSteps(after, [step.getMap()], null)
  const changes = simplifyChanges(set.changes, after)
  if (changes.length === 0) return null
  const deleted: Array<[number, number]> = []
  const pieces: Piece[] = []
  for (const { fromA, toA, fromB, toB } of changes) {
    if (fromA < toA) deleted.push([fromA, toA])
    // A node whose start is deleted is changed as a whole: a heading level, an image source.
    doc.nodesBetween(fromA, toA, (node, pos) => {
      if (pos < fromA || node.isInline) return true
      if (node.isTextblock) deleted.push([pos + 1, pos + node.nodeSize - 1])
      else if (node.isAtom) pieces.push({ kind: 'node', from: pos, to: pos + node.nodeSize })
      return !node.isAtom
    })
    if (fromB < toB) pieces.push(insertion(doc, after, toA, fromB, toB))
  }
  for (const [from, to] of merge(deleted)) {
    if (from < to) pieces.push({ kind: 'deleted', from, to })
  }
  return shift(pieces, -base)
}

export const shift = (pieces: readonly Piece[], offset: number): Piece[] =>
  pieces.map((piece) => ({ ...piece, from: piece.from + offset, to: piece.to + offset }))

/** Maps pieces through a change; those whose content went are dropped. */
export function mapPieces(pieces: readonly Piece[], mapping: Mappable): Piece[] {
  return pieces.flatMap((piece) => {
    if (piece.from === piece.to) {
      const at = mapping.map(piece.from, -1)
      return [{ ...piece, from: at, to: at }]
    }
    const from = mapping.mapResult(piece.from, 1)
    const to = mapping.map(piece.to, -1)
    const kept =
      piece.kind === 'node'
        ? !from.deleted && to - from.pos === piece.to - piece.from
        : from.pos < to
    return kept ? [{ ...piece, from: from.pos, to }] : []
  })
}

/** An element holding text only, never a node's rendering. */
function widget(view: EditorView, piece: Piece, classes: string): HTMLElement {
  const document = view.dom.ownerDocument
  const inline = piece.kind === 'inserted'
  const element = document.createElement(inline ? 'ins' : 'div')
  element.className = `belisama-suggestion-${inline ? 'inserted' : 'inserted-block'}${classes}`
  element.setAttribute('contenteditable', 'false')
  for (const line of piece.lines ?? []) {
    if (inline) element.textContent = line
    else element.append(Object.assign(document.createElement('p'), { textContent: line }))
  }
  return element
}

/** The decorations of one suggestion's pieces, in document positions. */
export function decorationsOf(pieces: readonly Piece[], id: string, stale: boolean): Decoration[] {
  const classes = stale ? ' belisama-suggestion-stale' : ''
  return pieces.map((piece, index) => {
    if (piece.kind === 'deleted') {
      return Decoration.inline(piece.from, piece.to, {
        nodeName: 'del',
        class: `belisama-suggestion-deleted${classes}`,
      })
    }
    if (piece.kind === 'node') {
      return Decoration.node(piece.from, piece.to, {
        class: `belisama-suggestion-deleted${classes}`,
      })
    }
    return Decoration.widget(piece.from, (view) => widget(view, piece, classes), {
      side: -1,
      key: JSON.stringify([id, index, stale]),
    })
  })
}
