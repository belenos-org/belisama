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
    } else if (acceptable(node)) {
      nodes.push(node.type.create(node.attrs, clean(node.content, schema), marks))
    } else if (node.isTextblock) {
      const paragraph = schema.nodes.paragraph?.create(null, clean(node.content, schema))
      if (paragraph) nodes.push(paragraph)
    } else if (node.isInline) {
      if (node.textContent !== '') nodes.push(schema.text(node.textContent, marks))
    } else if (node.textContent !== '') {
      const paragraph = schema.nodes.paragraph?.create(null, schema.text(node.textContent))
      if (paragraph) nodes.push(paragraph)
    }
  })
  return Fragment.from(nodes)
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
