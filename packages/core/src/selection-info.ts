// SPDX-License-Identifier: CECILL-C
// The selection-toolbar state (ADR 0009, section 6): what a host's floating toolbar shows, read
// from the editor's state and DOM without dispatching anything, so it is safe during a
// composition. Focus is not part of it: the host hides its toolbar on its own `focusout`.
import type { Mark } from 'prosemirror-model'
import { type EditorState, NodeSelection, type Selection } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import type { Editor } from './editor.ts'

/** A rectangle in viewport coordinates, as `getBoundingClientRect` gives it, copied. */
export type SelectionRect = {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
  readonly width: number
  readonly height: number
}

/** What `selectionInfo` returns. */
export type SelectionInfo = {
  readonly empty: boolean
  readonly from: number
  readonly to: number
  /** The selection's box; `null` for an empty selection or a destroyed editor. */
  readonly rect: SelectionRect | null
  /** The names of the marks that are on (see `selectionInfo`), in the schema's order. */
  readonly marks: readonly string[]
  /** The `href` of the link that covers the whole selection, otherwise `null`. */
  readonly link: string | null
}

/** The stored or caret marks of a caret; the marks on all the text of a range; none for a node. */
function marksOf({ selection, doc, storedMarks }: EditorState): readonly Mark[] {
  if (selection instanceof NodeSelection) return []
  if (selection.empty) return storedMarks ?? selection.$from.marks()
  let common: readonly Mark[] | undefined
  for (const { $from, $to } of selection.ranges) {
    doc.nodesBetween($from.pos, $to.pos, (node) => {
      if (!node.isText) return true
      common = common === undefined ? node.marks : common.filter((mark) => mark.isInSet(node.marks))
      return false
    })
  }
  return common ?? []
}

const copy = (box: DOMRect): SelectionRect => ({
  left: box.left,
  top: box.top,
  right: box.right,
  bottom: box.bottom,
  width: box.width,
  height: box.height,
})

/** From the start of a selection's first range to the end of its last: all of a cell selection. */
const span = ({ ranges }: Selection) => ({
  from: Math.min(...ranges.map((range) => range.$from.pos)),
  to: Math.max(...ranges.map((range) => range.$to.pos)),
})

/** A node selection's DOM box, or the box of a DOM Range over a text range (its real lines). */
function rectOf(view: EditorView): SelectionRect | null {
  const { selection } = view.state
  if (selection.empty || view.isDestroyed) return null
  if (selection instanceof NodeSelection) {
    const dom = view.nodeDOM(selection.from)
    return dom?.nodeType === 1 ? copy((dom as Element).getBoundingClientRect()) : null
  }
  const { from, to } = span(selection)
  const start = view.domAtPos(from, 1)
  const end = view.domAtPos(to, -1)
  const range = view.dom.ownerDocument.createRange()
  range.setStart(start.node, start.offset)
  range.setEnd(end.node, end.offset)
  return copy(range.getBoundingClientRect())
}

/**
 * The state of a selection toolbar, read only: `empty`, `from`, `to`, `rect`, `marks` (for a
 * caret the stored marks or the marks at the caret; for a range the marks on all its text; none
 * for a node selection) and `link`. It never dispatches, also during a composition.
 */
export function selectionInfo(editor: Editor): SelectionInfo {
  const { view } = editor
  const { selection } = view.state
  const marks = marksOf(view.state)
  const href = marks.find((mark) => mark.type.name === 'link')?.attrs.href
  return {
    empty: selection.empty,
    ...span(selection),
    rect: rectOf(view),
    marks: marks.map((mark) => mark.type.name),
    link: typeof href === 'string' ? href : null,
  }
}
