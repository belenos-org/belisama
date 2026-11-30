// SPDX-License-Identifier: CECILL-C
// Isolating textblocks, such as a figure's caption (ADR 0004, section 5): core's list, quote and
// block-type keys and commands decline in them, so that the block's own keys and commands run.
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
