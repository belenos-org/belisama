// SPDX-License-Identifier: CECILL-C
// Cleaned paste (ADR 0003, section 3; AGENTS.md principle 11). ProseMirror parses pasted HTML
// through the schema only; this plugin then drops each node or mark that fails its validator or
// whose render the registry refuses, and keeps its text.
import { Fragment, type Mark, type Node, type Schema, Slice } from 'prosemirror-model'
import { Plugin } from 'prosemirror-state'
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
      if (content.eq(node.content) || node.type.validContent(content)) {
        nodes.push(node.type.create(node.attrs, content, marks))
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
  return [
    paragraph.validContent(content) && content.size > 0
      ? paragraph.create(null, content)
      : paragraph.create(null, schema.text(node.textContent)),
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

export function cleanPaste(schema: Schema): Plugin {
  return new Plugin({
    props: {
      transformPasted(slice) {
        const content = clean(slice.content, schema)
        if (content.eq(slice.content)) return slice
        return new Slice(
          content,
          openDepth(content, 'first', slice.openStart),
          openDepth(content, 'last', slice.openEnd),
        )
      },
    },
  })
}
