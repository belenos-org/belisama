// SPDX-License-Identifier: CECILL-C
// Cleaned paste (ADR 0003, section 3; AGENTS.md principle 11). ProseMirror parses pasted HTML
// through the schema only; this plugin then drops each node or mark that fails its validator or
// whose render the registry refuses, and keeps its text.
import {
  Fragment,
  type Mark,
  type Node,
  type ResolvedPos,
  type Schema,
  Slice,
} from 'prosemirror-model'
import { type EditorState, Plugin, type Transaction } from 'prosemirror-state'
import { ownRefusal } from './definitions.ts'
import { ConfigurationError } from './errors.ts'

/** Whether a pasted node or mark may stay: valid, and rendered within the restriction. */
function acceptable(subject: Node | Mark): boolean {
  try {
    return ownRefusal(subject) === null
  } catch (error) {
    if (error instanceof ConfigurationError) return false
    throw error
  }
}

/** Drops what fails a validator or the render check, keeping its text (paste and Markdown import). */
export function clean(fragment: Fragment, schema: Schema): Fragment {
  const nodes: Node[] = []
  fragment.forEach((node) => {
    const marks = node.marks.filter(acceptable)
    if (node.isText) {
      nodes.push(node.mark(marks))
      return
    }
    if (acceptable(node)) {
      const content = clean(node.content, schema)
      // Content that cleaning changed must still fit its node; else the node keeps its text only.
      const built =
        (content.eq(node.content) || node.type.validContent(content)) &&
        node.type.create(node.attrs, content, marks)
      // Checked again with its cleaned content (ADR 0010, section 2).
      if (built && acceptable(built)) {
        nodes.push(built)
        return
      }
    }
    nodes.push(...textOf(node, marks, schema))
  })
  return Fragment.from(nodes)
}

/** What stays of a refused node: text for an inline node, else a paragraph of its text. */
function textOf(node: Node, marks: readonly Mark[], schema: Schema): Node[] {
  if (node.textContent === '') return []
  if (node.isInline) return [schema.text(node.textContent, marks)]
  const paragraph = schema.nodes.paragraph
  if (!paragraph) return []
  const content = node.isTextblock ? clean(node.content, schema) : Fragment.empty
  // A leaf's text is its `leafText`; another block's blocks are joined by spaces.
  const text = node.isLeaf ? node.textContent : node.textBetween(0, node.content.size, ' ')
  return [
    paragraph.validContent(content) && content.size > 0
      ? paragraph.create(null, content)
      : paragraph.create(null, schema.text(text)),
  ]
}

/** How deep a slice may stay open on one side once its content changed. */
function openDepth(fragment: Fragment, side: 'first' | 'last', wanted: number): number {
  let depth = 0
  let node = side === 'first' ? fragment.firstChild : fragment.lastChild
  while (depth < wanted && node && !node.isLeaf) {
    depth++
    node = side === 'first' ? node.firstChild : node.lastChild
  }
  return depth
}

/**
 * Blocks pasted into an isolating textblock such as a caption (ADR 0004, section 5) become its
 * inline content, one block after another with a space between, so that the caption is never
 * split; marks and inline nodes the caption does not allow keep their text only. Into the one
 * textblock that an isolating node holds, such as a table cell's paragraph, they are joined with
 * hard breaks (ADR 0010, section 6); a slice holding isolating nodes, such as cells, is left whole.
 */
function inlineIn(slice: Slice, $from: ResolvedPos, schema: Schema): Slice {
  const { parent } = $from
  if (parent.isTextblock && parent.type.spec.isolating) return inlineFor(slice, parent, schema)
  if ($from.depth === 0 || !$from.node(-1).type.spec.isolating) return slice
  const only = $from.node(-1).type.contentMatch.matchType(parent.type)
  if (!parent.isTextblock || !only?.validEnd || only.edgeCount > 0) return slice
  let whole = false
  slice.content.descendants((node) => {
    whole ||= node.type.spec.isolating === true
  })
  return whole ? slice : inlineFor(slice, parent, schema, schema.nodes.hard_break?.create())
}

/** The inline content of a slice's blocks, joined by `separator` or spaces, as `parent` allows it. */
export function inlineFor(slice: Slice, parent: Node, schema: Schema, separator?: Node): Slice {
  let blocks = false
  slice.content.forEach((node) => {
    blocks ||= node.isBlock
  })
  if (!blocks) return slice
  const groups: Node[][] = []
  const collect = (fragment: Fragment) =>
    fragment.forEach((node) => {
      if (node.isTextblock) {
        const group: Node[] = []
        node.content.forEach((child) => {
          group.push(child)
        })
        groups.push(group)
      } else if (node.isLeaf) {
        if (node.textContent !== '') groups.push([schema.text(node.textContent)])
      } else collect(node.content)
    })
  collect(slice.content)
  const nodes: Node[] = []
  for (const group of groups.filter((nodesOf) => nodesOf.length > 0)) {
    if (nodes.length > 0) nodes.push(separator ?? schema.text(' '))
    for (const node of group) {
      const marks = node.marks.filter((mark) => parent.type.allowsMarkType(mark.type))
      if (node.isText) nodes.push(node.mark(marks))
      else if (parent.type.validContent(Fragment.from(node))) nodes.push(node.mark(marks))
      else if (node.textContent !== '') nodes.push(schema.text(node.textContent, marks))
    }
  }
  return new Slice(Fragment.fromArray(nodes), 0, 0)
}

/** Whether `tr` keeps the isolating ancestor of the old selection at `depth` in one piece. */
function keepsWhole(tr: Transaction, state: EditorState, depth: number): boolean {
  const { $from } = state.selection
  const start = tr.mapping.map($from.before(depth), -1)
  const end = tr.mapping.map($from.after(depth), 1)
  const node = tr.doc.nodeAt(start)
  return node?.type === $from.node(depth).type && start + node.nodeSize === end
}

export function cleanPaste(schema: Schema): Plugin {
  return new Plugin({
    props: {
      // A paste that would split an isolating block, such as a quote whose body cannot hold the
      // pasted blocks, gives their text in place instead (ADR 0004, section 5).
      handlePaste(view, _event, slice) {
        const { state } = view
        const { $from, $to } = state.selection
        // A selection that crosses into or out of an isolating node: only the part outside it is
        // replaced, so that the node (a figure and its image, a quote) stays whole.
        let from = $from.pos
        let to = $to.pos
        for (let depth = 1; depth <= $to.depth && to === $to.pos; depth++) {
          if ($to.node(depth).type.spec.isolating && $from.pos < $to.before(depth)) {
            to = $to.before(depth)
          }
        }
        for (let depth = 1; depth <= $from.depth && from === $from.pos; depth++) {
          if ($from.node(depth).type.spec.isolating && $to.pos > $from.after(depth)) {
            from = $from.after(depth)
          }
        }
        if (from !== $from.pos || to !== $to.pos) {
          view.dispatch(
            state.tr
              .replaceRange(from, Math.max(from, to), slice)
              .scrollIntoView()
              .setMeta('uiEvent', 'paste'),
          )
          return true
        }
        const parent = $from.parent
        if (!parent.isTextblock) return false
        for (let depth = 1; depth < $from.depth; depth++) {
          if (!$from.node(depth).type.spec.isolating) continue
          if (keepsWhole(state.tr.replaceSelection(slice), state, depth)) return false
          const inline = inlineFor(slice, parent, schema)
          view.dispatch(
            state.tr.replaceSelection(inline).scrollIntoView().setMeta('uiEvent', 'paste'),
          )
          return true
        }
        return false
      },
      transformPasted(slice, view) {
        const content = clean(slice.content, schema)
        const cleaned = content.eq(slice.content)
          ? slice
          : new Slice(
              content,
              openDepth(content, 'first', slice.openStart),
              openDepth(content, 'last', slice.openEnd),
            )
        return inlineIn(cleaned, view.state.selection.$from, schema)
      },
    },
  })
}
