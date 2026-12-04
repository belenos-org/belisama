// SPDX-License-Identifier: CECILL-C
// Isolating textblocks, such as a figure's caption (ADR 0004, section 5): core's list, quote and
// block-type keys and commands decline in them, so that the block's own keys and commands run.
// The list keys and commands also decline in a code textblock and under an isolating node, such as
// a table cell, that lies between the caret and the nearest list (ADR 0010, section 2).
import type { Command, EditorState } from 'prosemirror-state'

/** Whether the selection touches a textblock whose type is isolating. */
export function touchesIsolating(state: EditorState): boolean {
  const { $from, from, to } = state.selection
  let found = $from.parent.isTextblock && $from.parent.type.spec.isolating === true
  state.doc.nodesBetween(from, to, (node) => {
    if (node.isTextblock && node.type.spec.isolating) found = true
    return !found
  })
  return found
}

/** `command`, refused when the selection touches an isolating textblock. */
export const outsideIsolating =
  (command: Command): Command =>
  (state, dispatch, view) =>
    !touchesIsolating(state) && command(state, dispatch, view)

/** Whether the caret is in code, or under an isolating node inside its nearest list. */
function outsideList({ selection: { $from } }: EditorState): boolean {
  for (let depth = $from.depth; depth > 0; depth--) {
    const type = $from.node(depth).type
    if (type.spec.isolating || type.spec.code) return true
    if (/^(list_item|bullet_list|ordered_list)$/.test(type.name)) return false
  }
  return false
}

/** A list key or command, refused where `outsideList` holds or the selection is isolating. */
export const inList = (command: Command): Command =>
  outsideIsolating((state, dispatch, view) => !outsideList(state) && command(state, dispatch, view))
