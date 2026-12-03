// SPDX-License-Identifier: CECILL-C
// The outline (M6-T5): the headings of a document, in order, for a host's table of contents or
// navigation list. Headless: the host renders it and calls `editor.focusHeading(pos)`.
import type { EditorState } from 'prosemirror-state'

/** One heading of the outline. */
export type OutlineEntry = {
  readonly level: number
  /** The heading's text, marks left out; `''` for an empty heading. */
  readonly text: string
  /** The position just before the heading node, for `editor.focusHeading`. */
  readonly pos: number
}

/** Every `heading` node of the document, nested ones included, in document order. */
export function outline(state: EditorState): readonly OutlineEntry[] {
  const entries: OutlineEntry[] = []
  state.doc.descendants((node, pos) => {
    if (node.type.name !== 'heading') return !node.isTextblock
    entries.push({ level: Number(node.attrs.level), text: node.textContent, pos })
    return false
  })
  return entries
}
